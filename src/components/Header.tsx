import type { ExportFormat } from '../audio/master'
import { useBatch } from '../batch/useBatch'
import type { Language } from '../i18n/translations'
import { useI18n, useLanguage } from '../i18n/useLanguage'
import { useStudio, type View } from '../store/useStudio'
import { DriveButton } from './Drive'
import { Icon } from './Icon'
import { BuyLink } from './ProPack'
import { Segmented } from './Segmented'
import { useZipDownload } from './useZipDownload'

const VIEWS: View[] = ['single', 'batch']
const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'EN' },
  { id: 'vi', label: 'VI' },
]
const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'wav24', label: 'WAV 24-bit' },
  { id: 'wav16', label: 'WAV 16-bit' },
  { id: 'mp3', label: 'MP3 320kbps' },
]

function ExportButton() {
  const { t } = useI18n()
  const { view, status, exporting, exportSong } = useStudio()
  const running = useBatch((s) => s.running)
  const finished = useBatch((s) => s.items.some((item) => item.result))
  const { zipping, downloadAll } = useZipDownload()
  const batch = view === 'batch'
  const busy = batch ? zipping : exporting
  return (
    <button
      type="button"
      disabled={busy || (batch ? running || !finished : status !== 'ready')}
      onClick={() => void (batch ? downloadAll() : exportSong())}
      className="flex h-10 items-center justify-center gap-2 rounded-lg bg-wet px-4 font-semibold whitespace-nowrap text-night shadow-[0_0_24px_rgb(6_182_212/0.35)] hover:bg-cyan-400 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:shadow-none max-sm:flex-1"
    >
      <Icon name="download" className="size-5 lg:max-[1360px]:hidden" />
      {batch ? (busy ? t.zipping : t.downloadAll) : busy ? t.exporting : t.exportFile}
    </button>
  )
}

export function Header({ onPick }: { onPick(): void }) {
  const { t, language } = useI18n()
  const setLanguage = useLanguage((s) => s.setLanguage)
  const { view, format, exporting, setView, setFormat } = useStudio()
  const running = useBatch((s) => s.running)
  return (
    <header className="flex flex-wrap items-center gap-3">
      <h1 className="flex items-center gap-2.5 text-lg font-bold tracking-tight whitespace-nowrap drop-shadow-[0_0_14px_rgb(6_182_212/0.55)]">
        <svg viewBox="0 0 32 32" className="size-7" fill="none" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M4 13v6M10 9v14" className="stroke-dry" />
          <path d="M16 4v24M22 9v14M28 13v6" className="stroke-wet" />
        </svg>
        ATR-REMASTER
      </h1>
      <div className="max-sm:order-1 max-sm:w-full">
        <Segmented legend={t.view} name="view" options={VIEWS.map((id) => ({ id, label: t[id] }))} value={view} onChange={setView} />
      </div>
      <button
        type="button" onClick={onPick} disabled={exporting}
        className="flex h-10 items-center gap-2 rounded-lg border border-zinc-700 px-3 text-sm font-semibold whitespace-nowrap max-sm:ml-auto hover:border-zinc-400 disabled:opacity-50"
      >
        <Icon name="folder" className="size-5 lg:max-[1360px]:hidden" />
        <span className="max-[400px]:sr-only">{view === 'batch' ? t.addSongs : t.openFile}</span>
      </button>
      <Segmented legend={t.language} name="language" options={LANGUAGES} value={language} onChange={setLanguage} compact />
      <div className="flex flex-wrap items-center gap-3 max-sm:order-2 max-sm:w-full lg:ml-auto">
        {/* Three buttons on phones and wide screens, a menu where the header is tight. */}
        <div className="max-sm:w-full sm:max-[1600px]:hidden">
          <Segmented
            legend={t.exportFormat} name="format" options={FORMATS} value={format} onChange={setFormat}
            disabled={exporting || running}
          />
        </div>
        <div className="relative max-sm:hidden min-[1600px]:hidden">
          <select
            aria-label={t.exportFormat} value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}
            disabled={exporting || running}
            className="h-10 appearance-none rounded-lg border border-zinc-700 bg-night pr-8 pl-3 text-sm font-semibold hover:border-zinc-400 disabled:opacity-60"
          >
            {FORMATS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
          <Icon name="chevron" className="pointer-events-none absolute top-3 right-2.5 size-4 text-zinc-400" />
        </div>
        <BuyLink className="flex h-10 items-center justify-center rounded-lg border border-wet/60 px-2.5 text-sm font-semibold whitespace-nowrap text-cyan-300 hover:border-wet hover:bg-wet/15">
          Pro Presets
        </BuyLink>
        <DriveButton />
        <ExportButton />
      </div>
    </header>
  )
}
