import { useStudio } from '../store/useStudio'
import { Presets, Sliders } from './Controls'
import { MeterRack } from './MeterRack'
import { Spectrum } from './Spectrum'
import { Transport } from './Transport'
import { Waveform } from './Waveform'

export function SingleView({ dragging, onPick }: { dragging: boolean; onPick(): void }) {
  const { status, fileName, sampleRate } = useStudio()
  return (
    <main className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[65fr_35fr]">
        <section aria-label="Sóng nhạc" className="glass flex min-h-48 min-w-0 flex-col p-3 lg:min-h-36">
          {status === 'ready' ? (
            <>
              <p className="mb-2 flex justify-between gap-4 text-sm">
                <span className="truncate font-semibold" title={fileName}>{fileName}</span>
                <span className="num whitespace-nowrap text-zinc-400">{(sampleRate / 1000).toString().replace('.', ',')} kHz</span>
              </p>
              <div className="relative flex-1"><Waveform /></div>
            </>
          ) : (
            <button
              type="button" onClick={onPick} disabled={status === 'loading'}
              className={`flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center ${dragging ? 'border-wet bg-wet/10' : 'border-zinc-700 enabled:hover:border-zinc-400'}`}
            >
              {status === 'loading' ? (
                <span role="status" className="max-w-full truncate font-semibold">Đang phân tích {fileName}…</span>
              ) : (
                <>
                  <span className="text-2xl font-bold tracking-tight">Thả bài Suno vào đây</span>
                  <span className="max-w-lg text-sm text-pretty text-zinc-400">
                    WAV, MP3, FLAC hoặc M4A. Thả nhiều bài để master hàng loạt. File được xử lý ngay trong trình duyệt và không rời khỏi máy của bạn.
                  </span>
                </>
              )}
            </button>
          )}
        </section>
        <section aria-label="Phổ tần số" className="glass flex min-h-48 min-w-0 flex-col p-3 lg:min-h-36">
          <p className="mb-2 flex flex-wrap gap-x-4 text-xs" aria-hidden="true">
            <span className="text-amber-400">Gốc</span>
            <span className="text-cyan-400">Master</span>
            <span className="text-zinc-300">- - Đường EQ</span>
          </p>
          <div className="relative flex-1"><Spectrum /></div>
        </section>
      </div>
      <Transport />
      <div className="grid gap-3 lg:grid-cols-[65fr_35fr]">
        <div className="flex min-w-0 flex-col gap-3">
          <Presets />
          <Sliders />
        </div>
        <MeterRack />
      </div>
    </main>
  )
}
