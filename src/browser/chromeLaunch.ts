import puppeteer, { type Browser, type Page } from 'puppeteer-core'

/**
 * RC-B05 / issue #78 (owner decision of 20/12/2026): the external Chrome of every house starts here.
 * The browser keeps its defaults on automation: no option hides that OpenBot controls it.
 */
export function launchHouseChrome(executablePath: string, userDataDir: string, extraArgs: string[] = []): Promise<Browser> {
  return puppeteer.launch({
    executablePath,
    headless: false,
    userDataDir,
    defaultViewport: { width: 1366, height: 768 },
    args: [
      '--disable-notifications',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1366,768',
      '--disable-session-crashed-bubble',
      '--hide-crash-restore-bubble',
      '--log-level=3',
      ...extraArgs,
      ...(process.platform === 'linux' ? ['--disable-dev-shm-usage'] : [])
    ]
  })
}

const DENIED_STATUSES = new Set([403, 429, 451])
const documentStatus = new WeakMap<Page, number>()

/** Remembers the HTTP status of the last page loaded in the main frame. */
export function watchProviderAccess(page: Page): void {
  page.on('response', (response) => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
      documentStatus.set(page, response.status())
    }
  })
}

/**
 * The house refused the page (403, 429, 451): OpenBot stops the flow and tells the user, without retrying
 * and without going around the refusal. Read after the page had time to complete its own checks.
 */
export class ProviderAccessDeniedError extends Error {}

export function assertProviderAccess(page: Page, house: string): void {
  const status = documentStatus.get(page)
  if (status === undefined || !DENIED_STATUSES.has(status)) return
  throw new ProviderAccessDeniedError(
    `${house} recusou o acesso (HTTP ${status}). O OpenBot não contorna o bloqueio nem tenta de novo sozinho: verifique a página no Chrome e clique em Fazer login quando o acesso voltar.`
  )
}
