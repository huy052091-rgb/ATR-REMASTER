import { useCallback, useRef } from 'react'
import type { AbMode } from '../audio/abPlayer'
import { formatTime } from '../format'
import { useI18n } from '../i18n/useLanguage'
import { getPlayer, useStudio } from '../store/useStudio'
import { useCanvas } from '../ui/canvas'
import { Fader } from './Fader'

const MODES: { id: AbMode; label: 'originalA' | 'masteredB'; on: string; led: string }[] = [
  {
    id: 'dry', label: 'originalA',
    on: 'border-dry/60 bg-dry/15 text-amber-200 shadow-[inset_0_0_18px_rgb(245_158_11/0.18)]',
    led: 'bg-dry shadow-[0_0_10px_2px_rgb(245_158_11/0.8)]',
  },
  {
    id: 'wet', label: 'masteredB',
    on: 'border-wet/60 bg-wet/15 text-cyan-200 shadow-[inset_0_0_18px_rgb(6_182_212/0.18)]',
    led: 'bg-wet shadow-[0_0_10px_2px_rgb(6_182_212/0.8)]',
  },
]

function Clock() {
  const duration = useStudio((s) => s.duration)
  const textRef = useRef<HTMLSpanElement>(null)
  // A hidden one-pixel canvas gives this the same frame loop as the displays.
  const canvasRef = useCanvas(useCallback(() => {
    const text = formatTime(getPlayer()?.position ?? 0)
    if (textRef.current && textRef.current.textContent !== text) textRef.current.textContent = text
  }, []))
  return (
    <p className="num relative text-lg whitespace-nowrap">
      <canvas ref={canvasRef} className="absolute size-px opacity-0" aria-hidden="true" />
      <span ref={textRef}>0:00</span>
      <span className="text-zinc-400"> / {formatTime(duration)}</span>
    </p>
  )
}

export function Transport() {
  const { t } = useI18n()
  const { status, playing, mode, match, volume, togglePlay, setMode, setMatch, setVolume } = useStudio()
  const ready = status === 'ready'
  return (
    <section aria-label={t.playback} className="glass flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-2.5 lg:py-1">
      <button
        type="button"
        onClick={() => void togglePlay()}
        disabled={!ready}
        aria-label={playing ? t.pause : t.play}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-zinc-100 text-night hover:bg-white disabled:bg-zinc-800 disabled:text-zinc-400"
      >
        <svg viewBox="0 0 24 24" className="size-5 fill-current" aria-hidden="true">
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l14 8-14 8z" />}
        </svg>
      </button>
      <Clock />

      <div role="group" aria-label={t.compare} className="flex flex-1 gap-1.5 rounded-xl border border-zinc-800 bg-black/50 p-1.5 max-sm:order-last max-sm:basis-full sm:min-w-80">
        {MODES.map(({ id, label, on, led }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`flex h-10 flex-1 items-center justify-center gap-2.5 rounded-lg border px-2 text-sm font-bold whitespace-nowrap max-[360px]:gap-1.5 max-[360px]:px-1 max-[360px]:text-xs ${mode === id ? on : 'border-transparent text-zinc-400 hover:text-zinc-100'}`}
          >
            <span className={`size-2 rounded-full ${mode === id ? led : 'bg-zinc-700'}`} />
            {t[label]}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" role="switch" checked={match} onChange={(e) => setMatch(e.target.checked)} className="peer sr-only" />
        <span className="flex h-6 w-11 items-center rounded-full bg-zinc-700 p-0.5 peer-checked:bg-wet peer-checked:*:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-wet">
          <span className="size-5 rounded-full bg-white transition-transform" />
        </span>
        <span>
          {t.loudnessMatch} <span className="text-zinc-400 max-xl:hidden">{t.loudnessMatchNote}</span>
        </span>
      </label>

      <div className="flex w-40 items-center gap-3 text-sm max-sm:flex-1">
        <span className="whitespace-nowrap" aria-hidden="true">{t.volume}</span>
        <div className="flex-1">
          <Fader label={t.volume} min={0} max={1} step={0.01} value={volume} valueText={`${Math.round(volume * 100)}%`} onChange={setVolume} />
        </div>
      </div>
    </section>
  )
}
