import { PRESETS, presetById, sameSettings, type MasterSettings, type PresetId } from '../audio/presets'
import { formatDb, formatLevel } from '../format'
import { useStudio } from '../store/useStudio'
import { Fader } from './Fader'
import { Icon, type IconName } from './Icon'

const ICONS: Record<PresetId, IconName> = { vpop: 'mic', folkrap: 'speech', lofi: 'moon', edm: 'bolt' }

interface Control {
  key: keyof MasterSettings
  label: string
  note: string
  min: number
  max: number
  step: number
  ticks: { at: number; text: string }[]
  format: (value: number) => string
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const marks = (...values: number[]) => values.map((at) => ({ at, text: `${at > 0 ? '+' : ''}${at}`.replace('-', '−') }))
const PERCENT_MARKS = [0, 0.5, 1].map((at) => ({ at, text: percent(at) }))

const CONTROLS: Control[] = [
  { key: 'lowDb', label: 'Trầm', note: '90 Hz', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), format: formatDb },
  { key: 'mudDb', label: 'Cắt đục', note: '300 Hz', min: -6, max: 0, step: 0.1, ticks: marks(-6, -4, -2, 0), format: formatDb },
  { key: 'presenceDb', label: 'Rõ giọng', note: '3k', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), format: formatDb },
  { key: 'airDb', label: 'Độ thoáng', note: '12k', min: -6, max: 6, step: 0.1, ticks: marks(-6, -3, 0, 3, 6), format: formatDb },
  { key: 'deEss', label: 'Giảm chói AI', note: '6,5–10k', min: 0, max: 1, step: 0.01, ticks: PERCENT_MARKS, format: percent },
  { key: 'widthDb', label: 'Độ rộng', note: '>5k', min: 0, max: 6, step: 0.1, ticks: marks(0, 2, 4, 6), format: formatDb },
  { key: 'warmth', label: 'Độ ấm', note: 'analog', min: 0, max: 1, step: 0.01, ticks: PERCENT_MARKS, format: percent },
  { key: 'targetLufs', label: 'Độ lớn đích', note: 'LUFS', min: -18, max: -8, step: 0.5, ticks: marks(-18, -14, -11, -8), format: formatLevel },
]

export function Presets() {
  const { presetId, settings, choosePreset } = useStudio()
  return (
    <section
      aria-label="Preset thể loại"
      className="-mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 py-1 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 md:py-0"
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
            className={`glass flex w-56 shrink-0 snap-start items-start gap-2.5 p-3 text-left disabled:opacity-60 md:w-auto md:min-w-0 ${selected ? 'border-wet! bg-wet/10! shadow-[0_0_22px_rgb(6_182_212/0.28)]' : 'enabled:hover:border-zinc-600'}`}
          >
            <span className={selected ? 'text-wet' : 'text-zinc-400'}>
              <Icon name={ICONS[preset.id]} />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] leading-5 font-semibold 2xl:text-sm">{preset.name}</span>
              <span className="block text-xs leading-5 text-zinc-400">{edited ? 'Đã chỉnh, bấm để đặt lại' : preset.hint}</span>
              <span className="num block text-xs leading-5 text-zinc-300">{preset.settings.targetLufs.toString().replace('-', '−')} LUFS</span>
            </span>
          </button>
        )
      })}
    </section>
  )
}

export function Sliders() {
  const { settings, presetId, changeSetting, resetSetting } = useStudio()
  const defaults = presetById(presetId).settings
  return (
    <section aria-labelledby="eq-title" className="glass px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 id="eq-title" className="text-sm font-semibold">EQ &amp; Xử lý AI</h2>
        <p className="text-xs text-zinc-400 max-sm:hidden">Bấm đúp vào thanh trượt để về mặc định</p>
      </div>
      <div className="grid gap-x-5 gap-y-3 2xl:gap-x-7 sm:grid-cols-2 md:grid-cols-4">
        {CONTROLS.map(({ key, label, note, format, ...range }) => (
          <div key={key} className="min-w-0">
            <div className="flex h-6 items-center gap-1.5 whitespace-nowrap">
              <span className="text-[13px] 2xl:text-sm">{label}</span>
              <span className="num truncate text-[10px] 2xl:text-[11px] text-zinc-400">{note}</span>
              {settings[key] !== defaults[key] && (
                <button
                  type="button" onClick={() => resetSetting(key)} aria-label={`Đặt lại ${label}`}
                  className="ml-auto grid size-6 shrink-0 place-items-center rounded text-zinc-400 hover:text-white"
                >
                  <Icon name="reset" className="size-3.5" />
                </button>
              )}
              <span className={`num text-[13px] font-semibold text-cyan-300 ${settings[key] === defaults[key] ? 'ml-auto' : ''}`}>{format(settings[key])}</span>
            </div>
            <Fader
              {...range} label={label} value={settings[key]} valueText={format(settings[key])}
              defaultValue={defaults[key]} onReset={() => resetSetting(key)} onChange={(value) => changeSetting(key, value)}
            />
          </div>
        ))}
      </div>
    </section>
  )
}
