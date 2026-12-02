import { useEffect, useId, useState } from 'react'

interface NumberFieldProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  title?: string
}

/** A number input that lets you type freely and only commits valid numbers, clamped on blur. */
export function NumberField({ label, value, onChange, min, max, step = 0.1, unit, title }: NumberFieldProps) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => {
    if (Number(text) !== value) setText(String(Math.round(value * 1000) / 1000))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const clampValue = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  return (
    <label className="field" htmlFor={id} title={title}>
      <span>{label}</span>
      <span className="input-unit">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={text}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            setText(e.target.value)
            const n = Number(e.target.value)
            if (e.target.value !== '' && Number.isFinite(n)) onChange(clampValue(n))
          }}
          onBlur={() => {
            const n = Number(text)
            const v = text === '' || !Number.isFinite(n) ? value : clampValue(n)
            setText(String(v))
            if (v !== value) onChange(v)
          }}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
    </label>
  )
}

export function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

export function SelectField<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </label>
  )
}
