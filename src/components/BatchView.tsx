import { useEffect, useState } from 'react'
import { masteredName } from '../audio/master'
import { needsWork, type BatchItem } from '../batch/batchStore'
import { useBatch } from '../batch/useBatch'
import { downloadBlob } from '../download'
import { formatTime } from '../format'
import { useI18n } from '../i18n/useLanguage'
import { useStudio } from '../store/useStudio'
import { Sliders } from './Controls'
import { Icon } from './Icon'
import { Presets } from './Presets'

const STATUS: Record<BatchItem['status'], { text: string; led: string }> = {
  waiting: { text: 'text-zinc-400', led: 'bg-zinc-600' },
  working: { text: 'text-amber-300', led: 'bg-dry shadow-[0_0_8px_rgb(245_158_11/0.9)] motion-safe:animate-pulse' },
  done: { text: 'text-cyan-300', led: 'bg-wet shadow-[0_0_8px_rgb(6_182_212/0.9)]' },
  error: { text: 'text-red-400', led: 'bg-peak' },
}

// One shared player for the whole queue: starting a song stops the previous one.
const player = typeof Audio !== 'undefined' ? new Audio() : null
let playingKey: string | null = null
let playAllQueue: { key: string; blob: Blob }[] = []
let playAllOn = false
const listeners = new Set<() => void>()
function setPlayingKey(key: string | null) { playingKey = key; listeners.forEach((fn) => fn()) }

function usePlayingKey() {
  const [, force] = useState(0)
  useEffect(() => { const fn = () => force((n) => n + 1); listeners.add(fn); return () => { listeners.delete(fn) } }, [])
  return playingKey
}

function playNextInQueue() {
  const next = playAllQueue.shift()
  if (!next || !player) { playAllOn = false; setPlayingKey(null); return }
  const url = URL.createObjectURL(next.blob)
  player.src = url
  player.onended = () => { URL.revokeObjectURL(url); playNextInQueue() }
  void player.play()
  setPlayingKey(next.key)
}

function togglePlayAll(items: BatchItem[]) {
  if (!player) return
  if (playAllOn) { player.pause(); playAllQueue = []; playAllOn = false; setPlayingKey(null); return }
  playAllQueue = items.map((item) => item.result
    ? { key: `${item.id}-master`, blob: item.result.blob }
    : { key: `${item.id}-orig`, blob: item.file })
  playAllOn = true
  playNextInQueue()
}

function togglePlay(key: string, blob: Blob) {
  if (!player) return
  playAllQueue = []; playAllOn = false
  if (playingKey === key) { player.pause(); setPlayingKey(null); return }
  const url = URL.createObjectURL(blob)
  player.src = url
  player.onended = () => URL.revokeObjectURL(url)
  void player.play()
  setPlayingKey(key)
}

