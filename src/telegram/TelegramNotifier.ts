import type { AppSettings, BetRecord, Bookmaker } from '@bolt-types/index'
import { logger } from '@logging/index'
import { telegramCredentialStore } from './TelegramCredentialStore'
import { sendTelegramMessage } from './TelegramApi'
import {
  DEFAULT_TELEGRAM_MESSAGE_TEMPLATE,
  buildTelegramTemplateVars,
  renderTelegramTemplate
} from './telegramTemplate'

export class TelegramNotifier {
  notifyBetPlaced(
    bet: BetRecord,
    bookmaker: Bookmaker | null | undefined,
    settings: Pick<AppSettings, 'telegramAlertsEnabled' | 'telegramChatId' | 'telegramMessageTemplate'>
  ): void {
    void this.sendBetAlert(bet, bookmaker, settings).catch((err) => {
      const message = err instanceof Error ? err.message : String(err)
      logger.warning(`Falha ao enviar alerta Telegram: ${message}`, 'TelegramNotifier')
    })
  }

  async sendTestMessage(
    settings: Pick<AppSettings, 'telegramChatId' | 'telegramMessageTemplate'>
  ): Promise<{ ok: boolean; error?: string }> {
    const token = telegramCredentialStore.retrieve()
    if (!token) return { ok: false, error: 'Salve o token do bot Telegram antes de testar.' }
    const chatId = settings.telegramChatId?.trim()
    if (!chatId) return { ok: false, error: 'Informe o chat id do Telegram.' }

    const sample = renderTelegramTemplate(
      settings.telegramMessageTemplate?.trim() || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE,
      {
        modo: 'TESTE',
        casa: 'OpenBot',
        evento: 'Mensagem de teste',
        mercado: '—',
        selecao: '—',
        lado: 'a favor',
        odd: '1.00',
        stake: '0',
        moeda: '—',
        estrategia: 'Configurações',
        status: 'TEST',
        horario: new Date().toLocaleString('pt-BR', { hour12: false }),
        betId: 'teste'
      }
    )

    const result = await sendTelegramMessage(token, chatId, sample)
    if (!result.ok) {
      logger.warning(`Teste Telegram falhou: ${result.error}`, 'TelegramNotifier')
    }
    return result
  }

  private async sendBetAlert(
    bet: BetRecord,
    bookmaker: Bookmaker | null | undefined,
    settings: Pick<AppSettings, 'telegramAlertsEnabled' | 'telegramChatId' | 'telegramMessageTemplate'>
  ): Promise<void> {
    if (!settings.telegramAlertsEnabled) return
    const token = telegramCredentialStore.retrieve()
    const chatId = settings.telegramChatId?.trim()
    if (!token || !chatId) {
      logger.warning(
        'Alerta Telegram ativo, mas faltam token ou chat id — mensagem não enviada',
        'TelegramNotifier'
      )
      return
    }

    const template = settings.telegramMessageTemplate?.trim() || DEFAULT_TELEGRAM_MESSAGE_TEMPLATE
    const text = renderTelegramTemplate(template, buildTelegramTemplateVars(bet, bookmaker))
    const result = await sendTelegramMessage(token, chatId, text)
    if (!result.ok) {
      logger.warning(`Alerta Telegram não enviado: ${result.error}`, 'TelegramNotifier')
      return
    }
    logger.info(`Alerta Telegram enviado (${bet.mode} · ${bet.eventName})`, 'TelegramNotifier')
  }
}

export const telegramNotifier = new TelegramNotifier()
