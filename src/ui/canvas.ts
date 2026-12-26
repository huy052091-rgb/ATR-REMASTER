import { useEffect, useRef, type RefObject } from 'react'

/** Same values as the theme in index.css, for canvas drawing. */
export const COLORS = {
  wet: '#06b6d4',
  dry: '#f59e0b',
  peak: '#ef4444',
  idle: '#3f3f46',
  text: '#a1a1aa',
  bright: '#fafafa',
  grid: 'rgba(161, 161, 170, 0.13)',
}
export const CANVAS_FONT = "11px 'JetBrains Mono', monospace"

export type Draw = (g: CanvasRenderingContext2D, width: number, height: number, resized: boolean) => void

/** Runs `draw` once per display frame, in CSS pixels, keeping the canvas as sharp as the screen. */
export function useCanvas(draw: Draw): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const g = canvas.getContext('2d')!
    let first = true
    let frame = requestAnimationFrame(function tick() {
      frame = requestAnimationFrame(tick)
      const ratio = window.devicePixelRatio || 1
      const { clientWidth: width, clientHeight: height } = canvas
      if (width === 0 || height === 0) return
      const pixelWidth = Math.round(width * ratio)
      const pixelHeight = Math.round(height * ratio)
      const resized = first || canvas.width !== pixelWidth || canvas.height !== pixelHeight
      if (resized) {
        canvas.width = pixelWidth
        canvas.height = pixelHeight
        g.setTransform(ratio, 0, 0, ratio, 0, 0)
        first = false
      }
      draw(g, width, height, resized)
    })
    return () => cancelAnimationFrame(frame)
  }, [draw])
  return ref
}
