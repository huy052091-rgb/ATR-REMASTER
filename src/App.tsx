import { version } from '../package.json'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useBatch } from './batch/useBatch'
import { BatchView } from './components/BatchView'
import { Header } from './components/Header'
import { DriveNotice, DriveSettings } from './components/Drive'
import { ExportNotice, ProPackDialog } from './components/ProPack'
import { SingleView } from './components/SingleView'
import { useI18n } from './i18n/useLanguage'
import { useStudio } from './store/useStudio'

function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.target instanceof Element && event.target.closest('dialog')) return
      const { view, status, togglePlay, setMode } = useStudio.getState()
      if (view !== 'single' || status !== 'ready') return
      const key = event.key.toLowerCase()
      if (key === 'a') setMode('dry')
      else if (key === 'b') setMode('wet')
      else if (key === ' ' && !(event.target instanceof Element && event.target.closest('button, input:not([type=range])'))) {
        event.preventDefault()
        void togglePlay()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/** One song opens in the player; several, or any added to the batch screen, go to the queue. */
function openFiles(files: File[]): void {
  const { view, exporting, loadFile, setView } = useStudio.getState()
  if (files.length === 0) return
  if (files.length === 1 && view === 'single') {
    if (!exporting) void loadFile(files[0])
    return
  }
  if (view === 'single') setView('batch')
  useBatch.getState().add(files)
}

export function App() {
  const { view, error } = useStudio()
  const { t, language } = useI18n()
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useShortcuts()
  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    openFiles([...event.dataTransfer.files])
  }
  const pick = () => inputRef.current?.click()
  const View = view === 'single' ? SingleView : BatchView

  return (
    <div
      className="mx-auto flex min-h-dvh max-w-[1800px] flex-col gap-3 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] lg:h-dvh lg:min-h-[716px] lg:pt-[max(0.75rem,env(safe-area-inset-top))] lg:pb-[max(0.5rem,env(safe-area-inset-bottom))]"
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
        ref={inputRef} type="file" multiple accept="audio/*,.wav,.mp3,.m4a,.flac" className="hidden" aria-label={t.audioFile}
        onChange={(e) => {
          openFiles([...(e.target.files ?? [])])
          e.target.value = ''
        }}
      />
      <Header onPick={pick} />
      {error && <p role="alert" className="rounded-lg border border-peak/60 bg-peak/15 px-4 py-2 text-sm">{t.errors[error]}</p>}
      <View dragging={dragging} onPick={pick} />
      {/* New tabs, so reading them does not close the open song. */}
      <footer className="relative flex justify-center gap-5 text-xs leading-4 text-zinc-400">
        {(['privacy', 'terms'] as const).map((page) => (
          <a
            key={page} href={`./${page}.html${language === 'vi' ? '#vi' : ''}`} target="_blank" rel="noopener"
            className="underline-offset-4 hover:text-white hover:underline max-sm:py-2"
          >
            {t[page]}
          </a>
        ))}
        <span className="num absolute right-1 max-sm:py-2">v{version}</span>
      </footer>
      {/* On a desktop the player's messages sit over the spectrum, clear of the measured result. */}
      <div className={`fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex w-[min(25rem,calc(100vw-2rem))] flex-col gap-2 ${view === 'single' ? 'lg:top-16 lg:bottom-auto' : ''}`}>
        <DriveNotice />
        <ExportNotice />
      </div>
      <ProPackDialog />
      <DriveSettings />
    </div>
  )
}
