import { afterEach, describe, expect, it, vi } from 'vitest'
import { PRESETS } from '../audio/presets'
import { mergePresets, parsePresets, presetName, serializePresets, slug, type CustomPreset } from './presetFile'

const settings = PRESETS[3].settings
const preset: CustomPreset = { id: 'radio-pop', name: 'Radio Pop', nameVi: 'Pop phát thanh', settings }
const file = (presets: unknown, formatVersion: unknown = 1) => JSON.stringify({ formatVersion, presets })

describe('preset files', () => {
  it('reads back what it writes', () => {
    expect(parsePresets(serializePresets([preset]))).toEqual([preset])
  })
  it('ignores fields it does not know, and a byte order mark', () => {
    const json = file([{ ...preset, author: 'x', settings: { ...settings, ceiling: 0 } }])
    expect(parsePresets(`\uFEFF${json}`)).toEqual([preset])
  })
  it.each([
    ['not JSON', 'hello'],
    ['no presets', file([])],
    ['another version', file([preset], 2)],
    ['no name', file([{ ...preset, name: ' ' }])],
    ['a list at the top', '[]'],
  ])('refuses %s', (_, json) => {
    expect(() => parsePresets(json)).toThrow('presetFormat')
  })
  it.each([
    ['a missing number', { warmth: undefined }],
    ['a number as text', { warmth: '0.3' }],
    ['a number outside the slider', { targetLufs: -3 }],
  ])('refuses %s', (_, wrong) => {
    expect(() => parsePresets(file([preset, { ...preset, id: 'b', settings: { ...settings, ...wrong } }]))).toThrow('presetValues')
  })
  it('reads files made before the vocal control, with it off', () => {
    const { humanizeVocal: _, ...old } = settings
    expect(parsePresets(file([{ ...preset, settings: old }]))[0].settings).toEqual({ ...old, humanizeVocal: 0 })
  })
  it('keeps the vocal control and checks its range', () => {
    const withVocal = (humanizeVocal: unknown) => file([{ ...preset, settings: { ...settings, humanizeVocal } }])
    expect(parsePresets(withVocal(35))[0].settings.humanizeVocal).toBe(35)
    expect(() => parsePresets(withVocal(101))).toThrow('presetValues')
  })
  it('replaces a preset with the same id and keeps its place', () => {
    const other = { ...preset, id: 'other' }
    const update = { ...preset, name: 'New' }
    expect(mergePresets([preset, other], [update])).toEqual([update, other])
  })
  it('names presets in the language of the app', () => {
    expect(presetName(preset, 'vi')).toBe('Pop phát thanh')
    expect(presetName({ ...preset, nameVi: undefined }, 'vi')).toBe('Radio Pop')
  })
  it('makes plain file names', () => {
    expect(slug('Đêm Sài Gòn / Lofi!')).toBe('dem-sai-gon-lofi')
    expect(slug('!!!')).toBe('preset')
  })
})

describe('imported presets', () => {
  afterEach(() => vi.unstubAllGlobals())
  const load = async (saved: Map<string, string>) => {
    vi.resetModules()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => saved.set(k, v),
      removeItem: (k: string) => saved.delete(k),
    })
    return import('./usePresets')
  }
  it('are remembered until removed, and never hide a built-in one', async () => {
    const saved = new Map<string, string>()
    const clash = { ...preset, id: 'vpop' }
    ;(await load(saved)).usePresets.getState().add([clash])
    const { usePresets, settingsOf, customKey } = await load(saved)
    expect(usePresets.getState().custom).toEqual([clash])
    expect(settingsOf('vpop')).toEqual(PRESETS[0].settings)
    expect(settingsOf(customKey('vpop'))).toEqual(settings)
    usePresets.getState().remove('vpop')
    expect((await load(saved)).usePresets.getState().custom).toEqual([])
  })
  it('start empty when the saved copy is damaged', async () => {
    expect((await load(new Map([['atr-presets', '{']]))).usePresets.getState().custom).toEqual([])
  })
})
