import { useI18n } from '../i18n/useLanguage'
import { useStudio } from '../store/useStudio'
import { Sliders } from './Controls'
import { Diagnosis } from './Diagnosis'
import { MeterRack } from './MeterRack'
import { Presets } from './Presets'
import { Spectrum } from './Spectrum'
import { Transport } from './Transport'
import { Waveform } from './Waveform'

export function SingleView({ dragging, onPick }: { dragging: boolean; onPick(): void }) {
  const { t, formatNumber } = useI18n()
  const { status, fileName, sampleRate, diagnosis } = useStudio()
  return (
    <main className="flex flex-1 flex-col gap-3 lg:gap-2.5">
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
        <section aria-label={t.waveform} className="glass flex min-h-48 min-w-0 flex-col p-3 lg:min-h-24">
          {status === 'ready' ? (
            <>
              <p className="mb-2 flex justify-between gap-4 text-sm">
                <span className="truncate font-semibold" title={fileName}>{fileName}</span>
                <span className="num whitespace-nowrap text-zinc-400">{formatNumber(sampleRate / 1000)} kHz</span>
              </p>
              <div className="relative flex-1"><Waveform /></div>
            </>
          ) : (
            <button
              type="button" onClick={onPick} disabled={status === 'loading'}
              className={`flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center ${dragging ? 'border-wet bg-wet/10' : 'border-zinc-700 enabled:hover:border-zinc-400'}`}
            >
              {status === 'loading' ? (
                <span role="status" className="max-w-full truncate font-semibold">{t.analysing(fileName)}</span>
              ) : (
                <>
                  <span className="text-2xl font-bold tracking-tight">{t.dropSong}</span>
                  <span className="max-w-lg text-sm text-pretty text-zinc-400">
                    {t.dropSongHint}
                  </span>
                </>
              )}
            </button>
          )}
        </section>
        <section aria-label={t.spectrum} className="glass flex min-h-48 min-w-0 flex-col p-3 lg:min-h-24">
          <p className="mb-2 flex flex-wrap gap-x-4 text-xs" aria-hidden="true">
            <span className="text-amber-400">{t.original}</span>
            <span className="text-cyan-400">{t.master}</span>
            <span className="text-zinc-300">- - {t.eqCurve}</span>
          </p>
          <div className="relative flex-1"><Spectrum /></div>
        </section>
      </div>
      {status === 'ready' && diagnosis && <Diagnosis result={diagnosis} />}
      <Transport />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,65fr)_minmax(0,35fr)]">
        <div className="flex min-w-0 flex-col gap-3 lg:gap-2">
          <Presets />
          <Sliders />
        </div>
        <MeterRack />
      </div>
    </main>
  )
}
