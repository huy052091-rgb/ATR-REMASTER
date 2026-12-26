import type { ExportFormat } from '../audio/master'
import { useBatch } from '../batch/useBatch'
import { useStudio, type View } from '../store/useStudio'
import { Icon } from './Icon'
import { Segmented } from './Segmented'
import { useZipDownload } from './useZipDownload'

const VIEWS: { id: View; label: string }[] = [
  { id: 'single', label: 'Single Track' },
  { id: 'batch', label: 'Batch (.ZIP)' },
]
const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'wav24', label: 'WAV 24-bit' },
  { id: 'wav16', label: 'WAV 16-bit' },
  { id: 'mp3', label: 'MP3 320kbps' },
]

function ExportButton() {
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
      <Icon name="download" />
      {batch ? (busy ? 'Đang đóng gói…' : 'Tải tất cả (.ZIP)') : busy ? 'Đang xuất…' : 'Xuất file'}
    </button>
  )
}

export function Header({ onPick }: { onPick(): void }) {
  const { view, format, exporting, setView, setFormat } = useStudio()
  const running = useBatch((s) => s.running)
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <h1 className="flex items-center gap-2.5 text-lg font-bold tracking-tight whitespace-nowrap drop-shadow-[0_0_14px_rgb(6_182_212/0.55)]">
        <svg viewBox="0 0 32 32" className="size-7" fill="none" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M4 13v6M10 9v14" className="stroke-dry" />
          <path d="M16 4v24M22 9v14M28 13v6" className="stroke-wet" />
        </svg>
        Suno Remaster Studio
      </h1>
      <div className="max-sm:order-1 max-sm:w-full">
        <Segmented legend="Chế độ" name="view" options={VIEWS} value={view} onChange={setView} />
      </div>
      <button
        type="button" onClick={onPick} disabled={exporting}
        className="flex h-10 items-center gap-2 rounded-lg border border-zinc-700 px-3 text-sm font-semibold whitespace-nowrap max-sm:ml-auto hover:border-zinc-400 disabled:opacity-50"
      >
        <Icon name="folder" />
        <span className="max-[400px]:sr-only">{view === 'batch' ? 'Thêm bài' : 'Nạp file'}</span>
      </button>
      <div className="flex flex-wrap items-center gap-3 max-sm:order-2 max-sm:w-full lg:ml-auto">
        <Segmented
          legend="Định dạng xuất" name="format" options={FORMATS} value={format} onChange={setFormat}
          disabled={exporting || running}
        />
        <ExportButton />
      </div>
    </header>
  )
}
