/** Verifica estado de login pela DOM da página Betfair (desktop + mobile BR). */

function isExpiredSessionTextExpr(): string {
  return `(function isExpiredSessionText(t) {
    return (
      t.includes('a sessão expirou') ||
      t.includes('sessão expirou') ||
      t.includes('sessão expirada') ||
      t.includes('sua sessão expirou') ||
      t.includes('session expired') ||
      t.includes('you have been logged out') ||
      t.includes('you have been disconnected') ||
      t.includes('você foi desconectado')
    );
  })`
}

export const PAGE_SESSION_CHECK_SCRIPT = `
(function() {
  const href = location.href.toLowerCase();
  const isExpiredSessionText = ${isExpiredSessionTextExpr()};

  if (href.includes('identitysso') || href.includes('/view/login')) {
    return 'login_form';
  }

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  const text = document.body?.innerText || '';
  const lowerText = text.toLowerCase();

  const dialogs = document.querySelectorAll(
    '[role="dialog"], .dialog, .modal, .modal-dialog, .keep-alive-modal-dialog, .generic-style.keep-alive-modal-dialog, [class*="keep-alive"]'
  );
  for (const dialog of dialogs) {
    if (!isVisible(dialog)) continue;
    const dialogText = (dialog.textContent || '').toLowerCase();
    if (isExpiredSessionText(dialogText) || dialogText.includes('desconectado')) {
      return 'session_expired';
    }
  }

  if (
    lowerText.includes('a sessão expirou') ||
    lowerText.includes('sua sessão expirou e você foi desconectado')
  ) {
    return 'session_expired';
  }

  // CTA explícito de login (mobile: "Login / Abrir conta")
  const loginCandidates = document.querySelectorAll(
    '#login, button.loginButton, a.loginButton, #ssc-lis, a[href*="login"], button[data-testid*="login"]'
  );
  for (const el of loginCandidates) {
    if (!isVisible(el)) continue;
    const label = ((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || '')).toLowerCase();
    if (
      /login\\s*\\/?\\s*abrir conta/.test(label) ||
      label.includes('fazer login') ||
      label.includes('sign in') ||
      /^\\s*login(\\s*\\/.*)?\\s*$/.test(label.trim())
    ) {
      return 'login_form';
    }
  }

  // Texto do cabeçalho (primeiros ~800 chars costumam ter saldo ou Login)
  const headerSlice = text.slice(0, 800).toLowerCase();
  if (/login\\s*\\/?\\s*abrir conta/.test(headerSlice)) {
    return 'login_form';
  }

  const visiblePasswordInputs = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
  const visibleUsernameInputs = [...document.querySelectorAll('input[type="text"], input[type="email"]')].filter((el) => {
    if (!isVisible(el)) return false;
    const ph = (el.getAttribute('placeholder') || '').toLowerCase();
    const name = (el.getAttribute('name') || '').toLowerCase();
    return (
      ph.includes('e-mail') ||
      ph.includes('usuário') ||
      ph.includes('email') ||
      ph.includes('nome de u') ||
      name === 'username'
    );
  });

  if (visiblePasswordInputs.length > 0 && visibleUsernameInputs.length > 0) {
    return 'login_form';
  }

  if (/faça o login acima|faça login|log in above|login needed/i.test(text)) {
    return 'login_form';
  }

  // --- Sinais de logado ---

  // Mobile: saldo R$ no topo (ao lado do ícone da conta), sem CTA de login
  const moneyNodes = [...document.querySelectorAll('span, div, a, button, p')];
  for (const el of moneyNodes) {
    if (!isVisible(el)) continue;
    const raw = (el.textContent || '').replace(/\\s+/g, ' ').trim();
    if (!/^r\\$\\s*[\\d]+([.,]\\d+)?$/i.test(raw)) continue;
    const rect = el.getBoundingClientRect();
    // Cabeçalho / faixa superior
    if (rect.top < 140 && rect.width < 220) {
      return 'logged_in';
    }
  }

  // Qualquer "R$ 117,14" no header slice
  if (/r\\$\\s*[\\d]+([.,]\\d+)?/.test(headerSlice) && !/login\\s*\\/?\\s*abrir conta/.test(headerSlice)) {
    return 'logged_in';
  }

  const depositBtn =
    document.querySelector('a.ssc-deposit') ||
    document.querySelector('a[data-gtml="Deposit"]') ||
    document.querySelector('[data-testid="deposit"]');
  if (depositBtn && isVisible(depositBtn)) return 'logged_in';

  const saldoLink =
    document.querySelector('a[data-gtml="account balance"]') ||
    document.querySelector('a.ssc-sb') ||
    document.querySelector('a.ssc-hb');
  if (saldoLink && isVisible(saldoLink)) return 'logged_in';

  const minhaConta = document.querySelector('.ssc-un');
  if (minhaConta && isVisible(minhaConta)) return 'logged_in';

  if (/principal\\s*r\\$\\s*[\\d.,]+/i.test(text)) return 'logged_in';

  if (
    /saldo principal|main wallet|available to bet|disponível para apostar/i.test(lowerText) &&
    visiblePasswordInputs.length === 0
  ) {
    return 'logged_in';
  }

  // Nav autenticada: Cash Out / Minhas Apostas com badge de contagem
  const cashOut = [...document.querySelectorAll('a, button, span, div')].find((el) => {
    if (!isVisible(el)) return false;
    const label = (el.textContent || '').toLowerCase();
    return /cash\\s*out|saque rápido/.test(label) && /\\d/.test(label);
  });
  if (cashOut) return 'logged_in';

  if (
    /\\bsaldo\\b/i.test(lowerText) &&
    /r\\$\\s*[\\d.,]+/i.test(text) &&
    visiblePasswordInputs.length === 0 &&
    !/login\\s*\\/?\\s*abrir conta/i.test(text)
  ) {
    return 'logged_in';
  }

  return 'unknown';
})()
`

/** Clica em OK no modal "A sessão expirou" da Betfair. */
export const DISMISS_EXPIRED_SESSION_SCRIPT = `
(function() {
  const isExpiredSessionText = ${isExpiredSessionTextExpr()};

  const roots = document.querySelectorAll(
    '[role="dialog"], .dialog, .modal, .modal-dialog, .keep-alive-modal-dialog, [class*="keep-alive"]'
  );

  function buttonLabel(el) {
    return (
      el.textContent ||
      el.value ||
      el.getAttribute('aria-label') ||
      ''
    ).trim().toLowerCase();
  }

  for (const root of roots) {
    const t = (root.textContent || '').toLowerCase();
    if (!isExpiredSessionText(t) && !t.includes('desconectado')) continue;
    const buttons = [...root.querySelectorAll('button, a, input[type="button"], [role="button"]')];
    const ok = buttons.find((el) => {
      const label = buttonLabel(el);
      return label === 'ok' || label === 'continuar' || label === 'entrar';
    });
    if (ok) {
      ok.click();
      return true;
    }
  }
  return false;
})()
`

export type PageSessionState = 'logged_in' | 'login_form' | 'session_expired' | 'unknown'

export function isPageLoggedIn(state: PageSessionState): boolean {
  return state === 'logged_in'
}

export function isPageLoginForm(state: PageSessionState): boolean {
  return state === 'login_form'
}

export function isPageSessionExpired(state: PageSessionState): boolean {
  return state === 'session_expired'
}
