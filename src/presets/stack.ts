import { LIMITS, type MasterSettings } from '../audio/presets'

/** Share of a preset's settings that counts, by its place in the stack: all, 1/2, 1/3 and so on. */
export const layerWeight = (index: number) => 1 / (index + 1)

/** Strengths rather than gains. Two of 50% make 75%, so a stack does not run into 100% at once. */
const STRENGTHS: readonly (keyof MasterSettings)[] = ['deEss', 'warmth', 'humanizeVocal']

/**
 * Combines presets. The first is the base and alone decides the loudness target.
 * Each layer adds a shrinking share of its settings, which are all measured from
 * zero (no change), and every result stays within its slider's range.
 */
export function stackSettings([base, ...layers]: readonly [MasterSettings, ...MasterSettings[]]): MasterSettings {
  const result = { ...base }
  for (const key of Object.keys(LIMITS) as (keyof MasterSettings)[]) {
    if (key === 'targetLufs' || layers.length === 0) continue
    const { min, max, step } = LIMITS[key]
    const strength = STRENGTHS.includes(key)
    const sum = layers.reduce((total, layer, i) => {
      const added = layer[key] * layerWeight(i + 1)
      return total + (strength ? added * (1 - total / max) : added)
    }, base[key])
    const steps = Math.round(1 / step)
    // Adding zero turns a rounded −0 into 0.
    result[key] = Math.min(max, Math.max(min, Math.round(sum * steps) / steps)) + 0
  }
  return result
}
