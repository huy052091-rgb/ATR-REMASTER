import { useCallback, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { formatTime } from '../format'
import { useI18n } from '../i18n/useLanguage'
import { getPlayer, useStudio } from '../store/useStudio'
import { COLORS, useCanvas, type Draw } from '../ui/canvas'

const BAR = 2
const GAP = 1

/** The whole song drawn once; each frame only copies the played and unplayed parts of it. */
function renderBars(peaks: Float32Array, width: number, height: number, ratio: number, color: string, glow: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const g = canvas.getContext('2d')!
  g.scale(ratio, ratio)
  g.fillStyle = color
  if (glow) {
    g.shadowColor = color
    g.shadowBlur = 10 * ratio
  }
  const bars = Math.floor(width / (BAR + GAP))
  for (let b = 0; b < bars; b++) {
    const from = Math.floor((b / bars) * peaks.length)
    const to = Math.max(from + 1, Math.floor(((b + 1) / bars) * peaks.length))
    let peak = 0
    for (let i = from; i < to; i++) peak = Math.max(peak, peaks[i])
    const h = Math.max(2, Math.min(1, peak) * (height - 20))
    g.fillRect(b * (BAR + GAP), (height - h) / 2, BAR, h)
  }
  return canvas
}

export function Waveform() {
  const sliderRef = useRef<HTMLDivElement>(null)
  /** Position under the finger while dragging; the seek happens on release. */
  const dragRef = useRef<number | null>(null)
  const { t } = useI18n()
  const { mode, dry, wet, duration, seek } = useStudio()
  const peaks = (mode === 'dry' ? dry : (wet ?? dry))?.peaks

  const draw = useCallback<Draw>(
    (() => {
      let played: HTMLCanvasElement | null = null
      let rest: HTMLCanvasElement | null = null
      let lastX = -1
      return (g: CanvasRenderingContext2D, width: number, height: number, resized: boolean) => {
        const position = dragRef.current ?? getPlayer()?.position ?? 0
        const x = duration ? (position / duration) * width : 0
        if (!resized && played && Math.abs(x - lastX) < 0.2) return
        lastX = x
        sliderRef.current?.setAttribute('aria-valuenow', position.toFixed(1))
        sliderRef.current?.setAttribute('aria-valuetext', formatTime(position))
        if (!peaks) return g.clearRect(0, 0, width, height)
        const ratio = window.devicePixelRatio || 1
        if (resized || !played || !rest) {
          played = renderBars(peaks, width, height, ratio, COLORS[mode], true)
          rest = renderBars(peaks, width, height, ratio, COLORS.idle, false)
        }
        g.clearRect(0, 0, width, height)
        g.drawImage(rest, 0, 0, width, height)
        g.save()
        g.beginPath()
        g.rect(0, 0, x, height)
        g.clip()
        g.clearRect(0, 0, x, height)
        g.drawImage(played, 0, 0, width, height)
        g.restore()
        const light = g.createLinearGradient(x - 28, 0, x, 0)
        light.addColorStop(0, 'transparent')
        light.addColorStop(1, `${COLORS[mode]}55`)
        g.fillStyle = light
        g.fillRect(x - 28, 0, 28, height)
        g.fillStyle = COLORS.bright
        g.fillRect(Math.min(width - 1.5, x), 0, 1.5, height)
      }
    })(),
    [peaks, mode, duration],
  )
  const canvasRef = useCanvas(draw)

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
    <div
      ref={sliderRef}
      role="slider"
      tabIndex={0}
      aria-label={t.position}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={0}
      className="absolute inset-0 cursor-pointer touch-none rounded"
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
      <canvas ref={canvasRef} className="block size-full" />
    </div>
  )
}
