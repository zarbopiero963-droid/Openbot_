import puppeteer, { type Browser, type Page } from 'puppeteer-core'
import { isOfficialUrl } from './officialLinks'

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
/** HTTP status of the last page loaded in the main frame. */
const documentStatus = new WeakMap<Page, number>()
/** Refusal of something the page sent to the house (a write, such as the login), since `forgetRefusedWrites`. */
const refusedWrite = new WeakMap<Page, number>()

/** Follows what the house answers to the page. */
export function watchProviderAccess(page: Page, domains: readonly string[]): void {
  page.on('response', (response) => {
    const request = response.request()
    const status = response.status()
    if (request.isNavigationRequest() && response.frame() === page.mainFrame()) documentStatus.set(page, status)
    if (DENIED_STATUSES.has(status) && request.method() !== 'GET' && isOfficialUrl(request.url(), domains)) {
      refusedWrite.set(page, status)
    }
  })
}

/** RC-G03: the page whose traffic may be recorded. It is never opened for this. */
export function recordablePage(page: Page | null, house: string): Page {
  if (!page || page.isClosed()) throw new Error(`Abra a ${house} no Chrome antes de gravar`)
  assertProviderAccess(page, house)
  return page
}

/**
 * The house refused the page (403, 429, 451): OpenBot stops the flow and tells the user, without retrying
 * and without going around the refusal. Read after the page had time to complete its own checks.
 */
export class ProviderAccessDeniedError extends Error {}

function denied(house: string, status: number): ProviderAccessDeniedError {
  return new ProviderAccessDeniedError(
    `${house} recusou o acesso (HTTP ${status}). O OpenBot não contorna o bloqueio nem tenta de novo sozinho: verifique a página no Chrome e clique em Fazer login quando o acesso voltar.`
  )
}

/** True while the page shown is a refusal of the house: nothing is kept, read or sent from there. */
export function isAccessDenied(page: Page): boolean {
  return DENIED_STATUSES.has(documentStatus.get(page) ?? 0)
}

export function assertProviderAccess(page: Page, house: string): void {
  if (isAccessDenied(page)) throw denied(house, documentStatus.get(page)!)
}

/** Called just before the credentials are sent. */
export function forgetRefusedWrites(page: Page): void {
  refusedWrite.delete(page)
}

/** For a login that was not confirmed: did the house refuse the credentials that were sent? */
export function assertLoginNotRefused(page: Page, house: string): void {
  const status = refusedWrite.get(page)
  if (status !== undefined) throw denied(house, status)
}

/** The only way to open a page of a house: a refusal is always recognised, also when it has no content. */
export async function openHousePage(page: Page, url: string, house: string, settleMs: number): Promise<void> {
  documentStatus.delete(page)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
  } catch (err) {
    assertProviderAccess(page, house)
    throw err
  }
  await new Promise((resolve) => setTimeout(resolve, settleMs))
  assertProviderAccess(page, house)
}
