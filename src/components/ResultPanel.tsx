import { formatLevel } from '../format'
import { useStudio } from '../store/useStudio'
import { ReductionMeters } from './Controls'
import { FormatPicker } from './FormatPicker'

export function ResultPanel() {
  const { dry, wet, measuring, exporting, exported, settings, format, sampleRate, exportSong } = useStudio()
  const short = !measuring && wet !== null && settings.targetLufs - wet.lufs > 0.3
  return (
    <aside className="space-y-5 rounded-lg bg-panel p-4 sm:p-5">
      <table className="w-full text-right tabular-nums">
        <thead className="text-sm">
          <tr>
            <td />
            <th scope="col" className="font-semibold text-dry">Gốc</th>
            <th scope="col" className="font-semibold text-wet">Master</th>
          </tr>
        </thead>
        <tbody className={measuring ? '[&_td:last-child]:opacity-40' : ''}>
          <tr>
            <th scope="row" className="text-left text-sm font-normal">LUFS</th>
            <td className="text-2xl font-semibold">{dry && formatLevel(dry.lufs)}</td>
            <td className="text-2xl font-semibold">{wet && formatLevel(wet.lufs)}</td>
          </tr>
          <tr>
            <th scope="row" className="text-left text-sm font-normal">True peak, dBTP</th>
            <td>{dry && formatLevel(dry.truePeakDb)}</td>
            <td>{wet && formatLevel(wet.truePeakDb)}</td>
          </tr>
        </tbody>
      </table>
      <p role="status" className="min-h-5 text-sm text-soft">
        {measuring
          ? 'Đang đo lại độ lớn…'
          : short
            ? 'Bài có động lực lớn nên chưa chạm mức đích. Limiter dừng ở đây để tránh méo tiếng.'
            : ''}
      </p>
      <ReductionMeters />
      <FormatPicker disabled={exporting} />
      <button
        type="button"
        disabled={exporting}
        onClick={() => void exportSong()}
        className="w-full rounded-lg bg-ink px-4 py-4 font-semibold text-white hover:bg-soft disabled:opacity-60"
      >
        {exporting ? 'Đang xuất…' : `Xuất ${format === 'mp3' ? 'MP3' : 'WAV'}`}
      </button>
      <p role="status" className="text-sm text-soft">
        {exported
          ? `Đã xuất: ${formatLevel(exported.lufs)} LUFS, ${formatLevel(exported.truePeakDb)} dBTP.`
          : `Stereo, ${(sampleRate / 1000).toString().replace('.', ',')} kHz.`}
      </p>
    </aside>
  )
}
