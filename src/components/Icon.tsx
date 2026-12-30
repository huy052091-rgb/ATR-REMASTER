const PATHS = {
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  speech: 'M4 5h16v11h-9l-4.5 4v-4H4zM8.5 9v3M12 8v5M15.5 9.5v2',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10zM16 4v4M14 6h4',
  bolt: 'M13 3L5 13.5h6L10.5 21 19 10h-6.5z',
  folder: 'M3.5 6h6l2 2.5h9V19h-17zM12 11.5v4.5M9.75 13.75h4.5',
  download: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4.5 20h15',
  upload: 'M12 15.5V4.5M7.5 9L12 4.5 16.5 9M4.5 20h15',
  trash: 'M4.5 6.5h15M9 6.5V4h6v2.5M6.5 6.5l1 13.5h9l1-13.5M10.5 10v6.5M13.5 10v6.5',
  reset: 'M5 5v5h5M5.5 10A7.5 7.5 0 1 1 5 14.5',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.5 1.55A3.75 3.75 0 0 1 17.25 18.5zM12 16v-5M9.75 13L12 10.75 14.25 13',
  gear: 'M10.3 5.6L10.6 3.1L13.4 3.1L13.7 5.6L15.3 6.3L17.3 4.7L19.3 6.7L17.7 8.7L18.4 10.3L20.9 10.6L20.9 13.4L18.4 13.7L17.7 15.3L19.3 17.3L17.3 19.3L15.3 17.7L13.7 18.4L13.4 20.9L10.6 20.9L10.3 18.4L8.7 17.7L6.7 19.3L4.7 17.3L6.3 15.3L5.6 13.7L3.1 13.4L3.1 10.6L5.6 10.3L6.3 8.7L4.7 6.7L6.7 4.7L8.7 6.3zM12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  chevron: 'M7 10l5 5 5-5',
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
}

export type IconName = keyof typeof PATHS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
