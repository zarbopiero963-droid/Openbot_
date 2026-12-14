import type { WebContents } from 'electron'
import { logger } from '@logging/index'

/** Scripts de automação DOM para Betfair (cookies, login, sessão). */

export const ACCEPT_COOKIES_SCRIPT = `
(async function() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function normalizeLabel(el) {
    return (
      el.textContent ||
      el.value ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      ''
    )
      .trim()
      .replace(/\\s+/g, ' ');
  }

  function clickAcceptInRoot(root) {
    const candidates = [
      ...root.querySelectorAll(
        'button, a, input[type="button"], input[type="submit"], [role="button"]'
      )
    ];

    const acceptBtn = candidates.find((el) => {
      const label = normalizeLabel(el).toLowerCase();
      return (
        label.includes('aceitar todos') ||
        label.includes('accept all') ||
        label === 'aceitar' ||
        label === 'accept'
      );
    });
    if (acceptBtn) {
      acceptBtn.click();
      return true;
    }

    const onetrust =
      root.querySelector('#onetrust-accept-btn-handler') ||
      root.querySelector('button.onetrust-close-btn-handler') ||
      root.querySelector('[id*="accept-btn"]');
    if (onetrust) {
      onetrust.click();
      return true;
    }

    const necessaryBtn = candidates.find((el) => {
      const label = normalizeLabel(el).toLowerCase();
      return (
        label.includes('permitir apenas') ||
        label.includes('only necessary') ||
        label.includes('cookies necessários')
      );
    });
    if (necessaryBtn) {
      necessaryBtn.click();
      return true;
    }

    return false;
  }

  function walkRoots(root, fn) {
    if (fn(root)) return true;

    const elements = root.querySelectorAll ? root.querySelectorAll('*') : [];
    for (const el of elements) {
      if (el.shadowRoot && walkRoots(el.shadowRoot, fn)) return true;
    }

    const iframes = root.querySelectorAll ? root.querySelectorAll('iframe') : [];
    for (const iframe of iframes) {
      try {
        const doc = iframe.contentDocument;
        if (doc && walkRoots(doc, fn)) return true;
      } catch {
        // cross-origin
      }
    }

    return false;
  }

  function isCookieBannerVisible() {
    const text = (document.body?.innerText || '').toLowerCase();
    return (
      text.includes('valorizamos sua privacidade') ||
      text.includes('we value your privacy') ||
      text.includes('central de preferências') ||
      text.includes('aceitar todos os cookies')
    );
  }

  let cookiesAccepted = false;

  for (let attempt = 0; attempt < 60; attempt++) {
    const clicked = walkRoots(document, clickAcceptInRoot);
    if (clicked) {
      cookiesAccepted = true;
      await sleep(900);
    }

    if (!isCookieBannerVisible()) {
      return { ok: true, cookiesAccepted, step: 'banner_hidden' };
    }

    await sleep(350);
  }

  if (!isCookieBannerVisible()) {
    return { ok: true, cookiesAccepted, step: 'banner_hidden_timeout' };
  }

  return { ok: false, error: 'COOKIE_BANNER_TIMEOUT', cookiesAccepted };
})()
`

export const WAIT_SSO_LOGIN_FORM_SCRIPT = `
(async function() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function fieldMeta(el) {
    return [
      el.getAttribute('placeholder') || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('name') || '',
      el.getAttribute('id') || ''
    ]
      .join(' ')
      .toLowerCase();
  }

  function isUsernameField(el) {
    const meta = fieldMeta(el);
    return (
      meta.includes('e-mail') ||
      meta.includes('email') ||
      meta.includes('usuário') ||
      meta.includes('username') ||
      el.name === 'username' ||
      el.id === 'username'
    );
  }

  function findLoginForm() {
    const passwordInput =
      document.querySelector('input[type="password"]') ||
      document.querySelector('input[name="password"]') ||
      document.querySelector('input#password');

    const usernameInput =
      document.querySelector('input[name="username"]') ||
      document.querySelector('input#username') ||
      document.querySelector('input[type="email"]') ||
      [...document.querySelectorAll('input[type="text"]')].find(isUsernameField);

    return passwordInput && usernameInput ? { usernameInput, passwordInput } : null;
  }

  for (let attempt = 0; attempt < 50; attempt++) {
    const form = findLoginForm();
    if (form) return { ok: true, step: 'form_ready' };
    await sleep(400);
  }

  return { ok: false, error: 'SSO_FORM_TIMEOUT' };
})()
`

