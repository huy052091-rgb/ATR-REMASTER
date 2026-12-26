import { describe, expect, it } from 'vitest'
import { LIMITS, NEUTRAL_SETTINGS, PRESETS, type MasterSettings } from '../audio/presets'
import { stackSettings } from './stack'

const [vpop, folkrap, lofi, edm] = PRESETS.map((p) => p.settings)
const make = (settings: Partial<MasterSettings>): MasterSettings => ({ ...NEUTRAL_SETTINGS, ...settings })

describe('preset stacking', () => {
  it('leaves a single preset exactly as it is', () => {
    expect(stackSettings([vpop])).toEqual(vpop)
  })
  it('takes the loudness target from the base only', () => {
    expect(stackSettings([lofi, edm]).targetLufs).toBe(-16)
    expect(stackSettings([edm, lofi]).targetLufs).toBe(-9)
  })
  it('adds a half of the second preset and a third of the next', () => {
    const base = make({ presenceDb: 1, warmth: 0.2, humanizeVocal: 10 })
    const second = make({ presenceDb: 2, airDb: -3, humanizeVocal: 35 })
    const third = make({ presenceDb: 3, warmth: 0.3 })
    expect(stackSettings([base, second, third])).toEqual(
      make({ presenceDb: 3, airDb: -1.5, warmth: 0.28, humanizeVocal: 26 }))
  })
  it('builds strengths up without jumping to 100%', () => {
    const { deEss, warmth } = stackSettings([vpop, folkrap, lofi, edm])
    expect(deEss).toBeGreaterThan(vpop.deEss)
    expect(deEss).toBeLessThan(0.85)
    expect(warmth).toBeLessThan(0.6)
  })
  it('adds nothing for a neutral layer', () => {
    expect(stackSettings([folkrap, NEUTRAL_SETTINGS])).toEqual(folkrap)
  })
  it('stays within every slider, however many extreme presets are stacked', () => {
    for (const end of ['min', 'max'] as const) {
      const extreme = Object.fromEntries(Object.entries(LIMITS).map(([key, limit]) => [key, limit[end]])) as unknown as MasterSettings
      const stacked = stackSettings([extreme, ...Array<MasterSettings>(20).fill(extreme)])
      expect(stacked).toEqual(extreme)
    }
  })
})
