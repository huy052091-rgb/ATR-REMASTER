import { PRESETS, presetById, sameSettings, type MasterSettings, type PresetId } from '../audio/presets'
import { useI18n } from '../i18n/useLanguage'
import { useStudio } from '../store/useStudio'
import { Fader } from './Fader'
import { Icon, type IconName } from './Icon'

const ICONS: Record<PresetId, IconName> = { vpop: 'mic', folkrap: 'speech', lofi: 'moon', edm: 'bolt' }

interface Control {
  key: keyof MasterSettings
  /** Working range, or null for a translated word. */
  note: string | null
  min: number
  max: number
  step: number
  ticks: { at: number; text: string }[]
  unit: 'dB' | '%' | 'LUFS'
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const marks = (...values: number[]) => values.map((at) => ({ at, text: `${at > 0 ? '+' : ''}${at}`.replace('-', '−') }))
const PERCENT_MARKS = [0, 0.5, 1].map((at) => ({ at, text: percent(at) }))

const CONTROLS: Control[] = [
  { key: 'lowDb', note: '90 Hz', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'mudDb', note: '300 Hz', min: -6, max: 0, step: 0.1, ticks: marks(-6, -4, -2, 0), unit: 'dB' },
  { key: 'presenceDb', note: '3k', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'airDb', note: '12k', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), unit: 'dB' },
  { key: 'deEss', note: '6.5–10k', min: 0, max: 1, step: 0.01, ticks: PERCENT_MARKS, unit: '%' },
  { key: 'widthDb', note: '>5k', min: 0, max: 6, step: 0.1, ticks: marks(0, 2, 4, 6), unit: 'dB' },
  { key: 'warmth', note: null, min: 0, max: 1, step: 0.01, ticks: PERCENT_MARKS, unit: '%' },
  { key: 'targetLufs', note: 'LUFS', min: -18, max: -8, step: 0.5, ticks: marks(-18, -14, -11, -8), unit: 'LUFS' },
]

export function Presets() {
  const { t } = useI18n()
  const { presetId, settings, choosePreset } = useStudio()
  return (
    <section
      aria-label={t.presets}
      className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3"
    >
      {PRESETS.map((preset) => {
        const selected = preset.id === presetId
        const edited = selected && !sameSettings(settings, preset.settings)
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selected}
            onClick={() => choosePreset(preset.id)}
            className={`glass flex min-w-0 items-start gap-2 p-3 text-left disabled:opacity-60 md:gap-2.5 ${selected ? 'border-wet! bg-wet/10! shadow-[0_0_22px_rgb(6_182_212/0.28)]' : 'enabled:hover:border-zinc-600'}`}
          >
            <span className={selected ? 'text-wet' : 'text-zinc-400'}>
              <Icon name={ICONS[preset.id]} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] leading-5 font-semibold 2xl:text-sm">{preset.name}</span>
              <span className="block text-xs leading-5 text-zinc-400">{edited ? t.presetEdited : t.presetHints[preset.id]}</span>
              <span className="num block text-xs leading-5 text-zinc-300">{preset.settings.targetLufs.toString().replace('-', '−')} LUFS</span>
            </span>
          </button>
        )
      })}
    </section>
  )
}

export function Sliders() {
  const { t, language, formatDb, formatLevel } = useI18n()
  const formats = { dB: formatDb, '%': percent, LUFS: formatLevel }
  const { settings, presetId, changeSetting, resetSetting } = useStudio()
  const defaults = presetById(presetId).settings
  return (
    <section aria-labelledby="eq-title" className="glass px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 id="eq-title" className="text-sm font-semibold">{t.controls}</h2>
        <p className="text-xs text-zinc-400 max-sm:hidden">{t.controlsHint}</p>
      </div>
      <div className="grid gap-x-5 gap-y-3 2xl:gap-x-7 sm:grid-cols-2 md:grid-cols-4">
        {CONTROLS.map(({ key, note, unit, ...range }) => {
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
              {...range} label={label} value={settings[key]} valueText={value}
              defaultValue={defaults[key]} onReset={() => resetSetting(key)} onChange={(next) => changeSetting(key, next)}
            />
          </div>
          )
        })}
      </div>
    </section>
  )
}
