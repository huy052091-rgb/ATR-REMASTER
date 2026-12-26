import { useMemo } from 'react'
import type { AbMode, AbPlayer } from '../audio/abPlayer'
import { toneResponseDb } from '../audio/dspChain'
import { gainToDb } from '../audio/kernels'
import type { Translation } from '../i18n/translations'
import { useI18n } from '../i18n/useLanguage'
import { getPlayer, useStudio } from '../store/useStudio'
import { CANVAS_FONT, COLORS, useCanvas, type Draw } from '../ui/canvas'

const MIN_HZ = 25
const MAX_HZ = 20000
const TOP_DB = -12
const BOTTOM_DB = -84
/** Music falls about 4.5 dB per octave; tilting by that much makes a balanced mix look level. */
const TILT_DB = 4.5
const CURVE_RANGE_DB = 14
const CURVE_POINTS = 160
const AXIS = 18

const GRID = [[60, '60'], [250, '250'], [1000, '1k'], [4000, '4k'], [10000, '10k']] as const
const ZONES = [['bass', 25, 250], ['vocal', 250, 4000], ['treble', 4000, 20000]] as const

const ratioOf = (hz: number) => Math.log(hz / MIN_HZ) / Math.log(MAX_HZ / MIN_HZ)
const hzAt = (ratio: number) => MIN_HZ * (MAX_HZ / MIN_HZ) ** ratio

function createDraw(curve: Float32Array, t: Translation): Draw {
  let bins: Float32Array<ArrayBuffer> | null = null

  /** Traces one version's spectrum, level-matched the way it is heard. */
  const trace = (g: CanvasRenderingContext2D, player: AbPlayer, mode: AbMode, width: number, plot: number) => {
    const { spectrum } = player.taps[mode]
    if (bins?.length !== spectrum.frequencyBinCount) bins = new Float32Array(spectrum.frequencyBinCount)
    spectrum.getFloatFrequencyData(bins)
    const offset = gainToDb(player.levels[mode])
    const binHz = spectrum.context.sampleRate / spectrum.fftSize
    g.beginPath()
    for (let x = 0; x <= width; x += 2) {
      const hz = hzAt(x / width)
      const low = hz / binHz
      const high = Math.min(bins.length - 1, hzAt((x + 2) / width) / binHz)
      let db: number
      if (high - low < 1) {
        const i = Math.floor(low)
        db = bins[i] + (bins[Math.min(bins.length - 1, i + 1)] - bins[i]) * (low - i)
      } else {
        db = -Infinity
        for (let i = Math.floor(low); i <= high; i++) if (bins[i] > db) db = bins[i]
      }
      db += offset + TILT_DB * Math.log2(hz / 1000)
      const y = Math.max(0, Math.min(1, (TOP_DB - db) / (TOP_DB - BOTTOM_DB)))
      g.lineTo(x, Number.isFinite(y) ? y * plot : plot)
    }
  }

  return (g, width, height) => {
    const plot = height - AXIS
    g.clearRect(0, 0, width, height)
    g.font = CANVAS_FONT
    g.textAlign = 'center'
    g.lineWidth = 1
    for (const [hz, label] of GRID) {
      const x = Math.round(ratioOf(hz) * width) + 0.5
      g.strokeStyle = COLORS.grid
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, plot)
      g.stroke()
      g.fillStyle = COLORS.text
      g.fillText(label, x, height - 4)
    }

    const player = getPlayer()
    if (player) {
      trace(g, player, 'dry', width, plot)
      g.strokeStyle = COLORS.dry
      g.lineWidth = 1.25
      g.stroke()

      trace(g, player, 'wet', width, plot)
      g.strokeStyle = COLORS.wet
      g.lineWidth = 1.75
      g.stroke()
      g.lineTo(width, plot)
      g.lineTo(0, plot)
      const fill = g.createLinearGradient(0, 0, 0, plot)
      fill.addColorStop(0, `${COLORS.wet}66`)
      fill.addColorStop(1, `${COLORS.wet}0a`)
      g.fillStyle = fill
      g.fill()
    }

    g.beginPath()
    curve.forEach((db, i) => g.lineTo((i / (curve.length - 1)) * width, plot / 2 - (db / CURVE_RANGE_DB) * (plot / 2)))
    g.strokeStyle = COLORS.bright
    g.lineWidth = 1.5
    g.setLineDash([5, 4])
    g.stroke()
    g.setLineDash([])

    g.fillStyle = COLORS.text
    for (const [zone, from, to] of ZONES) g.fillText(t[zone], ((ratioOf(from) + ratioOf(to)) / 2) * width, 12)
  }
}

export function Spectrum() {
  const { t } = useI18n()
  const settings = useStudio((s) => s.settings)
  const draw = useMemo(() => {
    const frequencies = Float32Array.from({ length: CURVE_POINTS }, (_, i) => hzAt(i / (CURVE_POINTS - 1)))
    return createDraw(toneResponseDb(settings, frequencies, 48000), t)
  }, [settings, t])
  const canvasRef = useCanvas(draw)
  return (
    <canvas
      ref={canvasRef} role="img" className="absolute inset-0 block size-full"
      aria-label={t.spectrumHint}
    />
  )
}
