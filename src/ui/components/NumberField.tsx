import { useEffect, useRef, useState } from 'react'

interface NumberFieldProps {
  value: number | undefined
  onChange: (value: number | undefined) => void
  allowEmpty?: boolean
  min?: number
  max?: number
  step?: string | number
  placeholder?: string
  className?: string
  /** Só inteiros: bloqueia vírgula/ponto e arredonda no commit. */
  integer?: boolean
}

function formatValue(value: number | undefined): string {
  if (value === undefined || Number.isNaN(value)) return ''
  return String(value)
}

function parseDraft(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.')
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
    return undefined
  }
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : undefined
}

function clampNumber(
  parsed: number,
  min: number | undefined,
  max: number | undefined,
  integer: boolean
): number {
  let next = integer ? Math.round(parsed) : parsed
  if (min !== undefined) next = Math.max(min, next)
  if (max !== undefined) next = Math.min(max, next)
  return integer ? Math.round(next) : next
}

/** Aceita digitação parcial (ex.: "1.", "") sem resetar o campo a cada tecla. */
export function NumberField({
  value,
  onChange,
  allowEmpty = false,
  min,
  max,
  step,
  placeholder,
  className,
  integer = false
}: NumberFieldProps) {
  const [draft, setDraft] = useState(() => formatValue(value))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(formatValue(value))
    }
  }, [value])

  const commit = (raw: string) => {
    const parsed = parseDraft(raw)
    if (parsed === undefined) {
      if (allowEmpty) {
        onChange(undefined)
        setDraft('')
        return
      }
      setDraft(formatValue(value))
      return
    }

    const next = clampNumber(parsed, min, max, integer)
    onChange(next)
    setDraft(String(next))
  }

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      className={className}
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        focusedRef.current = true
      }}
      onBlur={() => {
        focusedRef.current = false
        commit(draft)
      }}
      onChange={(e) => {
        const raw = e.target.value
        const allowed = integer ? /^-?\d*$/ : /^-?\d*[.,]?\d*$/
        if (raw !== '' && !allowed.test(raw)) return
        setDraft(raw)

        if (raw === '') {
          if (allowEmpty) onChange(undefined)
          return
        }

        if (raw.endsWith('.') || raw.endsWith(',') || raw === '-' || raw.endsWith('-')) {
          return
        }

        const parsed = parseDraft(raw)
        if (parsed === undefined) return
        onChange(clampNumber(parsed, min, max, integer))
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
        }
      }}
      data-step={step}
    />
  )
}
