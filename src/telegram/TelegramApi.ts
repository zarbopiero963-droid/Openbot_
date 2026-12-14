const TELEGRAM_API_BASE = 'https://api.telegram.org'
const DEFAULT_TIMEOUT_MS = 8000

export interface TelegramSendResult {
  ok: boolean
  error?: string
}

export async function sendTelegramMessage(
  token: string,
  chatId: string,
  text: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<TelegramSendResult> {
  const trimmedToken = token.trim()
  const trimmedChat = chatId.trim()
  if (!trimmedToken) return { ok: false, error: 'Token do bot Telegram ausente.' }
  if (!trimmedChat) return { ok: false, error: 'Chat id do Telegram ausente.' }
  if (!text.trim()) return { ok: false, error: 'Mensagem vazia.' }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${TELEGRAM_API_BASE}/bot${trimmedToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: trimmedChat,
        text,
        disable_web_page_preview: true
      }),
      signal: controller.signal
    })
    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; description?: string }
      | null
    if (!res.ok || !body?.ok) {
      return {
        ok: false,
        error: body?.description ?? `Telegram HTTP ${res.status}`
      }
    }
    return { ok: true }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Tempo esgotado ao falar com o Telegram.'
          : err.message
        : String(err)
    return { ok: false, error: message }
  } finally {
    clearTimeout(timer)
  }
}
