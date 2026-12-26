import { CEILING_DBTP } from '../audio/presets'
import { formatLevel } from '../format'
import { getPlayer, reduction, useStudio } from '../store/useStudio'
import { CANVAS_FONT, COLORS, useCanvas, type Draw } from '../ui/canvas'

const SEGMENT = 4
const TOP = 18
const BOTTOM = 18
const HOLD_MS = 1200
/** Fall speed in full scales per second. Rises are instant. */
const FALL = 1.4

interface Meter {
  label: string
  min: number
  max: number
  color: string
  read(): number
  /** Lights up red from here. */
  redFrom?: number
  /** Fills from the top, as gain reduction does. */
  hanging?: boolean
}

interface Group {
  title: string
  ticks: number[]
  meters: Meter[]
}

const lufs = { min: -36, max: -3 }
const peak = { min: -30, max: 2, redFrom: CEILING_DBTP }
const cut = { min: 0, max: 12, hanging: true }

const GROUPS: Group[] = [
  {
    title: 'LUFS',
    ticks: [-6, -9, -14, -20, -30],
    meters: [
      { ...lufs, label: 'A', color: COLORS.dry, read: () => getPlayer()?.taps.dry.momentaryLufs() ?? -Infinity },
      { ...lufs, label: 'B', color: COLORS.wet, read: () => getPlayer()?.taps.wet.momentaryLufs() ?? -Infinity },
    ],
  },
  {
    title: 'dBTP',
    ticks: [0, -6, -12, -20],
    meters: [
      { ...peak, label: 'A', color: COLORS.dry, read: () => getPlayer()?.taps.dry.truePeakDb() ?? -Infinity },
      { ...peak, label: 'B', color: COLORS.wet, read: () => getPlayer()?.taps.wet.truePeakDb() ?? -Infinity },
    ],
  },
  {
    title: 'Giảm dB',
    ticks: [0, 3, 6, 9, 12],
    meters: [
      { ...cut, label: 'Chói', color: '#e879f9', read: () => reduction.deEss },
      { ...cut, label: 'Lim', color: COLORS.bright, read: () => reduction.limiter },
    ],
  },
]

function createDraw(): Draw {
  const state = GROUPS.flatMap(({ meters }) => meters.map(() => ({ level: 0, hold: 0, heldAt: 0 })))
  let last = performance.now()

  return (g, width, height) => {
    const now = performance.now()
    const fall = ((now - last) / 1000) * FALL
    last = now
    const playing = getPlayer()?.playing ?? false
    const span = height - TOP - BOTTOM
    const segments = Math.floor(span / SEGMENT)
    const groupWidth = width / GROUPS.length
    const bar = Math.min(22, groupWidth * 0.24)
    g.clearRect(0, 0, width, height)
    g.font = CANVAS_FONT

    let index = 0
    GROUPS.forEach(({ title, ticks, meters }, column) => {
      const left = column * groupWidth + (groupWidth - (30 + bar * 2 + 6)) / 2
      const { min, max, hanging } = meters[0]
      g.fillStyle = COLORS.text
      g.textAlign = 'center'
      g.fillText(title, left + 30 + bar + 3, 10)
      g.textAlign = 'right'
      for (const tick of ticks) {
        const ratio = (tick - min) / (max - min)
        const y = TOP + (hanging ? ratio : 1 - ratio) * span
        g.fillText(String(tick).replace('-', '−'), left + 22, Math.min(height - BOTTOM, y + 4))
      }

      meters.forEach((meter, m) => {
        const s = state[index++]
        const value = playing ? meter.read() : -Infinity
        const target = Math.max(0, Math.min(1, (value - min) / (max - min)))
        s.level = Math.max(target, s.level - fall)
        if (s.level >= s.hold || now - s.heldAt > HOLD_MS) {
          s.hold = s.level
          s.heldAt = now
        }
        const x = left + 30 + m * (bar + 6)
        const lit = Math.round(s.level * segments)
        const held = Math.round(s.hold * segments)
        const redFrom = meter.redFrom === undefined ? Infinity : Math.ceil(((meter.redFrom - min) / (max - min)) * segments)
        for (let i = 0; i < segments; i++) {
          const on = i < lit || (i === held - 1 && held > 0)
          g.globalAlpha = on ? 1 : 0.13
          g.fillStyle = i >= redFrom ? COLORS.peak : meter.color
          g.fillRect(x, hanging ? TOP + i * SEGMENT : height - BOTTOM - (i + 1) * SEGMENT, bar, SEGMENT - 1)
        }
        g.globalAlpha = 1
        g.fillStyle = COLORS.text
        g.textAlign = 'center'
        g.fillText(meter.label, x + bar / 2, height - 4)
      })
    })
  }
}

const draw = createDraw()

export function MeterRack() {
  const { dry, wet, measuring, settings, status, exported } = useStudio()
  const canvasRef = useCanvas(draw)
  const short = !measuring && wet !== null && settings.targetLufs - wet.lufs > 0.3
  const rows = [
    { name: 'Gốc', result: dry, color: 'text-amber-400', dim: false },
    { name: 'Master', result: wet, color: 'text-cyan-400', dim: measuring },
  ]
  return (
    <section aria-label="Đồng hồ đo" className="glass flex min-h-80 flex-col gap-2 px-4 py-3 lg:min-h-0">
      <table className="w-full text-sm">
        <thead className="sr-only">
          <tr><th>Bản</th><th>Độ lớn cả bài</th><th>True peak</th></tr>
        </thead>
        <tbody>
          {rows.map(({ name, result, color, dim }) => (
            <tr key={name} className={dim ? 'opacity-50' : ''}>
              <th scope="row" className={`text-left font-semibold ${color}`}>{name}</th>
              <td className="num text-right whitespace-nowrap">
                <span className="text-xl font-semibold">{result ? formatLevel(result.lufs) : '–'}</span>
                <span className="text-xs text-zinc-400"> LUFS</span>
              </td>
              <td className="num text-right whitespace-nowrap">
                <span className={`text-xl font-semibold ${result && result.truePeakDb > CEILING_DBTP ? 'text-red-400' : ''}`}>
                  {result ? formatLevel(result.truePeakDb) : '–'}
                </span>
                <span className="text-xs text-zinc-400"> dBTP</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="relative min-h-40 flex-1 lg:min-h-0">
        <canvas
          ref={canvasRef} role="img" className="absolute inset-0 block size-full"
          aria-label="Đồng hồ LED: độ lớn tức thời, true peak, mức giảm chói và mức nén của limiter"
        />
      </div>
      <p role="status" className="min-h-4 text-xs text-zinc-400">
        {status === 'ready' && measuring
          ? 'Đang đo lại độ lớn…'
          : exported
            ? <>Đã xuất: <span className="num">{formatLevel(exported.lufs)} LUFS, {formatLevel(exported.truePeakDb)} dBTP</span></>
            : short
              ? 'Chưa chạm độ lớn đích: limiter dừng ở đây để tránh méo tiếng.'
              : ''}
      </p>
    </section>
  )
}