function Row({ item, stale }: { item: BatchItem; stale: boolean }) {
  const remove = useBatch((s) => s.remove)
  const { file, status, duration, sourceLufs, result, error } = item
  const { text, led } = STATUS[status]
  const { t, formatLevel } = useI18n()
  const current = usePlayingKey()
  const origKey = `${item.id}-orig`
  const masterKey = `${item.id}-master`
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t border-zinc-800/80 py-2.5 first:border-t-0 md:grid-cols-[1fr_13rem_13.5rem_10rem]">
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
          {t[status]}
        </p>
        {error && <p className="text-xs text-zinc-300">{t.errors[error]}</p>}
        {stale && <p className="text-xs text-zinc-400">{t.stale}</p>}
      </div>
      <div className="flex justify-end gap-1">
        <button
          type="button" onClick={() => togglePlay(origKey, file)}
          aria-label={`${current === origKey ? t.pause : t.play} ${file.name} (A)`} title={`A · ${file.name}`}
          className={`grid size-10 place-items-center rounded-lg hover:bg-zinc-800 ${current === origKey ? 'text-amber-300' : 'text-zinc-300'}`}
        >
          <Icon name={current === origKey ? 'pause' : 'play'} className="size-4" />
        </button>
        {result && (
          <button
            type="button" onClick={() => togglePlay(masterKey, result.blob)}
            aria-label={`${current === masterKey ? t.pause : t.play} ${file.name} (B)`} title={`B · ${masteredName(file.name, result.format)}`}
            className={`grid size-10 place-items-center rounded-lg hover:bg-zinc-800 ${current === masterKey ? 'text-cyan-300' : 'text-zinc-300'}`}
          >
            <Icon name={current === masterKey ? 'pause' : 'play'} className="size-4" />
          </button>
        )}
        {result && (
          <button
            type="button" onClick={() => downloadBlob(result.blob, masteredName(file.name, result.format))}
            aria-label={t.downloadSong(file.name)} title={t.downloadSong(file.name)}
            className="grid size-10 place-items-center rounded-lg text-cyan-300 hover:bg-zinc-800"
          >
            <Icon name="download" />
          </button>
        )}
        <button
          type="button" onClick={() => remove(item.id)} disabled={status === 'working'}
          aria-label={t.removeSong(file.name)} title={t.removeSong(file.name)}
          className="grid size-10 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40"
        >
          <Icon name="close" className="size-4" />
        </button>
      </div>
    </li>
  )
}

function PlayAllButton({ items }: { items: BatchItem[] }) {
  const { t } = useI18n()
  usePlayingKey()
  return (
    <button
      type="button" onClick={() => togglePlayAll(items)} disabled={items.length === 0}
      className="flex h-10 items-center gap-2 rounded-lg border border-zinc-600 px-4 text-sm font-semibold hover:border-zinc-300 disabled:opacity-40"
    >
      <Icon name={playAllOn ? 'pause' : 'play'} className="size-4" />
      {playAllOn ? t.pause : 'Play all'}
    </button>
  )
}

export function BatchView({ dragging, onPick }: { dragging: boolean; onPick(): void }) {
  const { t } = useI18n()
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
      <section aria-label={t.queue} className="glass flex min-h-64 flex-1 flex-col overflow-hidden lg:min-h-0">
        {items.length === 0 ? (
          <button
            type="button" onClick={onPick}
            className={`m-3 flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center ${dragging ? 'border-wet bg-wet/10' : 'border-zinc-700 hover:border-zinc-400'}`}
          >
            <span className="text-2xl font-bold tracking-tight">{t.dropSongs}</span>
            <span className="max-w-lg text-sm text-pretty text-zinc-400">
              {t.dropSongsHint}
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
                <p role="status" className="num text-sm whitespace-nowrap text-zinc-300">{t.progress(finished, items.length)}</p>
              </div>
              <PlayAllButton items={items} />
              <button
                type="button" onClick={clear} disabled={running}
                className="h-10 rounded-lg px-2 text-sm font-semibold text-zinc-400 hover:text-white disabled:opacity-40"
              >
                {t.clearList}
              </button>
              {running ? (
                <button
                  type="button" onClick={stop} disabled={stopping}
                  className="h-10 rounded-lg border border-zinc-600 px-5 text-sm font-semibold hover:border-zinc-300 disabled:opacity-60"
                >
                  {stopping ? t.stopping : t.stopAfter}
                </button>
              ) : (
                <button
                  type="button" onClick={() => void start(settings, format)} disabled={todo === 0}
                  className="h-10 rounded-lg bg-zinc-100 px-5 text-sm font-semibold text-night hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-400"
                >
                  {todo === 0 ? t.allMastered : t.masterSongs(todo)}
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <fieldset disabled={running} className="flex min-w-0 flex-col gap-3">
        <legend className="sr-only">{t.sharedSettings}</legend>
        <Presets />
        <Sliders />
      </fieldset>
    </main>
  )
}
