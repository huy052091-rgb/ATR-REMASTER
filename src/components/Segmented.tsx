interface SegmentedProps<T extends string> {
  legend: string
  name: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange(value: T): void
  disabled?: boolean
  /** Keeps its natural width on phones. */
  compact?: boolean
}

export function Segmented<T extends string>({ legend, name, options, value, onChange, disabled, compact }: SegmentedProps<T>) {
  return (
    <fieldset disabled={disabled} className={`flex h-10 min-w-0 rounded-lg border border-zinc-800 bg-black/40 p-1 disabled:opacity-60 ${compact ? '' : 'max-sm:w-full'}`}>
      <legend className="sr-only">{legend}</legend>
      {options.map(({ id, label }) => (
        <label
          key={id}
          className={`relative flex flex-1 items-center justify-center rounded-md px-1.5 text-sm font-semibold max-[380px]:text-xs ${compact ? 'min-w-8' : 'sm:px-2.5 lg:max-[1360px]:px-2'} whitespace-nowrap has-focus-visible:outline-2 has-focus-visible:outline-wet ${value === id ? 'bg-zinc-700/80 text-white' : 'text-zinc-400 hover:text-zinc-100'}`}
        >
          <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
          {label}
        </label>
      ))}
    </fieldset>
  )
}
