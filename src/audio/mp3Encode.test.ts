import { expect, it } from 'vitest'
import { mp3SampleRate } from './master'
import { encodeMp3 } from './mp3Encode'

it('writes 320 kbps stereo frames at the source rate', () => {
  const tone = Float32Array.from({ length: 44100 }, (_, i) => 0.5 * Math.sin(i * 0.06))
  const parts = encodeMp3(tone, tone, 44100)
  const bytes = parts.flatMap((part) => [...part])
  expect(bytes[0]).toBe(0xff)
  expect(bytes[1] & 0xfe).toBe(0xfa) // MPEG-1 layer III
  expect(bytes[2] >> 4).toBe(14) // 320 kbps
  expect((bytes[2] >> 2) & 3).toBe(0) // 44.1 kHz
  expect(bytes.length / 40000).toBeCloseTo(1, 0)
})

it('keeps MP3 rates and maps the others to the nearest family', () => {
  expect([44100, 48000, 88200, 96000].map(mp3SampleRate)).toEqual([44100, 48000, 44100, 48000])
})
