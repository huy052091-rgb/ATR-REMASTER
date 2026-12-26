const THUMB = 12

interface FaderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  valueText: string
  onChange(value: number): void
  /** Double-click target, also drawn as a small mark on the track. */
  defaultValue?: number
  onReset?(): void
  /** Labels under the track. */
  ticks?: { at: number; text: string }[]
}

export function Fader({ label, value, min, max, step, valueText, onChange, defaultValue, onReset, ticks }: FaderProps) {
  const place = (v: number) => {
    const ratio = (v - min) / (max - min)
    return `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${ratio})`
  }
  // Fill from zero when the range crosses it, else from the end nearest zero.
  const origin = Math.min(max, Math.max(min, 0))
  const [from, to] = value < origin ? [value, origin] : [origin, value]
  return (
    <div className="[--fader-color:var(--color-wet)] in-disabled:opacity-50">
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-zinc-800" />
        <div
          className="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-wet shadow-[0_0_8px_rgb(6_182_212/0.6)]"
          style={{ left: place(from), right: `calc(100% - ${place(to)})` }}
        />
        {defaultValue !== undefined && (
          <div className="pointer-events-none absolute top-1/2 h-3 w-px -translate-y-1/2 bg-zinc-400" style={{ left: place(defaultValue) }} />
        )}
        <input
          type="range" min={min} max={max} step={step} value={value} className="fader relative"
          aria-label={label} aria-valuetext={valueText}
          onChange={(e) => onChange(e.target.valueAsNumber)} onDoubleClick={onReset}
        />
      </div>
      {ticks && (
        <div className="num relative h-3.5 text-[10px] leading-3.5 text-zinc-400" aria-hidden="true">
          {ticks.map(({ at, text }) => (
            <span key={at} className="absolute -translate-x-1/2 whitespace-nowrap first:translate-x-0 last:-translate-x-full"
              style={{ left: at === min ? 0 : at === max ? '100%' : place(at) }}
            >
              {text}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
