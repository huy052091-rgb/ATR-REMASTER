import { LIMITS, type MasterSettings } from '../audio/presets'
import { useI18n } from '../i18n/useLanguage'
import { settingsOf } from '../presets/usePresets'
import { useStudio } from '../store/useStudio'
import { Fader } from './Fader'
import { Icon } from './Icon'

interface Control {
  key: keyof MasterSettings
  /** Working range, or null for a translated word. */
  note: string | null
  ticks: { at: number; text: string }[]
  unit: 'dB' | '%' | 'LUFS'
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const marks = (...values: number[]) => values.map((at) => ({ at, text: `${at > 0 ? '+' : ''}${at}`.replace('-', '−') }))
const PERCENT_MARKS = [0, 0.5, 1].map((at) => ({ at, text: percent(at) }))

const CONTROLS: Control[] = [
  { key: 'lowDb', note: '90 Hz', ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'mudDb', note: '300 Hz', ticks: marks(-6, -4, -2, 0), unit: 'dB' },
  { key: 'presenceDb', note: '3k', ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'airDb', note: '12k', ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'deEss', note: '6.5–10k', ticks: PERCENT_MARKS, unit: '%' },
  { key: 'widthDb', note: '>5k', ticks: marks(0, 2, 4, 6), unit: 'dB' },
  { key: 'warmth', note: null, ticks: PERCENT_MARKS, unit: '%' },
  { key: 'targetLufs', note: 'LUFS', ticks: marks(-18, -14, -11, -8), unit: 'LUFS' },
]

export function Sliders() {
  const { t, language, formatDb, formatLevel } = useI18n()
  const formats = { dB: formatDb, '%': percent, LUFS: formatLevel }
  const { settings, presetId, changeSetting, resetSetting } = useStudio()
  const defaults = settingsOf(presetId)
  return (
    <section aria-labelledby="eq-title" className="glass px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 id="eq-title" className="text-sm font-semibold">{t.controls}</h2>
        <p className="text-xs text-zinc-400 max-sm:hidden">{t.controlsHint}</p>
      </div>
      <div className="grid gap-x-5 gap-y-3 2xl:gap-x-7 sm:grid-cols-2 md:grid-cols-4">
        {CONTROLS.map(({ key, note, unit, ticks }) => {
          const label = t[key]
          const value = formats[unit](settings[key])
          return (
          <div key={key} className="min-w-0">
            <div className="flex h-6 items-center gap-1.5 whitespace-nowrap">
              <span className="text-[13px] 2xl:text-sm">{label}</span>
              <span className="num truncate text-[10px] 2xl:text-[11px] text-zinc-400">{note === null ? t.warmthNote : language === 'vi' ? note.replace('.', ',') : note}</span>
              {settings[key] !== defaults[key] && (
                <button
                  type="button" onClick={() => resetSetting(key)} aria-label={t.reset(label)}
                  className="ml-auto grid size-6 shrink-0 place-items-center rounded text-zinc-400 hover:text-white"
                >
                  <Icon name="reset" className="size-3.5" />
                </button>
              )}
              <span className={`num text-[13px] font-semibold text-cyan-300 ${settings[key] === defaults[key] ? 'ml-auto' : ''}`}>{value}</span>
            </div>
            <Fader
              {...LIMITS[key]} ticks={ticks} label={label} value={settings[key]} valueText={value}
              defaultValue={defaults[key]} onReset={() => resetSetting(key)} onChange={(next) => changeSetting(key, next)}
            />
          </div>
          )
        })}
      </div>
    </section>
  )
}
