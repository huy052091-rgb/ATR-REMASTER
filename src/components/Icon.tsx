const PATHS = {
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  speech: 'M4 5h16v11h-9l-4.5 4v-4H4zM8.5 9v3M12 8v5M15.5 9.5v2',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10zM16 4v4M14 6h4',
  bolt: 'M13 3L5 13.5h6L10.5 21 19 10h-6.5z',
  folder: 'M3.5 6h6l2 2.5h9V19h-17zM12 11.5v4.5M9.75 13.75h4.5',
  download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4.5 20h15',
  reset: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14.5',
  close: 'M6 6l12 12M18 6L6 18',
}

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
