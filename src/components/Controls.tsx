import { HUMANIZE_ON } from '../audio/humanize'
import { LIMITS, type MasterSettings } from '../audio/presets'
import { useI18n } from '../i18n/useLanguage'
import { settingsOf } from '../presets/usePresets'
import { useStudio } from '../store/useStudio'
import { Fader } from './Fader'
import { Icon } from './Icon'

interface Control {
  key: Exclude<keyof MasterSettings, 'humanizeVocal'>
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

/** The vocal stage: a switch that starts at a moderate strength, and a slider. */
function HumanizeVocal() {
  const { t } = useI18n()
  const value = useStudio((s) => s.settings.humanizeVocal)
  const presetId = useStudio((s) => s.presetId)
  const { changeSetting, resetSetting } = useStudio.getState()
  const on = value > 0
  const set = (next: number) => changeSetting('humanizeVocal', next)
  return (
    <div
      title={t.humanizeHint}
      className={`flex min-w-0 flex-wrap items-center gap-x-3 rounded-lg border px-2.5 py-0.5 max-md:w-full max-md:py-2 md:flex-nowrap ${on ? 'border-wet/50 bg-wet/10' : 'border-zinc-800 bg-black/30'}`}
    >
      <label className="relative flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap 2xl:text-sm">
        <input
          type="checkbox" role="switch" checked={on} aria-describedby="humanize-hint"
          onChange={(e) => set(e.target.checked ? HUMANIZE_ON : 0)} className="peer sr-only"
        />
        <span className="flex h-5 w-9 items-center rounded-full bg-zinc-700 p-0.5 peer-checked:bg-wet peer-checked:*:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-wet in-disabled:opacity-50">
          <span className="size-4 rounded-full bg-white transition-transform" />
        </span>
        {t.humanizeVocal}
      </label>
      <span className={`num w-10 text-right text-[13px] font-semibold max-md:ml-auto md:order-last ${on ? 'text-cyan-300' : 'text-zinc-400'}`}>{value}%</span>
      <div className="max-md:w-full md:w-36 xl:w-44">
        <Fader
          {...LIMITS.humanizeVocal} label={`${t.humanizeVocal} %`} value={value} valueText={`${value}%`}
          defaultValue={settingsOf(presetId).humanizeVocal} onReset={() => resetSetting('humanizeVocal')} onChange={set}
        />
      </div>
      <p id="humanize-hint" className="text-xs text-zinc-400 max-md:w-full md:sr-only">{t.humanizeHint}</p>
    </div>
  )
}

export function Sliders() {
  const { t, language, formatDb, formatLevel } = useI18n()
  const formats = { dB: formatDb, '%': percent, LUFS: formatLevel }
  const { settings, presetId, changeSetting, resetSetting } = useStudio()
  const defaults = settingsOf(presetId)
  return (
    <section aria-labelledby="eq-title" className="glass px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="eq-title" title={t.controlsHint} className="text-sm font-semibold">{t.controls}</h2>
        <HumanizeVocal />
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
