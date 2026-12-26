import type { Diagnosis as Result } from '../audio/audioAnalyzer'
import { sameSettings, type MasterSettings } from '../audio/presets'
import { useI18n } from '../i18n/useLanguage'
import { useStudio } from '../store/useStudio'

const APPLIED = ['mudDb', 'deEss', 'warmth', 'widthDb'] as const satisfies (keyof MasterSettings)[]

function Finding({ name, value, good }: { name: string; value: string; good: boolean }) {
  return (
    <li className={`flex min-w-0 flex-col rounded-lg border px-2.5 py-1 leading-4 ${good ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-amber-500/50 bg-amber-500/10'}`}>
      <span className="text-[11px] whitespace-nowrap text-zinc-300">{name}</span>
      <span className={`text-xs font-semibold whitespace-nowrap ${good ? 'text-emerald-300' : 'text-amber-300'}`}>
        <span aria-hidden="true">{good ? '✓' : '!'}</span> {value}
      </span>
    </li>
  )
}

/** What the song needs in plain words, and one button that does it. */
export function Diagnosis({ result }: { result: Result }) {
  const { t, formatDb } = useI18n()
  const { settings, presetSettings, autoFixed, autoFix } = useStudio()
  const { mud, harsh, width, loudness, gapDb, recommendedParams } = result
  const applied = autoFixed && sameSettings(settings, presetSettings)

  const problems = [
    mud !== 'clean' && t.diagnosis.mudProblem[mud],
    harsh === 'harsh' && t.diagnosis.harshProblem,
    width !== 'good' && t.diagnosis.widthProblem[width],
  ].filter((text) => text !== false)
  const changes = APPLIED.filter((key) => recommendedParams[key] !== 0).map((key) => {
    const value = recommendedParams[key]
    return `${t[key]} ${key === 'deEss' || key === 'warmth' ? `${Math.round(value * 100)}%` : formatDb(value)}`
  })
  const summary = applied
    ? t.diagnosis.applied([...changes, `${t.targetLufs} −14 LUFS`].join(', '))
    : problems.length > 0
      ? t.diagnosis.found(problems)
      : loudness === 'good' ? t.diagnosis.allGood : t.diagnosis.onlyLoudness

  return (
    <section aria-labelledby="diagnosis-title" className="glass flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-2.5 lg:flex-nowrap lg:py-1.5">
      <div className="min-w-0 max-lg:basis-full lg:flex-1">
        <h2 id="diagnosis-title" className="text-sm leading-5 font-semibold">{t.diagnosis.title}{applied && <span className="font-normal text-zinc-400"> ({t.diagnosis.before})</span>}</h2>
        <p role="status" title={summary} className="text-xs leading-4 text-zinc-300 lg:line-clamp-2">{summary}</p>
      </div>
      <ul className="grid shrink-0 grid-cols-2 gap-1.5 max-sm:w-full sm:grid-cols-4">
        <Finding name={t.diagnosis.mud} value={t.diagnosis.mudLevel[mud]} good={mud === 'clean'} />
        <Finding name={t.diagnosis.harsh} value={t.diagnosis.harshLevel[harsh]} good={harsh === 'smooth'} />
        <Finding name={t.diagnosis.width} value={t.diagnosis.widthLevel[width]} good={width === 'good'} />
        <Finding name={t.diagnosis.loudness} value={t.diagnosis.loudnessLevel[loudness](formatDb(Math.abs(gapDb)).replace('+', ''))} good={loudness === 'good'} />
      </ul>
      <button
        type="button" onClick={() => void autoFix()}
        className={`h-10 shrink-0 rounded-lg px-4 text-sm font-semibold whitespace-nowrap max-sm:w-full max-[360px]:px-2 ${applied ? 'border border-wet/60 bg-wet/15 text-cyan-200' : 'bg-wet text-night shadow-[0_0_22px_rgb(6_182_212/0.4)] hover:bg-cyan-400'}`}
      >
        {applied ? t.diagnosis.fixed : t.diagnosis.fix}
      </button>
    </section>
  )
}
