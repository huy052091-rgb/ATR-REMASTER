import { useEffect, useState } from 'react'
import { masteredName } from '../audio/master'
import { needsWork, type BatchItem } from '../batch/batchStore'
import { useBatch } from '../batch/useBatch'
import { buildZip } from '../batch/zip'
import { downloadBlob } from '../download'
import { userMessage } from '../errors'
import { formatLevel, formatTime } from '../format'
import { useStudio } from '../store/useStudio'
import { Presets, Sliders } from './Controls'
import { FormatPicker } from './FormatPicker'

const STATUS: Record<BatchItem['status'], { label: string; style: string }> = {
  waiting: { label: 'Chờ xử lý', style: 'text-soft' },
  working: { label: 'Đang phân tích & Master...', style: 'text-dry' },
  done: { label: 'Hoàn tất', style: 'text-ink' },
  error: { label: 'Lỗi', style: 'text-wet' },
}

const download = ({ file, result }: BatchItem) => {
  if (result) downloadBlob(result.blob, masteredName(file.name, result.format))
}

function Row({ item, stale }: { item: BatchItem; stale: boolean }) {
  const remove = useBatch((s) => s.remove)
  const { file, status, duration, sourceLufs, result, error } = item
  const { label, style } = STATUS[status]
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-line py-3 first:border-t-0 md:grid-cols-[1fr_9rem_13rem_9rem]">
      <div className="min-w-0">
        <p className="truncate font-semibold" title={file.name}>{file.name}</p>
        <p className="text-sm text-soft tabular-nums">{duration === null ? '–:––' : formatTime(duration)}</p>
      </div>
      <div className="text-right text-sm whitespace-nowrap tabular-nums md:text-left">
        <p className="font-semibold">
          {sourceLufs === null ? '–' : formatLevel(sourceLufs)}
          <span className="text-soft"> → </span>
          {result ? formatLevel(result.lufs) : '–'}
          <span className="font-normal text-soft"> LUFS</span>
        </p>
        {result && <p className="text-soft">{formatLevel(result.truePeakDb)} dBTP</p>}
      </div>
      <div className="text-sm">
        <p className={`font-semibold ${style}`}>{label}</p>
        {error && <p>{error}</p>}
        {stale && <p className="text-soft">Theo thông số cũ</p>}
      </div>
      <div className="flex justify-end gap-2">
        {result && (
          <button
            type="button" onClick={() => download(item)} aria-label={`Tải ${file.name}`}
            className="rounded-lg border border-ink px-3 py-2 text-sm font-semibold hover:bg-white"
          >
            Tải
          </button>
        )}
        <button
          type="button" onClick={() => remove(item.id)} disabled={status === 'working'} aria-label={`Bỏ ${file.name}`}
          className="rounded-lg px-3 py-2 text-sm font-semibold text-soft hover:text-ink disabled:opacity-40"
        >
          Bỏ
        </button>
      </div>
    </li>
  )
}

export function BatchView() {
  const { items, running, stopping, start, stop } = useBatch()
  const { settings, format } = useStudio()
  const [zipping, setZipping] = useState(false)
  const [zipError, setZipError] = useState<string | null>(null)

  // Results live only in this tab, so closing it mid-run loses them.
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  const finished = items.filter((item) => item.result)
  const todo = running ? 0 : items.filter((item) => needsWork(item, settings, format)).length
  const settled = items.filter(({ status }) => status === 'done' || status === 'error').length

  const downloadAll = async () => {
    setZipping(true)
    setZipError(null)
    try {
      const zip = await buildZip(finished.map(({ file, result }) => ({
        name: masteredName(file.name, result!.format), blob: result!.blob,
      })))
      downloadBlob(zip, 'Suno_Mastered.zip')
    } catch (cause) {
      setZipError(userMessage(cause, 'Không tạo được file ZIP. Hãy tải lẻ từng bài.'))
    }
    setZipping(false)
  }

  return (
    <main className="space-y-5">
      <fieldset disabled={running} className="min-w-0">
        <Presets />
      </fieldset>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Hàng đợi" className="min-w-0 rounded-lg bg-panel px-4 py-1 sm:px-5">
          <ul>
            {items.map((item) => (
              <Row key={item.id} item={item} stale={!running && item.result !== null && needsWork(item, settings, format)} />
            ))}
          </ul>
        </section>
        <aside className="space-y-4 rounded-lg bg-panel p-4 sm:p-5">
          <FormatPicker disabled={running} />
          {running ? (
            <button
              type="button" onClick={stop} disabled={stopping}
              className="w-full rounded-lg border-2 border-ink px-4 py-4 font-semibold hover:bg-white disabled:opacity-60"
            >
              {stopping ? 'Sẽ dừng sau bài này' : 'Dừng sau bài này'}
            </button>
          ) : (
            <button
              type="button" onClick={() => void start(settings, format)} disabled={todo === 0}
              className="w-full rounded-lg bg-wet px-4 py-4 font-semibold text-white hover:bg-ink disabled:opacity-50"
            >
              {todo === 0 ? 'Đã master xong' : `Master ${todo} bài`}
            </button>
          )}
          <div>
            <div className="h-2 overflow-hidden rounded-full bg-line">
              <div className="h-full bg-wet" style={{ width: `${items.length ? (settled / items.length) * 100 : 0}%` }} />
            </div>
            <p role="status" className="mt-2 text-sm text-soft tabular-nums">
              {finished.length}/{items.length} bài hoàn tất
            </p>
          </div>
          <button
            type="button" onClick={() => void downloadAll()} disabled={running || zipping || finished.length === 0}
            className="w-full rounded-lg bg-ink px-4 py-4 font-semibold text-white hover:bg-soft disabled:opacity-50"
          >
            {zipping ? 'Đang đóng gói…' : 'Tải tất cả (.ZIP)'}
          </button>
          {zipError && <p role="alert" className="text-sm text-wet">{zipError}</p>}
        </aside>
      </div>
      <fieldset disabled={running} className="min-w-0">
        <Sliders />
      </fieldset>
    </main>
  )
}