export const FILL_AND_SUBMIT_LOGIN_SCRIPT = `
(async function(username, password) {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function setValue(el, value) {
    const text = String(value ?? '');
    const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : null;
    if (!proto) {
      el.value = text;
    } else {
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, text);
      else el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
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

  const passwordInputs = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
  const passwordInput =
    passwordInputs.find((el) => {
      const ph = (el.getAttribute('placeholder') || '').toLowerCase();
      return ph.includes('senha') || ph.includes('password');
    }) ||
    document.querySelector('input[name="password"]') ||
    document.querySelector('input#password') ||
    passwordInputs[0];

  const usernameInput =
    document.querySelector('input[name="username"]') ||
    document.querySelector('input#username') ||
    [...document.querySelectorAll('input[type="email"], input[type="text"]')].filter(isVisible).find((el) => {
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

  if (!usernameInput || !passwordInput) {
    return { ok: false, error: 'FORM_NOT_FOUND' };
  }

  usernameInput.focus();
  usernameInput.click();
  setValue(usernameInput, username);
  await sleep(500);

  passwordInput.focus();
  passwordInput.click();
  setValue(passwordInput, password);
  await sleep(500);

  const submit =
    document.querySelector('button[type="submit"]') ||
    document.querySelector('input[type="submit"]') ||
    [...document.querySelectorAll('button')].find((b) => {
      const label = (b.textContent || b.value || '').trim().toLowerCase();
      return /fazer login|login|entrar|sign in/.test(label);
    });

  if (!submit) return { ok: false, error: 'SUBMIT_NOT_FOUND' };

  submit.click();
  return { ok: true };
})()
`

export const INSTALL_BROWSER_PASSWORD_SAVE_SCRIPT = `
(function() {
  if (window.__boltBrowserPasswordSave) return;
  window.__boltBrowserPasswordSave = true;

  function findFields() {
    const passwordInput = document.querySelector('input[type="password"]');
    const usernameInput =
      document.querySelector('input[name="username"]') ||
      document.querySelector('input#username') ||
      document.querySelector('input[type="email"]') ||
      [...document.querySelectorAll('input[type="text"]')].find((el) => {
        const meta = [
          el.getAttribute('placeholder') || '',
          el.getAttribute('aria-label') || '',
          el.getAttribute('name') || ''
        ]
          .join(' ')
          .toLowerCase();
        return meta.includes('e-mail') || meta.includes('email') || meta.includes('usuário') || meta.includes('username');
      });
    if (!passwordInput || !usernameInput) return null;
    const username = (usernameInput.value || '').trim();
    const password = (passwordInput.value || '').trim();
    if (!username || !password) return null;
    return { username, password };
  }

  async function saveToBrowser() {
    const creds = findFields();
    if (!creds || !window.PasswordCredential) return;
    try {
      await navigator.credentials.store(
        new PasswordCredential({
          id: creds.username,
          password: creds.password,
          name: creds.username
        })
      );
    } catch (err) {
      // Chromium pode exibir o prompt nativo de salvar senha
    }
  }

  document.addEventListener('submit', () => {
    setTimeout(saveToBrowser, 0);
  }, true);

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!target) return;
    const button =
      target.closest('button, input[type="submit"]') ||
      (target.tagName === 'BUTTON' || target.tagName === 'INPUT' ? target : null);
    if (!button) return;
    const label = (button.textContent || button.value || '').trim().toLowerCase();
    if (/fazer login|entrar|sign in/.test(label)) {
      setTimeout(saveToBrowser, 0);
    }
  }, true);
})()
`

export const READ_LOGIN_CREDS_SCRIPT = `
(function() {
  const usernameInput =
    document.querySelector('input[name="username"]') ||
    document.querySelector('input#username');
  const passwordInput =
    document.querySelector('input[name="password"]') ||
    document.querySelector('input#password');
  if (!usernameInput || !passwordInput) return { ok: false, error: 'FORM_NOT_FOUND' };
  const username = (usernameInput.value || '').trim();
  const password = (passwordInput.value || '').trim();
  if (!username || !password) return { ok: false, error: 'CREDENTIALS_NOT_AUTOFILLED' };
  return { ok: true, username, password };
})()
`

export const CHECK_LOGIN_FILLED_SCRIPT = `
(function() {
  const username =
    document.querySelector('input[name="username"]') ||
    document.querySelector('input#username') ||
    document.querySelector('input[type="email"]');
  const password =
    document.querySelector('input[type="password"]') ||
    document.querySelector('input[name="password"]');
  return Boolean((username?.value || '').trim() && (password?.value || '').trim());
})()
`

