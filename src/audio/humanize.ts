/** Where the control lands when it is switched on. */
export const HUMANIZE_ON = 35

/**
 * Two overlapping cuts on the side signal. Together they lower it by 12 to 16 dB
 * from 350 Hz to 3 kHz at full strength, and by less than 2 dB at 8 kHz and above.
 */
export const FOCUS_BANDS = [
  { frequency: 600, Q: 0.5, fullDb: -15 },
  { frequency: 2400, Q: 1, fullDb: -12.5 },
] as const

const THROAT_DB = 1.2
const DEGLAZE_DB = -3.5
/** Share of the tube-shaped copy at full strength. */
const TUBE_MIX = 0.3
const TUBE_DRIVE = 1.2
/** Off-centre working point. It makes the curve lopsided, which is what adds even harmonics. */
const TUBE_BIAS = 0.25

/** What a strength of 0 to 100 sets in each part of the vocal stage. All zero at 0. */
export function humanizeAmounts(percent: number) {
  const amount = percent / 100
  return {
    /** Scale for `FOCUS_BANDS`. */
    focus: amount,
    throatDb: THROAT_DB * amount,
    deglazeDb: DEGLAZE_DB * amount,
    tubeMix: TUBE_MIX * amount,
  }
}

/** Soft lopsided saturation: silent at zero, unity gain for quiet signals. */
export function tubeShape(x: number): number {
  const rest = Math.tanh(TUBE_DRIVE * TUBE_BIAS)
  return (Math.tanh(TUBE_DRIVE * (x + TUBE_BIAS)) - rest) / (TUBE_DRIVE * (1 - rest * rest))
}
