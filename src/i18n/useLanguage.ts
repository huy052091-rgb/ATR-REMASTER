import { create } from 'zustand'
import { createFormat } from '../format'
import { translations, type Language } from './translations'

const STORAGE_KEY = 'atr-language'

/** English unless the visitor has chosen otherwise. Storage can be blocked, which must not stop the app. */
export function savedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'vi' ? 'vi' : 'en'
  } catch {
    return 'en'
  }
}

interface LanguageState {
  language: Language
  setLanguage(language: Language): void
}

export const useLanguage = create<LanguageState>()((set) => ({
  language: savedLanguage(),
  setLanguage(language) {
    set({ language })
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // The choice still holds until the page is closed.
    }
  },
}))

const formats = { en: createFormat('en'), vi: createFormat('vi') }

/** Text and number formats in the current language. */
export function useI18n() {
  const language = useLanguage((s) => s.language)
  return { language, t: translations[language], ...formats[language] }
}
