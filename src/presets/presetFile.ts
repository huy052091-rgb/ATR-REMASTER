import { LIMITS, type MasterSettings } from '../audio/presets'
import { UserError } from '../errors'
import type { Language } from '../i18n/translations'

/** A preset from a file. Names and hints come in English, with Vietnamese when the file has it. */
export interface CustomPreset {
  id: string
  name: string
  nameVi?: string
  hint?: string
  hintVi?: string
  settings: MasterSettings
}

const FORMAT_VERSION = 1
/** Settings added after the first preset files were sold, with the value those files stand for. */
const ADDED_LATER: Partial<MasterSettings> = { humanizeVocal: 0 }
const MAX_FILE_BYTES = 1_000_000
const MAX_PRESETS = 100
export const MAX_NAME_LENGTH = 60
const MAX_HINT_LENGTH = 200

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown, limit: number) =>
  typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined

function readSettings(value: unknown): MasterSettings {
  if (!isObject(value)) throw new UserError('presetValues')
  return Object.fromEntries(
    Object.entries(LIMITS).map(([key, { min, max }]) => {
      const setting = value[key] ?? ADDED_LATER[key as keyof MasterSettings]
      if (typeof setting !== 'number' || !(setting >= min && setting <= max)) throw new UserError('presetValues')
      return [key, setting]
    }),
  ) as unknown as MasterSettings
}

function readPreset(value: unknown): CustomPreset {
  if (!isObject(value)) throw new UserError('presetFormat')
  const id = text(value.id, MAX_NAME_LENGTH)
  const name = text(value.name, MAX_NAME_LENGTH)
  if (!id || !name) throw new UserError('presetFormat')
  return {
    id, name,
    nameVi: text(value.nameVi, MAX_NAME_LENGTH),
    hint: text(value.hint, MAX_HINT_LENGTH),
    hintVi: text(value.hintVi, MAX_HINT_LENGTH),
    settings: readSettings(value.settings),
  }
}

/** Reads a preset file as a whole: one bad preset refuses all of them, so nothing goes missing unnoticed. */
export function parsePresets(json: string): CustomPreset[] {
  let file: unknown
  try {
    file = JSON.parse(json.replace(/^\uFEFF/, ''))
  } catch {
    throw new UserError('presetFormat')
  }
  if (!isObject(file) || file.formatVersion !== FORMAT_VERSION || !Array.isArray(file.presets)) throw new UserError('presetFormat')
  if (file.presets.length === 0 || file.presets.length > MAX_PRESETS) throw new UserError('presetFormat')
  return mergePresets([], file.presets.map(readPreset))
}

export async function readPresetFile(file: File): Promise<CustomPreset[]> {
  if (file.size > MAX_FILE_BYTES) throw new UserError('presetFormat')
  return parsePresets(await file.text())
}

/** Adds presets to a list. One with a known id takes the place of the old one. */
export function mergePresets(current: readonly CustomPreset[], added: readonly CustomPreset[]): CustomPreset[] {
  const byId = new Map(current.map((preset) => [preset.id, preset]))
  for (const preset of added) byId.set(preset.id, preset)
  return [...byId.values()]
}

export const serializePresets = (presets: readonly CustomPreset[]) =>
  `${JSON.stringify({ product: 'ATR-REMASTER', formatVersion: FORMAT_VERSION, presets }, null, 2)}\n`

/** An id and file name made from the preset's name, so saving the same name again updates that preset. */
export const slug = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'preset'

export const presetName = (preset: CustomPreset, language: Language) =>
  (language === 'vi' && preset.nameVi) || preset.name
export const presetHint = (preset: CustomPreset, language: Language) =>
  (language === 'vi' && preset.hintVi) || preset.hint
