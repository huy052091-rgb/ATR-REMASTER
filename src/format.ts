export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Vietnamese number style: decimal comma, real minus sign. */
const localise = (value: number) => value.toFixed(1).replace('-', '−').replace('.', ',')

export const formatLevel = (value: number) => (Number.isFinite(value) ? localise(value) : '−∞')

export function formatDb(value: number): string {
  return `${value > 0 ? '+' : ''}${localise(value)} dB`
}
