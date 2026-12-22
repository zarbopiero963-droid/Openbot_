import type { BetSide, BetStatus, Market, MarketLiquidityLevel, Selection } from '@bolt-types/index'
import { executableLevels } from '../execution/bookLevels'

type RawRecord = Record<string, unknown>
function isRecord(value: unknown): value is RawRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function text(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim() !== '')
        return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
        return String(value);
    return undefined;
}
function num(value: unknown): number | undefined {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    return Number.isFinite(parsed) ? parsed : undefined;
}
/** The answer carries this amount (`num` reads an empty text as zero). */
export function hasAmount(value: unknown): boolean {
    return num(value) !== undefined && String(value).trim() !== '';
}
function lineFromCode(code: string): string {
    const digits = code.replace(/\D/g, '');
    if (digits.length < 2)
        return `${digits}.5`;
    return `${Number(digits.slice(0, -1))}.${digits.slice(-1)}`;
}
export function toCatalogMarketKey(marketType: string): string {
    const type = marketType.toUpperCase();
    let match = /^OVER_UNDER_(\d{2,3})$/.exec(type);
    if (match)
        return `OVER_UNDER_${lineFromCode(match[1])}_GOALS`;
    match = /^FIRST_HALF_GOALS_(\d{2,3})$/.exec(type);
    if (match)
        return `OVER_UNDER_${lineFromCode(match[1])}_GOALS_1ST_HALF`;
    match = /^OVER_UNDER_(\d{2,3})_CORNR$/.exec(type);
    if (match)
        return `OVER_UNDER_${lineFromCode(match[1])}_CORNERS`;
    match = /^OVER_UNDER_(\d{2,3})_CARDS$/.exec(type);
    if (match)
        return `OVER_UNDER_${lineFromCode(match[1])}_CARDS`;
    if (type === 'HALF_TIME')
        return 'HALF_TIME';
    if (type === 'HALF_TIME_SCORE')
        return 'HALF_TIME_SCORE';
    return type;
}
export function translateRunnerName(name: string): string {
    const trimmed = name.trim();
    let match = /^(Over|Under)\s+(\d+(?:\.\d+)?)\s+(Goals?|Corners?|Cards?)$/i.exec(trimmed);
    if (match) {
        const prefix = match[1].toLowerCase() === 'over' ? 'Mais de' : 'Menos de';
        const line = match[2].replace('.', ',');
        const unit = /^goal/i.test(match[3]) ? 'gols' : /^corner/i.test(match[3]) ? 'Escanteios' : 'Cartões';
        return `${prefix} ${line} ${unit}`;
    }
    match = /^(Over|Under)\s+(\d+(?:\.\d+)?)$/i.exec(trimmed);
    if (match) {
        return `${match[1].toLowerCase() === 'over' ? 'Mais de' : 'Menos de'} ${match[2].replace('.', ',')} gols`;
    }
    if (/^the draw$|^draw$/i.test(trimmed))
        return 'Empate';
    if (/^yes$/i.test(trimmed))
        return 'Sim';
    if (/^no$/i.test(trimmed))
        return 'Não';
    return trimmed;
}
export interface Ex96MarketCatalogue {
    marketId: string;
    marketName: string;
    marketType: string;
    eventId?: string;
    inPlay?: boolean;
    runners: Array<{
        selectionId: string;
        runnerName: string;
        sortPriority: number;
    }>;
}
export function parseEventDetails(payload: unknown): Ex96MarketCatalogue[] {
    if (!isRecord(payload))
        return [];
    const catalogues = Array.isArray(payload.marketCatalogues) ? payload.marketCatalogues : [];
    const result: Ex96MarketCatalogue[] = [];
    for (const raw of catalogues) {
        if (!isRecord(raw))
            continue;
        const marketId = text(raw.marketId);
        if (!marketId)
            continue;
        const description = isRecord(raw.description) ? raw.description : {};
        const event = isRecord(raw.event) ? raw.event : {};
        const runners = (Array.isArray(raw.runners) ? raw.runners : [])
            .filter(isRecord)
            .map((runner) => ({
            selectionId: text(runner.selectionId) ?? '',
            runnerName: text(runner.runnerName) ?? '',
            sortPriority: num(runner.sortPriority) ?? 0
        }))
            .filter((runner) => runner.selectionId !== '')
            .sort((a, b) => a.sortPriority - b.sortPriority);
        result.push({
            marketId,
            marketName: text(raw.marketName) ?? 'Mercado',
            marketType: text(description.marketType) ?? 'CUSTOM',
            eventId: text(event.id),
            inPlay: raw.inPlay === true,
            runners
        });
    }
    return result;
}
export interface Ex96RunnerPrice {
    back?: number;
    backSize?: number;
    lay?: number;
    laySize?: number;
    locked: boolean;
    ltp?: number;
    tv?: number;
}
export interface Ex96MarketPrices {
    marketId: string;
    status?: string;
    marketType?: string;
    inPlay?: boolean;
    bettingEnabled: boolean;
    runners: Map<string, Ex96RunnerPrice>;
    quotedAt?: number;
}
function bestLevel(levels: unknown): {
    odds?: number;
    amount?: number;
} {
    if (!Array.isArray(levels))
        return {};
    const first = levels.filter(isRecord).sort((a, b) => (num(a.index) ?? 0) - (num(b.index) ?? 0))[0];
    return first ? { odds: num(first.odds), amount: num(first.amount) } : {};
}
const rawLevels = new WeakMap<object, {
    back: unknown;
    lay: unknown;
}>();
export function ex96RawLevels(runner: Ex96RunnerPrice | null | undefined): {
    back: unknown;
    lay: unknown;
} | null {
    return runner ? rawLevels.get(runner) ?? null : null;
}
export function parsePriceMessage(message: unknown): Ex96MarketPrices | null {
    if (!isRecord(message))
        return null;
    const marketId = text(message.id);
    if (!marketId || !Array.isArray(message.rc))
        return null;
    const definition = isRecord(message.marketDefinition) ? message.marketDefinition : undefined;
    const runners = new Map<string, Ex96RunnerPrice>();
    for (const runner of message.rc) {
        if (!isRecord(runner))
            continue;
        const id = text(runner.id);
        if (!id)
            continue;
        const back = bestLevel(runner.bdatb);
        const lay = bestLevel(runner.bdatl);
        const price: Ex96RunnerPrice = {
            back: back.odds,
            backSize: back.amount,
            lay: lay.odds,
            laySize: lay.amount,
            locked: runner.locked === true,
            ltp: num(runner.ltp),
            tv: num(runner.tv)
        };
        // The same runner twice (two lines of a handicap market): it is not known which one is asked for, no levels.
        if (!runners.has(id)) rawLevels.set(price, { back: runner.bdatb, lay: runner.bdatl })
        runners.set(id, price);
    }
    return {
        marketId,
        status: text(definition?.status),
        marketType: text(definition?.marketType) ?? text(definition?.name),
        inPlay: typeof definition?.inPlay === 'boolean' ? definition.inPlay : undefined,
        bettingEnabled: message.bettingEnabled !== false && message.enabled !== false,
        runners
    };
}
export function decodeSockJsFrame(frame: string): unknown[] {
    if (!frame || frame[0] !== 'a')
        return [];
    try {
        const inner = JSON.parse(frame.slice(1));
        if (!Array.isArray(inner))
            return [];
        const out: unknown[] = [];
        for (const item of inner) {
            if (typeof item !== 'string')
                continue;
            try {
                out.push(JSON.parse(item));
            }
            catch {
            }
        }
        return out;
    }
    catch {
        return [];
    }
}
export function buildMarkets(eventId: string, catalogues: Ex96MarketCatalogue[], prices: Map<string, Ex96MarketPrices>): Market[] {
    return catalogues.map((catalogue) => {
        const marketPrices = prices.get(catalogue.marketId);
        const selections: Selection[] = catalogue.runners.map((runner) => {
            const price = marketPrices?.runners.get(runner.selectionId);
            const usable = price && !price.locked && marketPrices?.bettingEnabled !== false;
            return {
                id: runner.selectionId,
                name: translateRunnerName(runner.runnerName),
                backOdds: usable ? price.back : undefined,
                layOdds: usable ? price.lay : undefined,
                backAvailable: usable ? price.backSize : undefined,
                layAvailable: usable ? price.laySize : undefined
            };
        });
        return {
            id: catalogue.marketId,
            eventId,
            name: catalogue.marketName,
            type: toCatalogMarketKey(catalogue.marketType),
            status: marketPrices?.status ?? (marketPrices ? 'OPEN' : 'UNKNOWN'),
            selections
        };
    });
}
/**
 * RC-D04: the market as the simulator needs it, with every published level. A state that is not in the answer
 * is not "open". The signal keeps using buildMarkets.
 */
