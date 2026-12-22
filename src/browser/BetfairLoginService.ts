import { betfairApiExecutor } from '@betfair/BetfairApiExecutor'
import { logger } from '@logging/index'
import { resolveBetfairExchangeUrl } from '@betfair/betfairSite'
import { browserManager } from './BrowserManager'
import { externalChromeSession } from './externalChrome'
import { ProviderAccessDeniedError } from './chromeLaunch'

export interface BetfairLoginResult {
  success: boolean
  error?: string
  requiresTwoFactor?: boolean
  url?: string
  /** RC-B05: the house refused the page; no automatic login until the user acts. */
  accessDenied?: boolean
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class BetfairLoginService {
  private loginPromise: Promise<BetfairLoginResult> | null = null

  private mapSubmitError(error?: string): string {
    if (error === 'CREDENTIALS_NOT_AUTOFILLED') {
      return 'No Chrome: preencha e-mail e senha na janela do Google Chrome e salve a senha. Depois clique em Fazer login.'
    }
    if (error === 'FORM_NOT_FOUND') return 'Formulário de login não encontrado no Chrome'
    if (error === 'SUBMIT_NOT_FOUND' || error === 'SUBMIT_DISABLED') {
      return 'Preencha e-mail e senha no Chrome (campos devem habilitar o botão Fazer login) e tente novamente'
    }
    if (error === 'SSO_FORM_TIMEOUT') return 'Formulário de login não apareceu no Chrome'
    return error ?? 'Falha no login'
  }

  async loginWithBrowser(siteUrl?: string): Promise<BetfairLoginResult> {
    if (this.loginPromise) {
      logger.info('Login Betfair já em progresso — aguardando', 'BetfairLoginService')
      return this.loginPromise
    }

    this.loginPromise = this.runLoginWithBrowser(siteUrl)
    try {
      return await this.loginPromise
    } finally {
      this.loginPromise = null
    }
  }

  private async runLoginWithBrowser(siteUrl?: string): Promise<BetfairLoginResult> {
    if (!externalChromeSession.isAvailable()) {
      return {
        success: false,
        error:
          'Google Chrome não encontrado. Instale Chrome — o login Betfair usa o Chrome real (não o navegador embutido).'
      }
    }

    const exchangeUrl = resolveBetfairExchangeUrl(siteUrl)

    try {
      logger.info('Login Betfair via Google Chrome (perfil local)', 'BetfairLoginService')
      await externalChromeSession.dismissExpiredSessionDialog()
      const prepared = await externalChromeSession.ensureLoginPageReady(siteUrl)
      if (prepared.alreadyLoggedIn) {
        await externalChromeSession.syncCookiesToElectronPartition()
        await browserManager.persistSessionData()
        await browserManager.updateSessionAfterLogin()
        logger.info('Login Betfair: sessão já estava ativa no Chrome', 'BetfairLoginService')
        return { success: true, url: exchangeUrl }
      }

      if (!(await externalChromeSession.waitLoginForm())) {
        externalChromeSession.assertAccess()
        return { success: false, error: 'Formulário de login não encontrado no Chrome' }
      }

      logger.info(
        prepared.keptCurrentPage
          ? 'Chrome: login aberto — submit estilo Selenium (TypeSlowly)'
          : 'Chrome: submit login estilo bot_betfair',
        'BetfairLoginService'
      )

      let submit = await externalChromeSession.submitLoginSeleniumStyle()
      if (!submit.ok) {
        await delay(500)
        submit = await externalChromeSession.submitLoginSeleniumStyle()
      }
      if (!submit.ok) {
        externalChromeSession.assertAccess()
        return { success: false, error: this.mapSubmitError(submit.error) }
      }

      const completed = await externalChromeSession.completePostLogin(siteUrl)
      if (!completed.ok) {
        const pageError = externalChromeSession.getLoginPageError()
        const geo = (completed.url || '').toLowerCase().includes('geolocation')
        return {
          success: false,
          error:
            completed.error ??
            pageError ??
            (geo
              ? 'Betfair pediu localização no Chrome — permita o acesso e clique em Fazer login'
              : 'Login não completou no Chrome — aceite cookies e localização no Chrome'),
          requiresTwoFactor: /2fa|two.?factor|código/i.test(completed.error ?? '')
        }
      }

      await externalChromeSession.syncCookiesToElectronPartition()
      await browserManager.persistSessionData()
      await delay(400)

      const walletOk = await betfairApiExecutor.canAccessWallet(null)
      if (!walletOk) {
        logger.info(
          'Wallet via partition ainda não confirmou — sessão válida no Chrome; cookies sincronizados',
          'BetfairLoginService'
        )
      }

      logger.info('Login Betfair bem-sucedido no Chrome', 'BetfairLoginService')
      await browserManager.persistSessionData()
      await browserManager.updateSessionAfterLogin()
      return { success: true, url: completed.url || exchangeUrl }
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : String(err),
        ...(err instanceof ProviderAccessDeniedError ? { accessDenied: true } : {})
      }
    }
  }

  async ensureLoggedIn(siteUrl?: string): Promise<BetfairLoginResult> {
    if (browserManager.getStatus().status === 'connected') {
      return { success: true, url: browserManager.getStatus().url }
    }
    return this.loginWithBrowser(siteUrl)
  }
}

export const betfairLoginService = new BetfairLoginService()
