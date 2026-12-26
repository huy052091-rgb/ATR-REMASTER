import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { PRESETS, sameSettings, type PresetId } from '../audio/presets'
import { downloadBlob } from '../download'
import { errorCode } from '../errors'
import type { ErrorCode } from '../i18n/translations'
import { useI18n } from '../i18n/useLanguage'
import { MAX_NAME_LENGTH, presetHint, presetName, readPresetFile, serializePresets, slug } from '../presets/presetFile'
import { customKey, usePresets } from '../presets/usePresets'
import { usePromo } from '../store/usePromo'
import { useStudio } from '../store/useStudio'
import { Icon, type IconName } from './Icon'
import { Segmented } from './Segmented'

const ICONS: Record<PresetId, IconName> = { vpop: 'mic', folkrap: 'speech', lofi: 'moon', edm: 'bolt' }
const SELECTED = 'border-wet! bg-wet/10! shadow-[0_0_22px_rgb(6_182_212/0.28)]'
const TOOL = 'flex h-9 items-center justify-center gap-1.5 rounded-lg border border-zinc-700 px-2.5 text-[13px] font-semibold whitespace-nowrap enabled:hover:border-zinc-400 disabled:opacity-60 max-sm:flex-1 max-[360px]:text-xs'

type Tab = 'builtIn' | 'imported'
type Notice = { imported: number } | { error: ErrorCode }

/** What a card shows about its place in the stack, or null when it is not part of it. */
function usePlace(): (key: string) => string | null {
  const { t } = useI18n()
  const presetIds = useStudio((s) => s.presetIds)
  const autoFixed = useStudio((s) => s.autoFixed)
  return (key) => {
    if (autoFixed) return null
    if (presetIds.length === 0) return key === PRESETS[0].id ? t.stackDefault : null
    const index = presetIds.indexOf(key)
    return index < 0 ? null : index === 0 ? t.stackBase : t.stackLayer(index + 1)
  }
}

const Badge = ({ children }: { children: ReactNode }) => (
  <span className="shrink-0 rounded bg-wet px-1.5 text-[11px] leading-4 font-semibold whitespace-nowrap text-night">{children}</span>
)