export function buildExecutableMarket(eventId: string, catalogue: Ex96MarketCatalogue, prices: Ex96MarketPrices): Market {
    const offers = (levels: unknown, side: BetSide): MarketLiquidityLevel[] =>
        executableLevels((Array.isArray(levels) ? levels : []).filter(isRecord).map((level) => ({ odds: num(level.odds), available: num(level.amount) })), side);
    return {
        id: catalogue.marketId,
        eventId,
        name: catalogue.marketName,
        type: toCatalogMarketKey(catalogue.marketType),
        status: prices.status ?? 'UNKNOWN',
        // The delay of the house (`betDelay`) is known only from the answer to an order.
        ...(prices.inPlay === undefined ? {} : { inPlay: prices.inPlay }),
        ...(prices.quotedAt === undefined ? {} : { capturedAt: new Date(prices.quotedAt).toISOString() }),
        selections: catalogue.runners.map((runner) => {
            const price = prices.runners.get(runner.selectionId);
            const levels = price && !price.locked && prices.bettingEnabled ? ex96RawLevels(price) : null;
            return {
                id: runner.selectionId,
                name: translateRunnerName(runner.runnerName),
                backOffers: offers(levels?.back, 'BACK'),
                layOffers: offers(levels?.lay, 'LAY')
            };
        })
    };
}
export interface Ex96PlaceBetInput {
    marketId: string;
    selectionId: string;
    price: number;
    size: number;
    side: 'BACK' | 'LAY';
    persistenceType?: 'LAPSE' | 'PERSIST';
}
export function buildPlaceBetsBody(input: Ex96PlaceBetInput, now = Date.now()): Record<string, unknown> {
    const suffix = Math.random().toString(36).slice(2, 7);
    return {
        [input.marketId]: [
            {
                selectionId: Number(input.selectionId),
                handicap: 0,
                price: input.price,
                size: input.size,
                side: input.side,
                betUuid: `${input.marketId}_${input.selectionId}_0__${now}-${suffix}`,
                betType: 'EXCHANGE',
                netPLBetslipEnabled: false,
                netPLMarketPageEnabled: false,
                quickStakesEnabled: true,
                confirmBetsEnabled: false,
                applicationType: 'WEB',
                mobile: false,
                isEachWay: false,
                eachWayData: {},
                page: 'multi-market',
                persistenceType: input.persistenceType ?? 'LAPSE',
                placedUsingEnterKey: false
            }
        ]
    };
}
export interface Ex96PlaceBetResponse {
    ok: boolean;
    offerId?: string;
    betDelay?: number;
    error?: string;
}
export function parsePlaceBetsResponse(payload: unknown, marketId: string): Ex96PlaceBetResponse {
    if (!isRecord(payload))
        return { ok: false, error: 'Resposta vazia da 96ex' };
    const entry = payload[marketId];
    if (!isRecord(entry)) {
        const message = text(payload.message) ?? text(payload.error) ?? JSON.stringify(payload).slice(0, 200);
        return { ok: false, error: message };
    }
    const status = text(entry.status) ?? 'UNKNOWN';
    const offerIds = isRecord(entry.offerIds) ? Object.values(entry.offerIds) : [];
    const offerId = offerIds.map(text).find(Boolean);
    if (status !== 'OK' || !offerId) {
        const reason = text(entry.error) ?? text(entry.exceptionMessage) ?? text(entry.message) ?? status;
        return { ok: false, error: `96ex recusou a aposta: ${reason}` };
    }
    return { ok: true, offerId, betDelay: num(entry.betDelay) };
}
export interface Ex96CurrentBet {
    offerId: string;
    marketId: string;
    eventId: string;
    selectionId: string;
    side: 'BACK' | 'LAY';
    price: number;
    averagePrice: number;
    offerState: string;
    sizePlaced: number;
    sizeMatched: number;
    sizeRemaining: number;
    /** 96EX did not give the amount: the size above is only a default. */
    sizeMatchedMissing?: boolean;
    sizeRemainingMissing?: boolean;
    marketType?: string;
    placedDate?: number;
    profit?: number;
    settledDate?: number;
    raw: Record<string, unknown>;
}
export function parseCurrentBets(payload: unknown): Ex96CurrentBet[] {
    return mergeOfferFragments(parseCurrentBetRows(payload));
}
export function mergeOfferFragments(rows: Ex96CurrentBet[]): Ex96CurrentBet[] {
    const groups = new Map<string, Ex96CurrentBet[]>();
    for (const row of rows) {
        const list = groups.get(row.offerId);
        if (list)
            list.push(row);
        else
            groups.set(row.offerId, [row]);
    }
    const merged: Ex96CurrentBet[] = [];
    for (const list of groups.values()) {
        if (list.length === 1) {
            merged.push(list[0]);
            continue;
        }
        const sizeMatched = round2(list.reduce((sum, r) => sum + r.sizeMatched, 0));
        const weighted = list.reduce((sum, r) => sum + r.sizeMatched * (r.averagePrice || r.price), 0);
        const open = list.find((r) => r.sizeRemaining > 0);
        const sizeRemaining = round2(open?.sizeRemaining ?? 0);
        const sizePlaced = Math.max(...list.map((r) => r.sizePlaced), round2(sizeMatched + sizeRemaining));
        const settled = list.every((r) => r.settledDate !== undefined);
        const profits = list.map((r) => r.profit).filter((p): p is number => p !== undefined);
        const base = open ?? list[0];
        merged.push({
            ...base,
            offerState: open ? open.offerState : list[0].offerState,
            sizeMatched,
            sizeRemaining,
            ...missingAmounts(list.some((r) => r.sizeMatchedMissing), !open && list.some((r) => r.sizeRemainingMissing)),
            sizePlaced,
            averagePrice: sizeMatched > 0 ? Math.round((weighted / sizeMatched) * 1000) / 1000 : base.averagePrice,
            profit: settled && profits.length === list.length ? round2(profits.reduce((a, b) => a + b, 0)) : undefined,
            settledDate: settled ? Math.max(...list.map((r) => r.settledDate ?? 0)) : undefined,
            raw: base.raw
        });
    }
    return merged;
}
function round2(n: number): number {
    return Math.round(n * 100) / 100;
}
function parseCurrentBetRows(payload: unknown): Ex96CurrentBet[] {
    if (!Array.isArray(payload))
        return [];
    return payload.filter(isRecord).map((bet): Ex96CurrentBet => ({
        offerId: text(bet.offerId) ?? '',
        marketId: text(bet.marketId) ?? '',
        eventId: text(bet.eventId) ?? '',
        selectionId: text(bet.selectionId) ?? '',
        side: text(bet.side) === 'LAY' ? 'LAY' : 'BACK',
        price: num(bet.price) ?? 0,
        averagePrice: num(bet.averagePrice) ?? 0,
        offerState: text(bet.offerState) ?? 'UNKNOWN',
        sizePlaced: num(bet.sizePlaced) ?? 0,
        sizeMatched: num(bet.sizeMatched) ?? 0,
        sizeRemaining: num(bet.sizeRemaining) ?? 0,
        ...missingAmounts(!hasAmount(bet.sizeMatched), !hasAmount(bet.sizeRemaining)),
        marketType: text(bet.marketType),
        placedDate: num(bet.placedDate),
        profit: num(bet.profit),
        settledDate: num(bet.settledDate),
        raw: bet
    })).filter((bet) => bet.offerId !== '');
}
export interface Ex96SettledBet {
    offerId: string;
    offerState: string;
    profit: number;
    /** 96EX did not give the result: `profit` is only a default. */
    profitMissing?: boolean;
    averagePrice: number;
    sizeMatched: number;
    /** 96EX did not give the matched amount: `sizeMatched` is only a default. */
    sizeMatchedMissing?: boolean;
    settledDate?: number;
    marketId?: string;
    selectionId?: string;
    side?: 'BACK' | 'LAY';
    price?: number;
    sizePlaced?: number;
    placedDate?: number;
    eventName?: string;
}
function nestedText(row: RawRecord, keys: string[]): string | undefined {
    for (const key of keys) {
        const direct = text(row[key]);
        if (direct)
            return direct;
    }
    const market = isRecord(row.market) ? row.market : undefined;
    if (market) {
        const fromMarket = text(market.marketId) ?? text(market.id);
        if (fromMarket && keys.includes('marketId'))
            return fromMarket;
    }
    const event = isRecord(row.event) ? row.event : undefined;
    if (event && keys.includes('eventName')) {
        return text(event.eventName) ?? text(event.name);
    }
    return undefined;
}
export function parseSettledMyBets(payload: unknown): Ex96SettledBet[] {
    const content = isRecord(payload) && Array.isArray(payload.content) ? payload.content : Array.isArray(payload) ? payload : [];
    const out: Ex96SettledBet[] = [];
    for (const raw of content) {
        if (!isRecord(raw))
            continue;
        const offerId = text(raw.offerId);
        if (!offerId)
            continue;
        const marketId = nestedText(raw, ['marketId']);
        const selectionId = text(raw.selectionId) ?? (isRecord(raw.runner) ? text(raw.runner.selectionId) : undefined);
        const sideRaw = text(raw.side);
        out.push({
            offerId,
            offerState: text(raw.offerState) ?? '',
            profit: num(raw.profit) ?? 0,
            ...(!hasAmount(raw.profit) ? { profitMissing: true } : {}),
            averagePrice: num(raw.averagePrice) ?? num(raw.avgPriceMatched) ?? 0,
            sizeMatched: num(raw.sizeMatched) ?? 0,
            ...(!hasAmount(raw.sizeMatched) ? { sizeMatchedMissing: true } : {}),
            settledDate: num(raw.settledDate),
            ...(marketId ? { marketId } : {}),
            ...(selectionId ? { selectionId } : {}),
            ...(sideRaw === 'LAY' || sideRaw === 'BACK' ? { side: sideRaw } : {}),
            ...(num(raw.price) != null ? { price: num(raw.price) } : {}),
            ...(num(raw.sizePlaced) != null ? { sizePlaced: num(raw.sizePlaced) } : {}),
            ...(num(raw.placedDate) != null ? { placedDate: num(raw.placedDate) } : {}),
            ...(nestedText(raw, ['eventName']) ? { eventName: nestedText(raw, ['eventName']) } : {})
        });
    }
    return out;
}
/**
 * RC-C03: one offer from every entry of the settled list with its number, whatever their order. The parts closed for
 * zero are only the rest of the order. Null when the entries do not add up to one answer: an amount or a result is
 * missing, or they were closed in different ways.
 */