export const SUBMIT_FILLED_LOGIN_SCRIPT = `
(async function() {
  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findSubmitButton() {
    return (
      [...document.querySelectorAll('button, input[type="submit"]')].find((btn) => {
        const label = (btn.textContent || btn.value || '').trim().toLowerCase();
        return label === 'fazer login' || /fazer login|entrar|sign in/.test(label);
      }) || document.querySelector('button[type="submit"]')
    );
  }

  const usernameInput =
    document.querySelector('input[name="username"]') ||
    document.querySelector('input#username') ||
    document.querySelector('input[type="email"]');
  const passwordInput =
    document.querySelector('input[type="password"]') ||
    document.querySelector('input[name="password"]');

  if (!usernameInput || !passwordInput) {
    return { ok: false, error: 'FORM_NOT_FOUND' };
  }

  const username = (usernameInput.value || '').trim();
  const password = (passwordInput.value || '').trim();
  if (!username || !password) {
    return { ok: false, error: 'CREDENTIALS_NOT_AUTOFILLED' };
  }

  usernameInput.dispatchEvent(new Event('input', { bubbles: true }));
  usernameInput.dispatchEvent(new Event('change', { bubbles: true }));
  passwordInput.dispatchEvent(new Event('input', { bubbles: true }));
  passwordInput.dispatchEvent(new Event('change', { bubbles: true }));

  const submit = findSubmitButton();
  if (!submit) return { ok: false, error: 'SUBMIT_NOT_FOUND' };
  if (submit.disabled) return { ok: false, error: 'SUBMIT_DISABLED' };

  const form = usernameInput.closest('form') || passwordInput.closest('form');
  if (form && typeof form.requestSubmit === 'function') {
    form.requestSubmit(submit);
  } else {
    submit.click();
  }

  return { ok: true };
})()
`

export const CLICK_BROWSER_LOGIN_SCRIPT = `
(async function() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function hasValue(el) {
    return Boolean((el.value || '').trim());
  }

  function fieldMeta(el) {
    return [
      el.getAttribute('placeholder') || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('name') || '',
      el.getAttribute('id') || ''
    ]
      .join(' ')
      .toLowerCase();
  }

  function isUsernameField(el) {
    if (!isVisible(el)) return false;
    const meta = fieldMeta(el);
    return (
      meta.includes('e-mail') ||
      meta.includes('email') ||
      meta.includes('usuário') ||
      meta.includes('username') ||
      el.name === 'username' ||
      el.id === 'username'
    );
  }

  function findLoginFields() {
    const passwordInputs = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
    const passwordInput =
      passwordInputs.find((el) => {
        const meta = fieldMeta(el);
        return meta.includes('senha') || meta.includes('password');
      }) ||
      document.querySelector('input[name="password"]') ||
      document.querySelector('input#password') ||
      passwordInputs[0];

    const usernameInput =
      document.querySelector('input[name="username"]') ||
      document.querySelector('input#username') ||
      [...document.querySelectorAll('input[type="email"], input[type="text"]')].find(isUsernameField);

    return passwordInput && usernameInput ? { usernameInput, passwordInput } : null;
  }

  function findSubmitButton() {
    return (
      [...document.querySelectorAll('button, input[type="submit"]')].find((btn) => {
        const label = (btn.textContent || btn.value || '').trim().toLowerCase();
        return label === 'fazer login' || /fazer login|entrar|sign in/.test(label);
      }) || document.querySelector('button[type="submit"]')
    );
  }

  function commitField(el) {
    el.focus();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  function findLoginForm() {
    const fields = findLoginFields();
    if (!fields) return null;
    return fields.usernameInput.closest('form') || fields.passwordInput.closest('form');
  }

  const fields = findLoginFields();
  if (!fields) {
    return { ok: false, error: 'FORM_NOT_FOUND' };
  }

  const { usernameInput, passwordInput } = fields;

  usernameInput.focus();
  usernameInput.click();
  await sleep(400);
  passwordInput.focus();
  passwordInput.click();
  await sleep(1200);

  for (let attempt = 0; attempt < 40; attempt++) {
    if (hasValue(usernameInput) && hasValue(passwordInput)) {
      break;
    }
    await sleep(350);
  }

  if (!hasValue(usernameInput) || !hasValue(passwordInput)) {
    return {
      ok: false,
      error: 'CREDENTIALS_NOT_AUTOFILLED',
      autofillDetected: false
    };
  }

  commitField(usernameInput);
  await sleep(200);
  commitField(passwordInput);
  await sleep(400);

  for (let attempt = 0; attempt < 20; attempt++) {
    const submit = findSubmitButton();
    if (submit && !submit.disabled) {
      const form = findLoginForm();
      if (form && typeof form.requestSubmit === 'function') {
        form.requestSubmit(submit);
      } else {
        submit.click();
      }
      return { ok: true, autofillDetected: true };
    }
    await sleep(250);
  }

  return { ok: false, error: 'SUBMIT_DISABLED', autofillDetected: true };
})()
`

