import { create } from 'zustand'
import { PRESETS, type MasterSettings } from '../audio/presets'
import { mergePresets, parsePresets, serializePresets, type CustomPreset } from './presetFile'

const STORAGE_KEY = 'atr-presets'
// Files choose their own ids, which must not clash with the built-in ones.
const PREFIX = 'custom:'

export const customKey = (id: string) => PREFIX + id

function savedPresets(): CustomPreset[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? parsePresets(saved) : []
  } catch {
    return []
  }
}

interface PresetState {
  custom: CustomPreset[]
  add(presets: readonly CustomPreset[]): void
  remove(id: string): void
}

export const usePresets = create<PresetState>()((set, get) => {
  function save(custom: CustomPreset[]): void {
    set({ custom })
    try {
      if (custom.length === 0) localStorage.removeItem(STORAGE_KEY)
      else localStorage.setItem(STORAGE_KEY, serializePresets(custom))
    } catch {
      // The presets still work until the page is closed.
    }
  }
  return {
    custom: savedPresets(),
    add: (presets) => save(mergePresets(get().custom, presets)),
    remove: (id) => save(get().custom.filter((preset) => preset.id !== id)),
  }
})

/** Settings of a built-in or imported preset. A removed one falls back to the first built-in. */
export function settingsOf(key: string, custom: readonly CustomPreset[] = usePresets.getState().custom): MasterSettings {
  return (PRESETS.find(({ id }) => id === key) ?? custom.find(({ id }) => customKey(id) === key) ?? PRESETS[0]).settings
}