function BuiltIn() {
  const { t } = useI18n()
  const togglePreset = useStudio((s) => s.togglePreset)
  const placeOf = usePlace()
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3">
      {PRESETS.map((preset) => {
        const place = placeOf(preset.id)
        const selected = place !== null
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selected}
            onClick={() => togglePreset(preset.id)}
            className={`glass flex min-w-0 items-start gap-2 p-3 text-left disabled:opacity-60 md:gap-2.5 ${selected ? SELECTED : 'enabled:hover:border-zinc-600'}`}
          >
            <span className={selected ? 'text-wet' : 'text-zinc-400'}>
              <Icon name={ICONS[preset.id]} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] leading-5 font-semibold 2xl:text-sm">{preset.name}</span>
              <span className="block text-xs leading-5 text-zinc-400">{t.presetHints[preset.id]}</span>
              <span className="flex flex-wrap items-center justify-between gap-x-2 text-xs leading-5 text-zinc-300">
                <span className="num whitespace-nowrap">{preset.settings.targetLufs.toString().replace('-', '−')} LUFS</span>
                {place && <Badge>{place}</Badge>}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Compact cards: twelve take the height of the four built-in ones on a desktop, and more than that scroll. */
function Imported() {
  const { language } = useI18n()
  const togglePreset = useStudio((s) => s.togglePreset)
  const placeOf = usePlace()
  const custom = usePresets((s) => s.custom)
  return (
    <div className="grid grid-cols-2 gap-2 md:max-h-[7.875rem] md:grid-cols-4 md:gap-1.5 md:overflow-y-auto">
      {custom.map((preset) => {
        const place = placeOf(customKey(preset.id))
        const selected = place !== null
        const name = presetName(preset, language)
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={selected}
            title={[name, presetHint(preset, language)].filter(Boolean).join('\n')}
            onClick={() => togglePreset(customKey(preset.id))}
            className={`glass flex min-h-11 min-w-0 items-center justify-between gap-2 px-2.5 text-left disabled:opacity-60 md:min-h-9.5 ${selected ? SELECTED : 'enabled:hover:border-zinc-600'}`}
          >
            <span className="text-xs leading-4 font-semibold max-md:py-1.5 md:line-clamp-2 2xl:text-[13px]">{name}</span>
            {place ? <Badge>{place}</Badge> : <span className="num text-[11px] text-zinc-400">{preset.settings.targetLufs.toString().replace('-', '−')}</span>}
          </button>
        )
      })}
    </div>
  )
}

function ExportDialog({ suggested, onClose }: { suggested: string; onClose(): void }) {
  const { t } = useI18n()
  const settings = useStudio((s) => s.settings)
  const [name, setName] = useState(suggested)
  const save = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    const json = serializePresets([{ id: slug(trimmed), name: trimmed, settings }])
    downloadBlob(new Blob([json], { type: 'application/json' }), `${slug(trimmed)}.json`)
    onClose()
  }
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal()
      }}
      onClose={onClose}
      aria-labelledby="export-preset-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 backdrop:bg-black/70"
    >
      <form onSubmit={save}>
        <h2 id="export-preset-title" className="font-semibold">{t.exportPreset}</h2>
        <p className="mt-1 text-sm text-zinc-400">{t.exportPresetHint}</p>
        <label className="mt-4 block text-sm">
          {t.presetName}
          <input
            type="text" required maxLength={MAX_NAME_LENGTH} value={name} onChange={(e) => setName(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-zinc-700 bg-black/40 px-3 text-base"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 rounded-lg px-4 text-sm font-semibold text-zinc-300 hover:text-white">{t.cancel}</button>
          <button type="submit" disabled={!name.trim()} className="h-10 rounded-lg bg-wet px-4 text-sm font-semibold text-night hover:bg-cyan-400 disabled:opacity-50">{t.save}</button>
        </div>
      </form>
    </dialog>
  )
}

/** Names of the stacked presets, base first, or the song that Auto-Fix has set everything for. */
function useStackNames(): string[] {
  const { language } = useI18n()
  const { presetIds, autoFixed, fileName } = useStudio()
  const custom = usePresets((s) => s.custom)
  if (autoFixed) return [`Auto-Fix: ${fileName.replace(/\.[^.]+$/, '')}`]
  return (presetIds.length > 0 ? presetIds : [PRESETS[0].id]).map((key) => {
    const imported = custom.find(({ id }) => customKey(id) === key)
    return imported ? presetName(imported, language) : PRESETS.find(({ id }) => id === key)?.name ?? key
  })
}

/** The stack in one line, with the way back to the default. */
function StackLine() {
  const { t } = useI18n()
  const { presetIds, autoFixed, settings, presetSettings, resetPresets } = useStudio()
  const names = useStackNames()
  const edited = !sameSettings(settings, presetSettings)
  const text = autoFixed ? names[0] : names.map((name, i) => `${name} (${presetIds.length === 0 ? t.stackDefault : i === 0 ? t.stackBase : t.stackAdded})`).join(' + ')
  return (
    <div className="flex min-h-5 items-center justify-between gap-3 px-1 text-xs leading-5">
      <p role="status" title={text} className="min-w-0 text-zinc-300 md:truncate">
        <span className="text-zinc-400">{t.stackMixing}</span> <span className="font-semibold text-cyan-300">{text}</span>{edited && `, ${t.stackEdited}`}
      </p>
      {(presetIds.length > 0 || autoFixed || edited) && (
        <button type="button" onClick={resetPresets} className="shrink-0 font-semibold whitespace-nowrap text-zinc-300 underline decoration-zinc-600 underline-offset-4 hover:text-white disabled:opacity-50 max-md:py-2">
          {t.stackReset}
        </button>
      )}
    </div>
  )
}

