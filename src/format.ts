import type { Language } from './i18n/translations'

export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Number formats with a real minus sign, and a decimal comma in Vietnamese. */
export function createFormat(language: Language) {
  const formatNumber = (value: number, digits?: number) => {
    const text = (digits === undefined ? String(value) : value.toFixed(digits)).replace('-', '−')
    return language === 'vi' ? text.replace('.', ',') : text
  }
  return {
    formatNumber,
    formatLevel: (value: number) => (Number.isFinite(value) ? formatNumber(value, 1) : '−∞'),
    formatDb: (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value, 1)} dB`,
  }
}
