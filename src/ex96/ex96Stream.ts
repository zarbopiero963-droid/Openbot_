export const STREAM_CONNECT_GRACE_MS = 4000;
export const STREAM_SILENT_MS = 15000;
export const STREAM_RECONNECT_MIN_MS = 60000;
export function marketIdFromPriceItem(raw: unknown): string | null {
    let message: unknown = raw;
    if (typeof raw === 'string') {
        try {
            message = JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    if (!message || typeof message !== 'object' || Array.isArray(message))
        return null;
    const id = (message as {
        id?: unknown;
    }).id;
    if (typeof id === 'string' && id.trim() !== '')
        return id.trim();
    if (typeof id === 'number' && Number.isFinite(id))
        return String(id);
    return null;
}
export function streamScript(targets: Array<{
    marketId: string;
    eventId: string;
}>, maxAgeMs: number, host: string, forceReconnect = false, resendStale = false): string {
    const args = JSON.stringify({
        targets,
        maxAgeMs,
        host,
        connectGraceMs: STREAM_CONNECT_GRACE_MS,
        silentMs: STREAM_SILENT_MS,
        reconnectMinMs: STREAM_RECONNECT_MIN_MS,
        forceReconnect,
        resendStale
    });
    return `(() => {
    const a = ${args};
    const KEEP_MS = 120000;
    const now = Date.now();
    let s = window.__obPriceStream;
    if (!s) {
      s = window.__obPriceStream = { ws: null, subscribed: {}, wanted: {}, last: {}, openedAt: 0, lastMsgAt: 0, resubAt: 0, marketList: [] };
    }
    if (typeof s.lastMsgAt !== 'number') s.lastMsgAt = 0;
    if (typeof s.openedAt !== 'number') s.openedAt = 0;
    if (typeof s.resubAt !== 'number') s.resubAt = 0;
    if (!s.last) s.last = {};
    if (!s.wanted) s.wanted = {};
    if (!s.subscribed) s.subscribed = {};
    for (const t of a.targets) s.wanted[t.marketId] = { eventId: t.eventId, at: now };
    for (const id of Object.keys(s.wanted)) { if (now - s.wanted[id].at > KEEP_MS) delete s.wanted[id]; }
    // cq: memoria da pagina - apaga livros nao pedidos (apostas abertas/armados sao pedidos a cada ciclo) e sem update ha >2 min
    for (const id of Object.keys(s.last)) { if (!s.wanted[id] && now - (s.last[id].at || 0) > KEEP_MS) delete s.last[id]; }
    const list = Object.keys(s.wanted).map((id) => ({ marketId: id, eventId: s.wanted[id].eventId, applicationType: 'WEB' }));
    s.marketList = list;
    // A 96ex fecha o socket com 1009 se um frame passa de ~8 KB
    // ("decoded text message was too big"). Parte a lista abaixo disso.
    const MAX_FRAME = 6000;
    const sendMarkets = (sock, markets) => {
      if (!sock || !markets || !markets.length) return;
      let batch = [];
      const flush = () => {
        if (!batch.length) return;
        sock.send(JSON.stringify([JSON.stringify(batch)]));
        batch = [];
      };
      for (const item of markets) {
        batch.push(item);
        if (batch.length > 1 && JSON.stringify([JSON.stringify(batch)]).length > MAX_FRAME) {
          const last = batch.pop();
          flush();
          batch = [last];
        }
      }
      flush();
    };
    const rs = s.ws ? s.ws.readyState : null;
    const missingSub = a.targets.some((t) => !s.subscribed[t.marketId]);
    let openedNow = false;
    const neverSpoke = rs === 1 && !s.lastMsgAt && now - s.openedAt > a.silentMs;
    const quiet = rs === 1 && s.lastMsgAt > 0 && now - s.lastMsgAt > a.silentMs;
    if (quiet && s.ws && a.forceReconnect !== true && !s.resubAt) {
      try { sendMarkets(s.ws, s.marketList); } catch (e) {}
      s.resubAt = now;
    }
    const gaveUp = quiet && s.resubAt > 0 && now - s.resubAt > a.reconnectMinMs && now - s.lastMsgAt > a.reconnectMinMs;
    const reconnect = rs === null || rs >= 2
      || (rs === 0 && now - s.openedAt > a.connectGraceMs)
      || neverSpoke
      || gaveUp
      || (a.forceReconnect === true && rs === 1);
    if (reconnect) {
      openedNow = true;
      try { if (s.ws) { s.ws.onclose = null; s.ws.close(); } } catch (e) {}
      const server = String(Math.floor(Math.random() * 999)).padStart(3, '0');
      const session = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
      const ws = new WebSocket('wss://' + a.host + '/customer/ws/multiple-market-prices/' + server + '/' + session + '/websocket');
      s.ws = ws; s.subscribed = {}; s.openedAt = now; s.lastMsgAt = 0; s.resubAt = 0;
      for (const item of list) s.subscribed[item.marketId] = true;
      const idOf = (raw) => {
        let msg = raw;
        if (typeof raw === 'string') { try { msg = JSON.parse(raw); } catch (e) { return ''; } }
        if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.id == null) return '';
        const id = msg.id;
        if (typeof id === 'string' && id.trim()) return id.trim();
        if (typeof id === 'number' && isFinite(id)) return String(id);
        return '';
      };
      ws.onmessage = (event) => {
        const data = String(event.data || '');
        if (data === 'o') {
          sendMarkets(ws, s.marketList);
          return;
        }
        if (!data || data[0] !== 'a') return;
        try {
          const inner = JSON.parse(data.slice(1));
          const rows = Array.isArray(inner) ? inner : [inner];
          for (const raw of rows) {
            const id = idOf(raw);
            if (!id) continue;
            // A 96ex só manda o marketDefinition quando o estado muda. Uma atualização só de preços
            // não pode apagar o último estado (OPEN, SUSPENDED, CLOSED): senão a linha limite fica «sem status».
            let text = typeof raw === 'string' ? raw : JSON.stringify(raw);
            const before = s.last[id];
            if (before && before.def && text.indexOf('"marketDefinition"') < 0) {
              try {
                const next = JSON.parse(text);
                if (next && typeof next === 'object' && !next.marketDefinition) {
                  next.marketDefinition = before.def;
                  text = JSON.stringify(next);
                }
              } catch (e) {}
            }
            let def = null;
            if (text.indexOf('"marketDefinition"') >= 0) {
              try { def = JSON.parse(text).marketDefinition || null; } catch (e) {}
            }
            s.last[id] = { raw: text, at: Date.now(), def: def };
            s.lastMsgAt = Date.now();
            s.resubAt = 0;
          }
        } catch (e) {}
      };
      ws.onclose = () => { if (s.ws === ws) { s.ws = null; s.subscribed = {}; } };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
    } else if (missingSub && rs === 1 && s.ws) {
      try { sendMarkets(s.ws, s.marketList); } catch (e) {}
      for (const item of list) s.subscribed[item.marketId] = true;
    }
    const fresh = [];
    const missing = [];
    const stale = [];
    for (const t of a.targets) {
      const item = s.last[t.marketId];
      if (!item) { missing.push(t.marketId); continue; }
      if (Date.now() - item.at <= a.maxAgeMs) fresh.push({ raw: item.raw, at: item.at });
      else stale.push(t.marketId);
    }
    const wsNow = s.ws;
    const rsNow = wsNow ? wsNow.readyState : null;
    const up = rsNow === 0 || rsNow === 1;
    // A 96ex só empurra quando a odd muda. Com o socket a falar noutros mercados,
    // o livro pedido fica velho e a aposta não sai. Pede outra vez só esses.
    if (a.resendStale === true && rsNow === 1 && stale.length && wsNow && !openedNow) {
      const again = [];
      for (const id of stale) {
        const w = s.wanted[id];
        if (w) again.push({ marketId: id, eventId: w.eventId, applicationType: 'WEB' });
      }
      try { sendMarkets(wsNow, again); } catch (e) {}
    }
    return { fresh: fresh, missing: missing, stale: stale, alive: up, open: rsNow === 1, openedNow: openedNow };
  })()`;
}
export function shouldReconnectOpenStaleBooks(input: {
    open: boolean;
    openedNow: boolean;
    staleCount: number;
    priceCount: number;
    lastReconnectAt: number;
    now: number;
}): boolean {
    if (!input.open || input.openedNow)
        return false;
    if (input.priceCount > 0 || input.staleCount <= 0)
        return false;
    return input.now - input.lastReconnectAt > STREAM_RECONNECT_MIN_MS;
}
export function needsStreamReconnect(input: {
    readyState: number | null;
    openedAt: number;
    lastMsgAt: number;
    now: number;
    missingSubscription: boolean;
    booksStale?: boolean;
    lastReconnectAt?: number;
    resubscribedAt?: number;
}): boolean {
    const readyState = input.readyState;
    if (readyState === null || readyState >= 2)
        return true;
    if (readyState === 0 && input.now - input.openedAt > STREAM_CONNECT_GRACE_MS)
        return true;
    if (readyState === 1 && input.now - (input.lastMsgAt || input.openedAt) > STREAM_SILENT_MS) {
        if (!input.lastMsgAt)
            return true;
        const resub = input.resubscribedAt ?? 0;
        const quietFor = input.now - input.lastMsgAt;
        if (resub > 0 && input.now - resub > STREAM_RECONNECT_MIN_MS && quietFor > STREAM_RECONNECT_MIN_MS)
            return true;
        return false;
    }
    if (input.booksStale &&
        shouldReconnectOpenStaleBooks({
            open: readyState === 1,
            openedNow: false,
            staleCount: 1,
            priceCount: 0,
            lastReconnectAt: input.lastReconnectAt ?? 0,
            now: input.now
        })) {
        return true;
    }
    return false;
}
