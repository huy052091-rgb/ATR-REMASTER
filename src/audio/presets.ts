export interface MasterSettings {
  /** Integrated loudness the master is driven to, in LUFS. */
  targetLufs: number
  /** Peaking gain at 300 Hz, in dB (negative clears mud). */
  mudDb: number
  /** Low shelf at 90 Hz, in dB. */
  lowDb: number
  /** Peaking gain at 3 kHz, in dB. */
  presenceDb: number
  /** High shelf at 12 kHz, in dB. */
  airDb: number
  /** De-esser strength, 0 to 1. */
  deEss: number
  /** Extra side level above 5 kHz, in dB. */
  widthDb: number
  /** Saturation mix, 0 to 1. */
  warmth: number
  /** Vocal smoothing strength, 0 to 100. 0 is off. */
  humanizeVocal: number
}

/** Range and step of every setting, for the sliders and for checking preset files. */
export const LIMITS: Record<keyof MasterSettings, { min: number; max: number; step: number }> = {
  targetLufs: { min: -18, max: -8, step: 0.5 },
  mudDb: { min: -6, max: 0, step: 0.1 },
  lowDb: { min: -6, max: 6, step: 0.1 },
  presenceDb: { min: -6, max: 6, step: 0.1 },
  airDb: { min: -6, max: 6, step: 0.1 },
  deEss: { min: 0, max: 1, step: 0.01 },
  widthDb: { min: 0, max: 6, step: 0.1 },
  warmth: { min: 0, max: 1, step: 0.01 },
  humanizeVocal: { min: 0, max: 100, step: 1 },
}

export type PresetId = 'vpop' | 'folkrap' | 'lofi' | 'edm'

export interface Preset {
  id: PresetId
  name: string
  settings: MasterSettings
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'vpop',
    name: 'V-Pop / Ballad',
    settings: { targetLufs: -14, mudDb: -2, lowDb: 0, presenceDb: 1, airDb: 1, deEss: 0.55, widthDb: 2, warmth: 0.25, humanizeVocal: 0 },
  },
  {
    id: 'folkrap',
    name: 'Folk-Rap / Comedy',
    settings: { targetLufs: -12, mudDb: -2, lowDb: 1, presenceDb: 1.5, airDb: 0.5, deEss: 0.5, widthDb: 1.5, warmth: 0.35, humanizeVocal: 0 },
  },
  {
    id: 'lofi',
    name: 'Lofi / Chill',
    settings: { targetLufs: -16, mudDb: -2, lowDb: 1.5, presenceDb: -1, airDb: -2, deEss: 0.7, widthDb: 1, warmth: 0.5, humanizeVocal: 0 },
  },
  {
    id: 'edm',
    name: 'EDM / Club',
    settings: { targetLufs: -9, mudDb: -2, lowDb: 2, presenceDb: 0.5, airDb: 1.5, deEss: 0.45, widthDb: 3, warmth: 0.3, humanizeVocal: 0 },
  },
]

export const sameSettings = (a: MasterSettings, b: MasterSettings) =>
  (Object.keys(a) as (keyof MasterSettings)[]).every((key) => a[key] === b[key])

export const NEUTRAL_SETTINGS: MasterSettings = {
  targetLufs: -14, mudDb: 0, lowDb: 0, presenceDb: 0, airDb: 0, deEss: 0, widthDb: 0, warmth: 0, humanizeVocal: 0,
}

export const CEILING_DBTP = -1
