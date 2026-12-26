import { create } from 'zustand'
import type { ExportFormat, Master, SourceInfo } from '../audio/master'
import type { MasterSettings } from '../audio/presets'
import { userMessage } from '../errors'

export type ItemStatus = 'waiting' | 'working' | 'done' | 'error'

export interface BatchItem {
  id: number
  file: File
  status: ItemStatus
  duration: number | null
  sourceLufs: number | null
  error: string | null
  result: (Master & { settings: MasterSettings; format: ExportFormat }) | null
}

export interface BatchState {
  items: BatchItem[]
  running: boolean
  stopping: boolean
  add(files: readonly File[]): void
  remove(id: number): void
  clear(): void
  /** Masters every song that has no result for these controls, one after another. */
  start(settings: MasterSettings, format: ExportFormat): Promise<void>
  /** Stops once the song being worked on is finished. */
  stop(): void
}

export type MasterFn = (
  file: File, settings: MasterSettings, format: ExportFormat, onAnalysed: (info: SourceInfo) => void,
) => Promise<Master>

/** True when a song still has to be mastered to match the controls. Presets are compared by value. */
export function needsWork(item: BatchItem, settings: MasterSettings, format: ExportFormat): boolean {
  if (!item.result || item.result.format !== format) return true
  const used = item.result.settings
  return (Object.keys(settings) as (keyof MasterSettings)[]).some((key) => used[key] !== settings[key])
}

/** `probe` reads the length of a song cheaply, so the queue can show it before the song's turn. */
export function createBatchStore(master: MasterFn, probe: (file: File) => Promise<number | null>) {
  let nextId = 1
  let probing: Promise<void> = Promise.resolve()

  return create<BatchState>()((set, get) => {
    const patch = (id: number, change: Partial<BatchItem>) =>
      set(({ items }) => ({ items: items.map((item) => (item.id === id ? { ...item, ...change } : item)) }))

    return {
      items: [],
      running: false,
      stopping: false,

      add(files) {
        const added = files.map((file): BatchItem => ({
          id: nextId++, file, status: 'waiting', duration: null, sourceLufs: null, error: null, result: null,
        }))
        set(({ items }) => ({ items: [...items, ...added] }))
        for (const { id, file } of added) {
          probing = probing.then(async () => {
            const duration = await probe(file).catch(() => null)
            const item = get().items.find((other) => other.id === id)
            if (item && item.duration === null && duration !== null) patch(id, { duration })
          })
        }
      },

      remove(id) {
        set(({ items }) => ({ items: items.filter((item) => item.id !== id || item.status === 'working') }))
      },

      clear() {
        if (!get().running) set({ items: [] })
      },

      async start(settings, format) {
        if (get().running) return
        const stale = get().items.filter((item) => needsWork(item, settings, format)).map(({ id }) => id)
        const queued = new Set(stale)
        // Old results are dropped now, which frees them before new ones arrive.
        set(({ items }) => ({
          running: true,
          stopping: false,
          items: items.map((item) => (queued.has(item.id) ? { ...item, status: 'waiting', error: null, result: null } : item)),
        }))
        while (!get().stopping) {
          // Looked up each time: songs can be added or removed during the run.
          const next = get().items.find((item) => item.status === 'waiting')
          if (!next) break
          patch(next.id, { status: 'working' })
          try {
            const result = await master(next.file, settings, format, ({ duration, lufs }) =>
              patch(next.id, { duration, sourceLufs: lufs }))
            patch(next.id, { status: 'done', result: { ...result, settings, format } })
          } catch (cause) {
            patch(next.id, { status: 'error', error: userMessage(cause, 'Không xử lý được bài này. Hãy chạy lại, hoặc thử riêng bài này.') })
          }
        }
        set({ running: false, stopping: false })
      },

      stop() {
        if (get().running) set({ stopping: true })
      },
    }
  })
}
