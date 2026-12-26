import { describe, expect, it } from 'vitest'
import { sniffSampleRate } from './decode'
import { encodeWav } from './wavExporter'

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const zeros = (n: number) => new Array<number>(n).fill(0)
const sniff = (bytes: number[]) => sniffSampleRate(Uint8Array.from(bytes).buffer)

/** Stereo 24-bit STREAMINFO. */
const flac = (rate: number) => [
  ...ascii('fLaC'), 0x80, 0, 0, 34, 16, 0, 16, 0, ...zeros(6),
  (rate >> 12) & 255, (rate >> 4) & 255, ((rate & 15) << 4) | (1 << 1) | 1, 0x70, ...zeros(20),
]

const box = (type: string, ...content: number[][]) => {
  const body = content.flat()
  return [...u32(body.length + 8), ...ascii(type), ...body]
}
const track = (handler: string, entryRate: number, timescale: number) =>
  box('trak', box('mdia',
    box('mdhd', zeros(12), u32(timescale), zeros(8)),
    box('hdlr', zeros(8), ascii(handler), zeros(13)),
    box('minf', box('stbl', box('stsd', zeros(4), u32(1), box('mp4a', zeros(24), [entryRate >> 8, entryRate & 255, 0, 0])))),
  ))
const m4a = (...tracks: number[][]) => [...box('ftyp', ascii('M4A ')), ...box('mdat', zeros(50)), ...box('moov', ...tracks)]

describe('sniffSampleRate', () => {
  it.each([44100, 48000, 96000])('reads %i Hz from FLAC', (rate) => {
    expect(sniff(flac(rate))).toBe(rate)
  })
  it('reads FLAC behind an ID3 tag', () => {
    expect(sniff([...ascii('ID3'), 4, 0, 0, 0, 0, 1, 2, ...zeros(130), ...flac(44100)])).toBe(44100)
  })
  it.each([44100, 48000])('reads %i Hz from M4A with moov at the end', (rate) => {
    expect(sniff(m4a(track('soun', rate, rate)))).toBe(rate)
  })
  it('skips M4A tracks that are not audio', () => {
    expect(sniff(m4a(track('vide', 1234, 600), track('soun', 44100, 44100)))).toBe(44100)
  })
  it('uses the time scale for M4A rates that do not fit the sample entry', () => {
    expect(sniff(m4a(track('soun', 0, 96000)))).toBe(96000)
  })
  it('doubles the halved rate of HE-AAC', () => {
    expect(sniff(m4a(track('soun', 22050, 22050)))).toBe(44100)
  })
  it('reads WAV and MP3', () => {
    expect(sniffSampleRate(encodeWav(new Float32Array(1), new Float32Array(1), 44100, 24))).toBe(44100)
    expect(sniff([0xff, 0xfb, 0xe0, 0, ...zeros(20)])).toBe(44100)
    expect(sniff([0xff, 0xfb, 0xe4, 0, ...zeros(20)])).toBe(48000)
  })
  it('falls back to 48 kHz for unknown or cut-off files', () => {
    expect(sniff([])).toBe(48000)
    expect(sniff(ascii('fLaC'))).toBe(48000)
    expect(sniff(box('ftyp', ascii('M4A ')))).toBe(48000)
  })
})
