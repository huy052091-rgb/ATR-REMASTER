import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useBatch } from './batch/useBatch'
import { BatchView } from './components/BatchView'
import { Presets, Sliders } from './components/Controls'
import { ResultPanel } from './components/ResultPanel'
import { Transport } from './components/Transport'
import { Waveform } from './components/Waveform'
import { useStudio } from './store/useStudio'

function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      const { status, togglePlay, setMode } = useStudio.getState()
      if (status !== 'ready') return
      const key = event.key.toLowerCase()
      if (key === 'a') setMode('dry')
      else if (key === 'b') setMode('wet')
      else if (key === ' ' && !(event.target instanceof Element && event.target.closest('button, input'))) {
        event.preventDefault()
        void togglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

export function App() {
  const { status, error, fileName, exporting, loadFile, close } = useStudio()
  const { items, running, add, clear } = useBatch()
  const batch = items.length > 0
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useShortcuts()

  /** One song opens the A/B player; several, or any added to a list, go to the queue. */
  const openFiles = (files: File[]) => {
    if (files.length === 0 || exporting) return
    if (files.length === 1 && !batch) return void loadFile(files[0])
    close()
    add(files)
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    openFiles([...event.dataTransfer.files])
  }
  const pick = () => inputRef.current?.click()

  return (
    <div
      className="min-h-dvh"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <input
        ref={inputRef} type="file" multiple accept="audio/*,.wav,.mp3,.m4a,.flac" className="hidden" aria-label="File nhạc"
        onChange={(e) => {
          openFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-extrabold tracking-tight">Suno Remaster Studio</h1>
          {batch && (
            <div className="flex items-center gap-3">
              <button
                type="button" onClick={clear} disabled={running}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-soft hover:text-ink disabled:opacity-50"
              >
                Xóa danh sách
              </button>
              <button
                type="button" onClick={pick}
                className="rounded-lg border border-ink px-3 py-2 text-sm font-semibold hover:bg-panel"
              >
                Thêm bài
              </button>
            </div>
          )}
          {!batch && status === 'ready' && (
            <div className="flex min-w-0 items-center gap-3">
              <span className="truncate text-sm">{fileName}</span>
              <button
                type="button" onClick={pick} disabled={exporting}
                className="shrink-0 rounded-lg border border-ink px-3 py-2 text-sm font-semibold hover:bg-panel disabled:opacity-50"
              >
                Đổi bài
              </button>
            </div>
          )}
        </header>

        {error && <p role="alert" className="rounded-lg border-2 border-wet bg-white p-3">{error}</p>}

        {batch ? (
          <BatchView />
        ) : status === 'ready' ? (
          <main className="space-y-5">
            <Waveform />
            <Transport />
            <Presets />
            <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
              <Sliders />
              <ResultPanel />
            </div>
            <p className="text-sm text-soft">Phím tắt: Space để phát, A nghe bản gốc, B nghe bản master.</p>
          </main>
        ) : (
          <main>
            <button
              type="button" onClick={pick} disabled={status === 'loading'}
              className={`flex min-h-[55dvh] w-full flex-col items-center justify-center gap-4 rounded-lg border-2 border-dashed p-6 text-center ${dragging ? 'border-wet bg-white' : 'border-line bg-panel hover:border-ink'}`}
            >
              {status === 'loading' ? (
                <span role="status" className="text-lg font-semibold">Đang phân tích {fileName}…</span>
              ) : (
                <>
                  <span className="max-w-xl text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">Thả bài Suno vào đây</span>
                  <span className="max-w-md text-soft">Thả một bài để nghe thử A/B, hoặc nhiều bài để master hàng loạt. Nhận WAV, MP3, FLAC, M4A. File được xử lý ngay trong trình duyệt và không rời khỏi máy của bạn.</span>
                  <span className="rounded-lg bg-ink px-6 py-3 font-semibold text-white">Chọn file</span>
                </>
              )}
            </button>
          </main>
        )}
      </div>
    </div>
  )
}
