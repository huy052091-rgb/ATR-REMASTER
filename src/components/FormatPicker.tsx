import type { ExportFormat } from '../audio/master'
import { useStudio } from '../store/useStudio'

const FORMATS: { id: ExportFormat; name: string; note: string }[] = [
  { id: 'wav24', name: 'WAV 24-bit', note: 'Chất lượng gốc' },
  { id: 'wav16', name: 'WAV 16-bit', note: 'Chuẩn CD' },
  { id: 'mp3', name: 'MP3 320kbps', note: 'Nhẹ, dễ gửi' },
]

export function FormatPicker({ disabled }: { disabled: boolean }) {
  const { format, setFormat } = useStudio()
  return (
    <fieldset disabled={disabled} className="disabled:opacity-60">
      <legend className="mb-2 text-sm font-semibold">Định dạng xuất</legend>
      <div className="grid gap-2">
        {FORMATS.map(({ id, name, note }) => (
          <label
            key={id}
            className={`flex justify-between gap-3 rounded-lg border-2 px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${format === id ? 'border-ink bg-white' : 'border-line hover:border-soft'}`}
          >
            <input type="radio" name="format" value={id} checked={format === id} onChange={() => setFormat(id)} className="sr-only" />
            <span className="font-semibold">{name}</span>
            <span className="text-soft">{note}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
