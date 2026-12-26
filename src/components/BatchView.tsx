import { useEffect } from 'react'
import { masteredName } from '../audio/master'
import { needsWork, type BatchItem } from '../batch/batchStore'
import { useBatch } from '../batch/useBatch'
import { downloadBlob } from '../download'
import { formatLevel, formatTime } from '../format'
import { useStudio } from '../store/useStudio'
import { Presets, Sliders } from './Controls'
import { Icon } from './Icon'

const STATUS: Record<BatchItem['status'], { label: string; text: string; led: string }> = {
  waiting: { label: 'Chờ xử lý', text: 'text-zinc-400', led: 'bg-zinc-600' },
  working: { label: 'Đang phân tích & Master...', text: 'text-amber-300', led: 'bg-dry shadow-[0_0_8px_rgb(245_158_11/0.9)] motion-safe:animate-pulse' },
  done: { label: 'Hoàn tất', text: 'text-cyan-300', led: 'bg-wet shadow-[0_0_8px_rgb(6_182_212/0.9)]' },
  error: { label: 'Lỗi', text: 'text-red-400', led: 'bg-peak' },
}

function Row({ item, stale }: { item: BatchItem; stale: boolean }) {
  const remove = useBatch((s) => s.remove)
  const { file, status, duration, sourceLufs, result, error } = item
  const { label, text, led } = STATUS[status]
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-zinc-800/80 py-2.5 first:border-t-0 md:grid-cols-[1fr_13rem_13.5rem_5.5rem]">
      <div className="flex min-w-0 items-baseline gap-3">
        <p className="truncate text-sm font-semibold" title={file.name}>{file.name}</p>
        <p className="num text-xs text-zinc-400">{duration === null ? '–:––' : formatTime(duration)}</p>
      </div>
      <p className="num text-right text-sm whitespace-nowrap md:text-left">
        <span className="text-amber-400">{sourceLufs === null ? '–' : formatLevel(sourceLufs)}</span>
        <span className="text-zinc-400"> → </span>
        <span className="font-semibold text-cyan-300">{result ? formatLevel(result.lufs) : '–'}</span>
        <span className="text-xs text-zinc-400"> LUFS</span>
        {result && <span className="block text-xs text-zinc-400">{formatLevel(result.truePeakDb)} dBTP</span>}
      </p>
      <div className="text-sm">
        <p className={`flex items-center gap-2 font-semibold ${text}`}>
          <span className={`size-2 shrink-0 rounded-full ${led}`} />
          {label}
        </p>
        {error && <p className="text-xs text-zinc-300">{error}</p>}
        {stale && <p className="text-xs text-zinc-400">Theo thông số cũ</p>}
      </div>
      <div className="flex justify-end gap-1">
        {result && (
          <button
            type="button" onClick={() => downloadBlob(result.blob, masteredName(file.name, result.format))}
            aria-label={`Tải ${file.name}`} title="Tải bài này"
            className="grid size-10 place-items-center rounded-lg text-cyan-300 hover:bg-zinc-800"
          >
            <Icon name="download" />
          </button>
        )}
        <button
          type="button" onClick={() => remove(item.id)} disabled={status === 'working'}
          aria-label={`Bỏ ${file.name}`} title="Bỏ khỏi danh sách"
          className="grid size-10 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
        >
          <Icon name="close" className="size-4" />
        </button>
      </div>
    </li>
  )
}

export function BatchView({ dragging, onPick }: { dragging: boolean; onPick(): void }) {
  const { items, running, stopping, start, stop, clear } = useBatch()
  const { settings, format } = useStudio()

  // Results live only in this tab, so closing it mid-run loses them.
  useEffect(() => {
    if (!running) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [running])

  const finished = items.filter((item) => item.result).length
  const todo = items.filter((item) => needsWork(item, settings, format)).length
  const settled = items.filter(({ status }) => status === 'done' || status === 'error').length

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3">
      <section aria-label="Hàng đợi" className="glass flex min-h-64 flex-1 flex-col overflow-hidden lg:min-h-0">
        {items.length === 0 ? (
          <button
            type="button" onClick={onPick}
            className={`m-3 flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center ${dragging ? 'border-wet bg-wet/10' : 'border-zinc-700 hover:border-zinc-400'}`}
          >
            <span className="text-2xl font-bold tracking-tight">Thả nhiều bài vào đây</span>
            <span className="max-w-lg text-sm text-pretty text-zinc-400">
              WAV, MP3, FLAC hoặc M4A. Mọi bài dùng chung preset và thông số bên dưới, xử lý lần lượt ngay trên máy của bạn.
            </span>
          </button>
        ) : (
          <>
            <ul className={`min-h-0 flex-1 overflow-y-auto px-4 ${dragging ? 'bg-wet/10' : ''}`}>
              {items.map((item) => (
                <Row key={item.id} item={item} stale={!running && item.result !== null && needsWork(item, settings, format)} />
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-zinc-800/80 bg-black/30 px-4 py-2.5">
              <div className="flex min-w-52 flex-1 items-center gap-4">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div className="h-full rounded-full bg-wet shadow-[0_0_10px_rgb(6_182_212/0.8)]" style={{ width: `${(settled / items.length) * 100}%` }} />
                </div>
                <p role="status" className="num text-sm whitespace-nowrap text-zinc-300">{finished}/{items.length} bài hoàn tất</p>
              </div>
              <button
                type="button" onClick={clear} disabled={running}
                className="h-10 rounded-lg px-2 text-sm font-semibold text-zinc-400 hover:text-white disabled:opacity-40"
              >
                Xóa danh sách
              </button>
              {running ? (
                <button
                  type="button" onClick={stop} disabled={stopping}
                  className="h-10 rounded-lg border border-zinc-600 px-5 text-sm font-semibold hover:border-zinc-300 disabled:opacity-60"
                >
                  {stopping ? 'Sẽ dừng sau bài này' : 'Dừng sau bài này'}
                </button>
              ) : (
                <button
                  type="button" onClick={() => void start(settings, format)} disabled={todo === 0}
                  className="h-10 rounded-lg bg-zinc-100 px-5 text-sm font-semibold text-night hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-400"
                >
                  {todo === 0 ? 'Đã master xong' : `Master ${todo} bài`}
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <fieldset disabled={running} className="flex min-w-0 flex-col gap-3">
        <legend className="sr-only">Thông số chung cho cả danh sách</legend>
        <Presets />
        <Sliders />
      </fieldset>
    </main>
  )
}
