/** An amount typed in pt-BR: "1.000" is a thousand, "1,5" and "1.5" are one and a half. NaN when it is not a number. */
export function parseTypedAmount(typed: string): number {
  const text = typed.trim()
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) return Number(text.replace(/\./g, '').replace(',', '.'))
  return /^[+-]?\d+([.,]\d+)?$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN
}
