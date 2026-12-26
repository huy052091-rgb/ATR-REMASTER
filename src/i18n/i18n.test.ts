import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFormat } from '../format'
import { translations } from './translations'

const flatten = (value: object, path = ''): [string, unknown][] =>
  Object.entries(value).flatMap(([key, item]) =>
    typeof item === 'object' ? flatten(item, `${path}${key}.`) : [[path + key, item] as [string, unknown]])

const load = async (storage: unknown) => {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return import('./useLanguage')
}
afterEach(() => vi.unstubAllGlobals())

describe('translations', () => {
  it('covers the same keys in both languages', () => {
    const keys = (language: 'en' | 'vi') => flatten(translations[language]).map(([key]) => key).sort()
    expect(keys('vi')).toEqual(keys('en'))
  })
  it('leaves no Vietnamese in the English text', () => {
    for (const [key, text] of flatten(translations.en)) expect(String(text), key).not.toMatch(/[À-ỹ]/)
  })
  it('uses the number style of each language', () => {
    expect(createFormat('en').formatDb(-2)).toBe('−2.0 dB')
    expect(createFormat('vi').formatDb(1.5)).toBe('+1,5 dB')
    expect(createFormat('vi').formatNumber(44.1)).toBe('44,1')
  })
})

describe('language choice', () => {
  it('starts in English, then remembers the choice', async () => {
    const saved = new Map<string, string>()
    const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) }
    const first = await load(storage)
    expect(first.useLanguage.getState().language).toBe('en')
    first.useLanguage.getState().setLanguage('vi')
    const second = await load(storage)
    expect(second.useLanguage.getState().language).toBe('vi')
  })
  it('still switches when storage is blocked', async () => {
    const blocked = () => { throw new Error('SecurityError') }
    const { useLanguage } = await load({ getItem: blocked, setItem: blocked })
    expect(useLanguage.getState().language).toBe('en')
    useLanguage.getState().setLanguage('vi')
    expect(useLanguage.getState().language).toBe('vi')
  })
})
