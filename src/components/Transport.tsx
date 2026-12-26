import type { AbMode } from '../audio/abPlayer'
import { useStudio } from '../store/useStudio'

const MODES: { id: AbMode; key: string; label: string; active: string }[] = [
  { id: 'dry', key: 'A', label: 'Bản gốc', active: 'bg-dry text-white' },
  { id: 'wet', key: 'B', label: 'Bản master', active: 'bg-wet text-white' },
]

export function Transport() {
  const { playing, mode, match, volume, togglePlay, setMode, setMatch, setVolume } = useStudio()
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <button
        type="button"
        onClick={() => void togglePlay()}
        aria-label={playing ? 'Tạm dừng' : 'Phát'}
        className="grid size-14 shrink-0 place-items-center rounded-full bg-ink text-white hover:bg-soft"
      >
        <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
          {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l14 8-14 8z" />}
        </svg>
      </button>

      <div role="group" aria-label="So sánh A/B" className="flex min-w-64 flex-1 rounded-lg border border-line bg-panel p-1">
        {MODES.map(({ id, key, label, active }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={`flex-1 rounded-md px-3 py-3 font-semibold whitespace-nowrap ${mode === id ? active : 'text-soft hover:text-ink'}`}
          >
            <span className="mr-2 font-extrabold">{key}</span>
            {label}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={match} onChange={(e) => setMatch(e.target.checked)} className="size-5 accent-ink" />
        Cân bằng độ lớn khi so sánh
      </label>

      <label className="flex w-40 items-center gap-3 text-sm whitespace-nowrap">
        Âm lượng
        <input
          type="range" min={0} max={1} step={0.01} value={volume} className="fader"
          onChange={(e) => setVolume(e.target.valueAsNumber)}
        />
      </label>
    </div>
  )
}