export const EXTRACT_LOGIN_CREDENTIALS_SCRIPT = `
(function() {
  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  const passwordInputs = [...document.querySelectorAll('input[type="password"]')].filter(isVisible);
  const passwordInput =
    passwordInputs.find((el) => {
      const ph = (el.getAttribute('placeholder') || '').toLowerCase();
      return ph.includes('senha') || ph.includes('password');
    }) ||
    document.querySelector('input[name="password"]') ||
    document.querySelector('input#password') ||
    passwordInputs[0];

  const usernameInput =
    document.querySelector('input[name="username"]') ||
    document.querySelector('input#username') ||
    [...document.querySelectorAll('input[type="email"], input[type="text"]')].find((el) => {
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

  if (!usernameInput || !passwordInput) {
    return { ok: false, error: 'FORM_NOT_FOUND' };
  }

  const username = (usernameInput.value || '').trim();
  const password = (passwordInput.value || '').trim();
  if (!username || !password) {
    return { ok: false, error: 'EMPTY_FIELDS' };
  }

  return { ok: true, username, password };
})()
`

export const INSTALL_LOGIN_CAPTURE_SCRIPT = `
(function() {
  if (window.__boltLoginCaptureInstalled) return { ok: true, already: true };
  window.__boltLoginCaptureInstalled = true;

  function extractCreds() {
    const passwordInput = document.querySelector('input[type="password"]');
    const usernameInput =
      document.querySelector('input[name="username"]') ||
      document.querySelector('input#username') ||
      document.querySelector('input[type="email"]') ||
      [...document.querySelectorAll('input[type="text"]')].find((el) => {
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

    if (!passwordInput || !usernameInput) return null;
    const username = (usernameInput.value || '').trim();
    const password = (passwordInput.value || '').trim();
    if (!username || !password) return null;
    return { username, password };
  }

  function capture() {
    const creds = extractCreds();
    if (creds) window.__boltCapturedCreds = creds;
  }

  document.addEventListener('submit', () => capture(), true);
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target;
      if (!target) return;
      const button =
        target.closest('button, input[type="submit"]') ||
        (target.tagName === 'BUTTON' || target.tagName === 'INPUT' ? target : null);
      if (!button) return;
      const label = (button.textContent || button.value || '').trim().toLowerCase();
      if (/fazer login|login|entrar|sign in/.test(label)) {
        setTimeout(capture, 0);
      }
    },
    true
  );

  return { ok: true };
})()
`

export const START_LOGIN_FIELD_WATCHER_SCRIPT = `
(function() {
  if (window.__boltLoginFieldWatcher) return { ok: true, already: true };

  function extractCreds() {
    const passwordInput = document.querySelector('input[type="password"]');
    const usernameInput =
      document.querySelector('input[name="username"]') ||
      document.querySelector('input#username') ||
      document.querySelector('input[type="email"]') ||
      [...document.querySelectorAll('input[type="text"]')].find((el) => {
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

    if (!passwordInput || !usernameInput) return null;
    const username = (usernameInput.value || '').trim();
    const password = (passwordInput.value || '').trim();
    if (!username || !password) return null;
    return { username, password };
  }

  window.__boltLoginFieldWatcher = window.setInterval(() => {
    const creds = extractCreds();
    if (creds) window.__boltCapturedCreds = creds;
  }, 800);

  return { ok: true };
})()
`

export function dccConsentScript(brand: string): string {
  return `
(async function() {
  try {
    const response = await fetch('https://dcc.betfair.com/consent', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        brand: ${JSON.stringify(brand)},
        traceList: [{ clicked: 'acceptAll' }]
      })
    });
    return { ok: response.ok, status: response.status };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
})()
`
}

export const DCC_CONSENT_SCRIPT = dccConsentScript('betfair.bet.br')

export async function acceptCookiesOnPage(
  webContents: WebContents,
  brand = 'betfair.bet.br'
): Promise<{
  ok: boolean
  error?: string
  cookiesAccepted?: boolean
}> {
  const domResult = (await webContents.executeJavaScript(ACCEPT_COOKIES_SCRIPT, true)) as {
    ok?: boolean
    error?: string
    cookiesAccepted?: boolean
  }

  const dccResult = (await webContents.executeJavaScript(dccConsentScript(brand), true)) as {
    ok?: boolean
    status?: number
    error?: string
  }

  const cookiesAccepted = Boolean(domResult?.cookiesAccepted || dccResult?.ok)

  if (domResult?.ok || dccResult?.ok) {
    logger.info(
      `Banner de cookies tratado (dom=${domResult?.ok ?? false}, dcc=${dccResult?.ok ?? false})`,
      'BetfairPageAutomation'
    )
    return { ok: true, cookiesAccepted }
  }

  logger.warning(
    `Falha ao aceitar cookies: ${domResult?.error ?? dccResult?.error ?? 'timeout'}`,
    'BetfairPageAutomation'
  )
  return { ok: false, error: domResult?.error ?? dccResult?.error ?? 'COOKIE_BANNER_TIMEOUT' }
}