export function mergeSettledFragments(rows: Ex96SettledBet[]): Ex96SettledBet | null {
    if (rows.length <= 1)
        return rows[0] ?? null;
    if (rows.some((row) => row.sizeMatchedMissing || row.profitMissing || (row.sizeMatched <= 0 && row.profit !== 0)))
        return null;
    const matched = rows.filter((row) => row.sizeMatched > 0);
    const states = new Set((matched.length > 0 ? matched : rows).map((row) => row.offerState.toUpperCase()));
    if (states.size !== 1)
        return null;
    // A zero on a part closed for the rest may only mean that it is not settled yet: so is the whole.
    if (matched.some((row) => row.profit === 0 && /CANCEL|LAPSE/i.test(row.offerState)))
        return null;
    const sizeMatched = round2(matched.reduce((sum, row) => sum + row.sizeMatched, 0));
    const priced = matched.length > 0 && matched.every((row) => row.averagePrice > 1);
    const sizes = rows.map((row) => row.sizePlaced).filter((size): size is number => size !== undefined);
    return {
        ...(matched[0] ?? rows[0]),
        sizeMatched,
        profit: round2(matched.reduce((sum, row) => sum + row.profit, 0)),
        averagePrice: priced ? Math.round((matched.reduce((sum, row) => sum + row.sizeMatched * row.averagePrice, 0) / sizeMatched) * 1000) / 1000 : 0,
        ...(sizes.length > 0 ? { sizePlaced: Math.max(...sizes) } : {})
    };
}
function missingAmounts(matched: boolean, remaining: boolean): Pick<Ex96CurrentBet, 'sizeMatchedMissing' | 'sizeRemainingMissing'> {
    return { ...(matched ? { sizeMatchedMissing: true } : {}), ...(remaining ? { sizeRemainingMissing: true } : {}) };
}
/** RC-C02: quantities for the row, only as 96EX gives them. */
export function ex96Quantities(offer: Pick<Ex96CurrentBet, 'offerState' | 'sizeMatched' | 'sizeRemaining' | 'sizeMatchedMissing' | 'sizeRemainingMissing'>): { matchedStake?: number; remainingStake?: number } {
    if (offer.sizeMatchedMissing)
        return {};
    const closed = ['LAPSED', 'CANCELLED', 'VOIDED', 'SETTLED'].includes(offer.offerState.toUpperCase());
    return { matchedStake: offer.sizeMatched, remainingStake: closed ? 0 : offer.sizeRemainingMissing ? undefined : offer.sizeRemaining };
}
export function mapOfferState(bet: Pick<Ex96CurrentBet, 'offerState' | 'sizeMatched' | 'sizeRemaining'>): BetStatus {
    const state = bet.offerState.toUpperCase();
    if (state === 'LAPSED')
        return bet.sizeMatched > 0 ? 'ACCEPTED' : 'LAPSED';
    if (state === 'CANCELLED')
        return bet.sizeMatched > 0 ? 'ACCEPTED' : 'CANCELLED';
    if (state === 'VOIDED')
        return 'VOIDED';
    if (state === 'SETTLED')
        return 'SETTLED';
    if (state === 'MATCHED')
        return 'ACCEPTED';
    if (state === 'PLACED')
        return bet.sizeMatched > 0 && bet.sizeRemaining <= 0 ? 'ACCEPTED' : 'UNMATCHED';
    if (state === 'PENDING')
        return 'PENDING';
    return 'UNKNOWN';
}
export function buildCancelBetsBody(bet: Ex96CurrentBet): Record<string, unknown> {
    const keepAsText = new Set(['handicap', 'lastSizeCancelled', 'marketId', 'eventId', 'raceId', 'competitionId']);
    const offer: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(bet.raw)) {
        offer[key] =
            typeof value === 'string' && !keepAsText.has(key) && /^-?\d+(\.\d+)?$/.test(value)
                ? Number(value)
                : value;
    }
    return { [bet.marketId]: [offer] };
}
export function parseCancelBetsResponse(payload: unknown, marketId: string): {
    ok: boolean;
    error?: string;
} {
    if (!isRecord(payload))
        return { ok: false, error: 'Resposta vazia da 96ex' };
    const entry = payload[marketId];
    if (!isRecord(entry))
        return { ok: false, error: JSON.stringify(payload).slice(0, 200) };
    const status = text(entry.status) ?? 'UNKNOWN';
    return status === 'OK' ? { ok: true } : { ok: false, error: text(entry.error) ?? status };
}
