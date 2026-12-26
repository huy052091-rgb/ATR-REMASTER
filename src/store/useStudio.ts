import { create } from 'zustand'
import { AbPlayer, type AbMode } from '../audio/abPlayer'
import { analyseBuffer, calibrate, type AnalysisResult } from '../audio/analysis'
import { sniffSampleRate } from '../audio/decode'
import { PRESETS, type MasterSettings, type PresetId } from '../audio/presets'
import { exportMaster } from '../audio/wavExport'

const RECALIBRATE_DELAY_MS = 350
const MAX_MINUTES = 15

export type Status = 'empty' | 'loading' | 'ready'

interface StudioState {
  status: Status
  error: string | null
  fileName: string
  duration: number
  sampleRate: number
  playing: boolean
  mode: AbMode
  match: boolean
  volume: number
  presetId: PresetId
  settings: MasterSettings
  dry: AnalysisResult | null
  wet: AnalysisResult | null
  measuring: boolean
  exporting: boolean
  exported: AnalysisResult | null
  loadFile(file: File): Promise<void>
  togglePlay(): Promise<void>
  seek(seconds: number): void
  setMode(mode: AbMode): void
  setMatch(match: boolean): void
  setVolume(volume: number): void
  choosePreset(id: PresetId): void
  changeSetting(key: keyof MasterSettings, value: number): void
  exportWav(): Promise<void>
}

// Audio objects stay outside the store: they are mutable and never rendered.
let player: AbPlayer | null = null
let source: AudioBuffer | null = null
let loadToken = 0
let measureToken = 0
let measureTimer: ReturnType<typeof setTimeout> | undefined

export const getPlayer = () => player

const presetById = (id: PresetId) => PRESETS.find((p) => p.id === id)!

export const useStudio = create<StudioState>()((set, get) => {
  async function measure(): Promise<void> {
    const token = ++measureToken
    const { dry, settings } = get()
    if (!source || !dry) return
    set({ measuring: true })
    try {
      const wet = await calibrate(source, settings, dry.lufs)
      if (token !== measureToken) return
      player?.setLoudness(dry.lufs, wet.lufs, wet.makeupDb)
      set({ wet, measuring: false })
    } catch (cause) {
      console.error(cause)
      if (token === measureToken) set({ measuring: false, error: 'Không đo được độ lớn của bản master. Hãy tải lại trang rồi thử lại.' })
    }
  }

  function applySettings(settings: MasterSettings, delay: number): void {
    player?.setSettings(settings)
    measureToken++ // results still on their way belong to the old settings
    set({ settings, exported: null, error: null, measuring: source !== null })
    clearTimeout(measureTimer)
    measureTimer = setTimeout(() => void measure(), delay)
  }

  return {
    status: 'empty',
    error: null,
    fileName: '',
    duration: 0,
    sampleRate: 0,
    playing: false,
    mode: 'wet',
    match: true,
    volume: 0.9,
    presetId: 'vpop',
    settings: presetById('vpop').settings,
    dry: null,
    wet: null,
    measuring: false,
    exporting: false,
    exported: null,

    async loadFile(file) {
      if (get().exporting) return
      const token = ++loadToken
      measureToken++
      clearTimeout(measureTimer)
      void player?.dispose()
      player = null
      source = null
      set({
        status: 'loading', error: null, fileName: file.name, playing: false, dry: null, wet: null,
        measuring: false, exported: null, duration: 0,
      })

      let ctx: AudioContext | undefined
      try {
        const data = await file.arrayBuffer()
        ctx = new AudioContext({ sampleRate: sniffSampleRate(data), latencyHint: 'interactive' })
        let buffer: AudioBuffer
        try {
          buffer = await ctx.decodeAudioData(data)
        } catch {
          throw new UserError('Trình duyệt không đọc được file này. Hãy dùng WAV hoặc MP3 tải từ Suno.')
        }
        if (buffer.duration < 0.5) throw new UserError('File quá ngắn. Cần ít nhất nửa giây âm thanh.')
        if (buffer.duration > MAX_MINUTES * 60) throw new UserError(`File dài hơn ${MAX_MINUTES} phút. Hãy cắt ngắn trước khi tải lên.`)

        const dry = await analyseBuffer(buffer)
        if (!Number.isFinite(dry.lufs)) throw new UserError('File này gần như im lặng nên không có gì để master.')
        const { settings, mode, match, volume } = get()
        const next = await AbPlayer.create(ctx, buffer, settings, dry.lufs)
        if (token !== loadToken) return void next.dispose()

        next.setMode(mode)
        next.setLoudnessMatch(match)
        next.setVolume(volume)
        next.setSettings(get().settings)
        next.onEnded = () => set({ playing: false })
        player = next
        source = buffer
        set({ dry, duration: buffer.duration, sampleRate: buffer.sampleRate })
        await measure()
        if (token === loadToken) set({ status: 'ready' })
      } catch (cause) {
        if (ctx && ctx.state !== 'closed') void ctx.close()
        if (token !== loadToken) return
        if (!(cause instanceof UserError)) console.error(cause)
        set({
          status: 'empty',
          error: cause instanceof UserError ? cause.message : 'Không mở được bài này. Hãy tải lại trang hoặc thử trình duyệt mới hơn.',
        })
      }
    },

    async togglePlay() {
      if (!player || get().status !== 'ready') return
      if (player.playing) player.pause()
      else await player.play()
      set({ playing: player?.playing ?? false })
    },

    seek(seconds) {
      player?.seek(seconds)
    },

    setMode(mode) {
      player?.setMode(mode)
      set({ mode })
    },

    setMatch(match) {
      player?.setLoudnessMatch(match)
      set({ match })
    },

    setVolume(volume) {
      player?.setVolume(volume)
      set({ volume })
    },

    choosePreset(id) {
      set({ presetId: id })
      applySettings(presetById(id).settings, 0)
    },

    changeSetting(key, value) {
      applySettings({ ...get().settings, [key]: value }, RECALIBRATE_DELAY_MS)
    },

    async exportWav() {
      const { dry, settings, fileName, presetId, exporting, status } = get()
      if (!source || !dry || exporting || status !== 'ready') return
      set({ exporting: true, error: null, exported: null })
      try {
        const { blob, measured } = await exportMaster(source, settings, dry.lufs)
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${fileName.replace(/\.[^.]+$/, '')} - remaster ${presetId}.wav`
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
        set({ exporting: false, exported: get().settings === settings ? measured : null })
      } catch (cause) {
        console.error(cause)
        set({ exporting: false, error: 'Xuất file thất bại, thường do máy hết bộ nhớ. Hãy đóng bớt tab rồi thử lại.' })
      }
    },
  }
})

/** An error whose message is written for the listener. */
class UserError extends Error {}
