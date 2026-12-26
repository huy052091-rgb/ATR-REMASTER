import { createMasteringChain, loadWorklets, measureChainLatency, type MasteringChain } from './dspChain'
import { dbToGain } from './kernels'
import { SignalTap } from './signalTap'
import type { MasterSettings } from './presets'

export type AbMode = 'dry' | 'wet'

export const CROSSFADE_S = 0.015
/** setTargetAtTime is 95% there after three time constants. */
const CROSSFADE_TC = CROSSFADE_S / 3
const SEEK_FADE_S = 0.005

/**
 * Gains that bring both versions to the same perceived loudness. The louder
 * one is turned down and nothing is turned up, so matching never clips.
 */
export function matchGains(dryLufs: number, wetLufs: number): { dry: number; wet: number } {
  if (!Number.isFinite(dryLufs) || !Number.isFinite(wetLufs)) return { dry: 1, wet: 1 }
  const level = Math.min(dryLufs, wetLufs)
  return { dry: dbToGain(level - dryLufs), wet: dbToGain(level - wetLufs) }
}

interface Voice {
  node: AudioBufferSourceNode
  fade: GainNode
}

/**
 * One source feeds both paths at all times, so switching is only a crossfade:
 * nothing restarts and nothing is processed on demand. The dry path is delayed
 * by the chain's measured latency, which keeps the two sample-aligned.
 */
export class AbPlayer {
  onEnded: () => void = () => {}
  private voice: Voice | null = null
  private startedAt = 0
  private offset = 0
  private mode: AbMode = 'wet'
  private match = true
  private loudness = { dry: -Infinity, wet: -Infinity }

  private constructor(
    private readonly ctx: AudioContext,
    private readonly buffer: AudioBuffer,
    private readonly chain: MasteringChain,
    private readonly bus: GainNode,
    private readonly dryGain: GainNode,
    private readonly wetGain: GainNode,
    private readonly volume: GainNode,
    private readonly latency: number,
    /** Live readings of both versions, taken before loudness matching. */
    readonly taps: Record<AbMode, SignalTap>,
  ) {}

  static async create(ctx: AudioContext, buffer: AudioBuffer, settings: MasterSettings, sourceLufs: number): Promise<AbPlayer> {
    const [latencyFrames] = await Promise.all([measureChainLatency(buffer.sampleRate), loadWorklets(ctx)])
    const latency = latencyFrames / buffer.sampleRate
    const chain = createMasteringChain(ctx, { settings, sourceLufs })
    const bus = new GainNode(ctx)
    const align = new DelayNode(ctx, {
      maxDelayTime: 1, delayTime: latency, channelCount: 2, channelCountMode: 'explicit',
    })
    const dryGain = new GainNode(ctx, { gain: 0 })
    const wetGain = new GainNode(ctx, { gain: 1 })
    const volume = new GainNode(ctx)
    bus.connect(align).connect(dryGain).connect(volume)
    bus.connect(chain.input)
    chain.output.connect(wetGain).connect(volume)
    volume.connect(ctx.destination)
    return new AbPlayer(ctx, buffer, chain, bus, dryGain, wetGain, volume, latency, {
      dry: new SignalTap(ctx, align), wet: new SignalTap(ctx, chain.output),
    })
  }

  get playing(): boolean {
    return this.voice !== null
  }

  get duration(): number {
    return this.buffer.duration
  }

  get position(): number {
    if (!this.voice) return this.offset
    const heard = this.offset + this.ctx.currentTime - this.startedAt - this.latency
    return Math.min(this.duration, Math.max(this.offset, heard))
  }

  /** Playback gain of each version, from loudness matching. */
  get levels(): Record<AbMode, number> {
    return this.match ? matchGains(this.loudness.dry, this.loudness.wet) : { dry: 1, wet: 1 }
  }

  async play(): Promise<void> {
    if (this.voice) return
    await this.ctx.resume()
    if (!this.voice) this.start()
  }

  pause(): void {
    if (!this.voice) return
    this.offset = this.position
    this.stopVoice()
  }

  seek(seconds: number): void {
    const wasPlaying = this.playing
    this.stopVoice()
    this.offset = Math.min(Math.max(0, seconds), Math.max(0, this.duration - 0.01))
    if (wasPlaying) this.start()
  }

  setMode(mode: AbMode): void {
    this.mode = mode
    this.applyGains()
  }

  setLoudnessMatch(match: boolean): void {
    this.match = match
    this.applyGains()
  }

  setMaster(dryLufs: number, master: { lufs: number; makeupDb: number; ceilingDb: number }): void {
    this.loudness = { dry: dryLufs, wet: master.lufs }
    this.chain.setLimiter(master.makeupDb, master.ceilingDb)
    this.applyGains()
  }

  setSettings(settings: MasterSettings): void {
    this.chain.update(settings)
  }

  setVolume(value: number): void {
    this.volume.gain.setTargetAtTime(value * value, this.ctx.currentTime, CROSSFADE_TC)
  }

  onReduction(listener: (kind: 'deEss' | 'limiter', db: number) => void): void {
    this.chain.onReduction(listener)
  }

  async dispose(): Promise<void> {
    this.stopVoice()
    if (this.ctx.state !== 'closed') await this.ctx.close()
  }

  private applyGains(): void {
    const level = this.levels
    const now = this.ctx.currentTime
    // The two versions are nearly identical signals, so an equal-gain fade
    // (the two curves always add up to one) holds the level steady.
    this.dryGain.gain.setTargetAtTime(this.mode === 'dry' ? level.dry : 0, now, CROSSFADE_TC)
    this.wetGain.gain.setTargetAtTime(this.mode === 'wet' ? level.wet : 0, now, CROSSFADE_TC)
  }

  private start(): void {
    const now = this.ctx.currentTime
    const node = new AudioBufferSourceNode(this.ctx, { buffer: this.buffer })
    const fade = new GainNode(this.ctx, { gain: 0 })
    fade.gain.setValueAtTime(0, now)
    fade.gain.linearRampToValueAtTime(1, now + SEEK_FADE_S)
    node.connect(fade).connect(this.bus)
    const voice = { node, fade }
    node.onended = () => {
      fade.disconnect()
      if (this.voice !== voice) return
      this.voice = null
      this.offset = 0
      this.onEnded()
    }
    node.start(now, this.offset)
    this.startedAt = now
    this.voice = voice
  }

  private stopVoice(): void {
    if (!this.voice) return
    const { node, fade } = this.voice
    this.voice = null
    const now = this.ctx.currentTime
    fade.gain.cancelScheduledValues(now)
    fade.gain.setTargetAtTime(0, now, SEEK_FADE_S / 3)
    node.stop(now + SEEK_FADE_S * 3)
  }
}