export function Presets() {
  const { t, language } = useI18n()
  const { presetIds, togglePreset, refreshPresets } = useStudio()
  const names = useStackNames()
  const { custom, add, remove } = usePresets()
  // Only a preset selected on its own can be deleted, so it is clear which one goes.
  const current = presetIds.length === 1 ? custom.find(({ id }) => customKey(id) === presetIds[0]) : undefined
  const [tab, setTab] = useState<Tab>(custom.some(({ id }) => presetIds.includes(customKey(id))) ? 'imported' : 'builtIn')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [naming, setNaming] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const showImported = tab === 'imported' && custom.length > 0

  const importFile = async (file: File) => {
    try {
      const presets = await readPresetFile(file)
      add(presets)
      if (presets.some(({ id }) => useStudio.getState().presetIds.includes(customKey(id)))) refreshPresets()
      setTab('imported')
      setNotice({ imported: presets.length })
    } catch (cause) {
      setNotice({ error: errorCode(cause, 'presetFormat') })
    }
  }
  const removeCurrent = () => {
    if (!current) return
    togglePreset(customKey(current.id))
    remove(current.id)
    setNotice(null)
  }

  return (
    <section aria-label={t.presets} className="flex min-w-0 flex-col gap-2.5 lg:gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {custom.length > 0 ? (
          <Segmented<Tab>
            legend={t.presets} name="preset-source" value={showImported ? 'imported' : 'builtIn'} onChange={setTab}
            options={[{ id: 'builtIn', label: t.builtIn }, { id: 'imported', label: t.imported(custom.length) }]}
          />
        ) : (
          <div className="flex items-center justify-between gap-3 px-1 max-sm:w-full">
            <h2 className="text-sm font-semibold">{t.presets}</h2>
            <button type="button" onClick={() => usePromo.getState().setDialogOpen(true)} className="h-9 text-[13px] font-semibold text-cyan-300 underline decoration-wet/50 underline-offset-4 hover:decoration-wet">
              {t.packTeaser}
            </button>
          </div>
        )}
        <input
          ref={inputRef} type="file" accept=".json,application/json" className="hidden" aria-label={t.presetFile}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void importFile(file)
            e.target.value = ''
          }}
        />
        {notice && 'imported' in notice && (
          <p role="status" className="min-w-0 flex-1 px-1 text-xs text-cyan-300 max-sm:order-last max-sm:basis-full sm:truncate">
            {t.importedCount(notice.imported)}
          </p>
        )}
        <div className="flex gap-2 max-sm:w-full max-[360px]:flex-wrap sm:ml-auto">
          {showImported && current && (
            <button
              type="button" onClick={removeCurrent}
              aria-label={t.removePreset(presetName(current, language))} title={t.removePreset(presetName(current, language))}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
            >
              <Icon name="trash" className="size-4.5" />
            </button>
          )}
          <button type="button" onClick={() => inputRef.current?.click()} className={TOOL}>
            <Icon name="upload" className="size-4 max-sm:hidden" />{t.importPreset}
          </button>
          <button type="button" onClick={() => setNaming(true)} className={TOOL}>
            <Icon name="download" className="size-4 max-sm:hidden" />{t.exportPreset}
          </button>
        </div>
      </div>
      {notice && 'error' in notice && (
        <p role="alert" className="rounded-lg border border-peak/60 bg-peak/15 px-3 py-1.5 text-sm">{t.errors[notice.error]}</p>
      )}
      {showImported ? <Imported /> : <BuiltIn />}
      <StackLine />
      {naming && (
        <ExportDialog
          suggested={names.join(' + ').slice(0, MAX_NAME_LENGTH)}
          onClose={() => setNaming(false)}
        />
      )}
    </section>
  )
}
