import { useEffect, useRef } from 'react'
import { PRESETS, type MasterSettings } from '../audio/presets'
import { formatDb, formatLevel } from '../format'
import { getPlayer, useStudio } from '../store/useStudio'

interface Control {
  key: keyof MasterSettings
  label: string
  note: string
  min: number
  max: number
  step: number
  format: (value: number) => string
}

const percent = (value: number) => `${Math.round(value * 100)}%`

const CONTROLS: Control[] = [
  { key: 'mudDb', label: 'Cắt đục', note: '300 Hz', min: -6, max: 0, step: 0.1, format: formatDb },
  { key: 'lowDb', label: 'Trầm', note: 'dưới 90 Hz', min: -6, max: 6, step: 0.1, format: formatDb },
  { key: 'presenceDb', label: 'Độ rõ giọng', note: '3 kHz', min: -6, max: 6, step: 0.1, format: formatDb },
  { key: 'airDb', label: 'Độ thoáng', note: 'trên 12 kHz', min: -6, max: 6, step: 0.1, format: formatDb },
  { key: 'deEss', label: 'Giảm chói AI', note: '6,5–10 kHz', min: 0, max: 1, step: 0.01, format: percent },
  { key: 'widthDb', label: 'Độ rộng stereo', note: 'trên 5 kHz', min: 0, max: 6, step: 0.1, format: formatDb },
  { key: 'warmth', label: 'Độ ấm analog', note: 'bão hòa nhẹ', min: 0, max: 1, step: 0.01, format: percent },
  { key: 'targetLufs', label: 'Độ lớn đích', note: 'integrated', min: -18, max: -8, step: 0.5, format: (v) => `${formatLevel(v)} LUFS` },
]

export function Presets() {
  const { presetId, settings, choosePreset } = useStudio()
  return (
    <section aria-label="Preset">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {PRESETS.map((preset) => {
          const selected = preset.id === presetId
          const edited = selected && settings !== preset.settings
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={selected}
              onClick={() => choosePreset(preset.id)}
              className={`rounded-lg border-2 p-3 text-left sm:p-4 ${selected ? 'border-wet bg-white' : 'border-transparent bg-panel hover:border-line'} disabled:opacity-50`}
            >
              <span className="block font-semibold">{preset.name}</span>
              <span className="block text-sm text-soft">{edited ? 'Đã chỉnh, bấm để đặt lại' : preset.hint}</span>
              <span className="mt-2 block text-sm font-semibold tabular-nums">{preset.settings.targetLufs.toString().replace('-', '−')} LUFS</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Sliders() {
  const { settings, changeSetting } = useStudio()
  return (
    <section aria-label="Tinh chỉnh" className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
      {CONTROLS.map(({ key, label, note, min, max, step, format }) => (
        <label key={key} className="block">
          <span className="flex items-baseline justify-between gap-2">
            <span>
              <span className="font-semibold">{label}</span> <span className="text-sm text-soft">{note}</span>
            </span>
            <span className="text-sm font-semibold tabular-nums">{format(settings[key])}</span>
          </span>
          <input
            type="range" min={min} max={max} step={step} value={settings[key]} className="fader"
            aria-label={label} aria-valuetext={format(settings[key])}
            onChange={(e) => changeSetting(key, e.target.valueAsNumber)}
          />
        </label>
      ))}
    </section>
  )
}

/** Live gain reduction, written straight to the DOM to avoid 25 renders a second. */
export function ReductionMeters() {
  const refs = { deEss: useRef<HTMLDivElement>(null), limiter: useRef<HTMLDivElement>(null) }
  const duration = useStudio((s) => s.duration)
  useEffect(() => {
    getPlayer()?.onReduction((kind, db) => {
      if (refs[kind].current) refs[kind].current.style.transform = `scaleX(${Math.min(1, db / 12)})`
    })
    // A new song means a new player; the refs themselves never change.
  }, [duration])
  return (
    <div className="space-y-3 text-sm">
      {([['deEss', 'Đang giảm chói'], ['limiter', 'Limiter đang nén']] as const).map(([kind, label]) => (
        <div key={kind}>
          <div className="mb-1 flex justify-between"><span>{label}</span><span className="text-soft">0–12 dB</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-line">
            <div ref={refs[kind]} className="h-full origin-left bg-wet transition-transform duration-100" style={{ transform: 'scaleX(0)' }} />
          </div>
        </div>
      ))}
    </div>
  )
}
