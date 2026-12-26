import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { formatTime } from '../format'
import { getPlayer, useStudio } from '../store/useStudio'

const BAR = 3
const GAP = 1

export function Waveform() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const timeRef = useRef<HTMLSpanElement>(null)
  /** Position under the finger while dragging; the seek happens on release. */
  const dragRef = useRef<number | null>(null)
  const { mode, dry, wet, duration, seek } = useStudio()
  const peaks = (mode === 'dry' ? dry : (wet ?? dry))?.peaks

  useEffect(() => {
    const canvas = canvasRef.current!
    const g = canvas.getContext('2d')!
    const style = getComputedStyle(document.documentElement)
    const played = style.getPropertyValue(mode === 'dry' ? '--color-screen-dry' : '--color-screen-wet')
    let frame = 0
    let drawn = ''

    const draw = () => {
      frame = requestAnimationFrame(draw)
      const position = dragRef.current ?? getPlayer()?.position ?? 0
      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      const x = duration ? (position / duration) * width : 0
      const key = `${width}x${height}@${ratio}:${x.toFixed(1)}`
      if (key === drawn) return
      drawn = key

      const time = formatTime(position)
      if (timeRef.current) timeRef.current.textContent = time
      sliderRef.current?.setAttribute('aria-valuenow', position.toFixed(1))
      sliderRef.current?.setAttribute('aria-valuetext', time)

      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      g.setTransform(ratio, 0, 0, ratio, 0, 0)
      g.clearRect(0, 0, width, height)
      if (!peaks) return
      const bars = Math.floor(width / (BAR + GAP))
      for (let b = 0; b < bars; b++) {
        const from = Math.floor((b / bars) * peaks.length)
        const to = Math.max(from + 1, Math.floor(((b + 1) / bars) * peaks.length))
        let peak = 0
        for (let i = from; i < to; i++) peak = Math.max(peak, peaks[i])
        const h = Math.max(2, Math.min(1, peak) * (height - 8))
        const left = b * (BAR + GAP)
        g.fillStyle = left < x ? played : '#5b6862'
        g.fillRect(left, (height - h) / 2, BAR, h)
      }
      g.fillStyle = '#fff'
      g.fillRect(Math.min(width - 2, x), 0, 2, height)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [peaks, mode, duration])

  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect()
    return Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * duration
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const now = getPlayer()?.position ?? 0
    const target = { ArrowLeft: now - 5, ArrowRight: now + 5, Home: 0, End: duration }[event.key]
    if (target === undefined) return
    event.preventDefault()
    seek(target)
  }

  return (
    <div className="rounded-lg bg-screen p-3 text-white sm:p-4">
      <div
        ref={sliderRef}
        role="slider"
        tabIndex={0}
        aria-label="Vị trí phát"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={0}
        className="cursor-pointer touch-none rounded focus-visible:outline-white"
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          dragRef.current = at(e)
        }}
        onPointerMove={(e) => {
          if (dragRef.current !== null) dragRef.current = at(e)
        }}
        onPointerUp={(e) => {
          if (dragRef.current === null) return
          seek(at(e))
          dragRef.current = null
        }}
        onPointerCancel={() => {
          dragRef.current = null
        }}
      >
        <canvas ref={canvasRef} className="block h-28 w-full sm:h-36" />
      </div>
      <div className="mt-2 flex justify-between text-sm tabular-nums text-white/80">
        <span ref={timeRef}>0:00</span>
        <span>{formatTime(duration)}</span>
      </div>
    </div>
  )
}
