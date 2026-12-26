import { create } from 'zustand'
import { AbPlayer, type AbMode } from '../audio/abPlayer'
import { calibrate, renderPreLimiter, type AnalysisResult } from '../audio/analysis'
import { diagnose, type Diagnosis } from '../audio/audioAnalyzer'
import { decodeFile } from '../audio/decode'
import { analyseSource, exportMaster, masteredName, type ExportFormat, type Master } from '../audio/master'
import { PRESETS, type MasterSettings } from '../audio/presets'
import { downloadBlob } from '../download'
import { errorCode } from '../errors'
import type { ErrorCode } from '../i18n/translations'
import { stackSettings } from '../presets/stack'
import { settingsOf } from '../presets/usePresets'
import type { Upload } from './useDrive'
import { usePromo } from './usePromo'

const RECALIBRATE_DELAY_MS = 350

export type Status = 'empty' | 'loading' | 'ready'
export type View = 'single' | 'batch'

interface StudioState {
  view: View
  status: Status
  error: ErrorCode | null
  fileName: string
  duration: number
  sampleRate: number
  playing: boolean
  mode: AbMode
  match: boolean
  volume: number
  /**
   * Stacked presets, base first: built-in ids and keys of imported presets.
   * Empty until the listener picks one, which means the default preset.
   */
  presetIds: readonly string[]
  /** The settings come from this song's diagnosis instead of from presets. */
  autoFixed: boolean
  /** What the presets or the diagnosis give, before any slider is moved. */
  presetSettings: MasterSettings
  settings: MasterSettings
  format: ExportFormat
  dry: AnalysisResult | null
  diagnosis: Diagnosis | null
  wet: AnalysisResult | null
  measuring: boolean
  exporting: boolean
  exported: Master | null
  setView(view: View): void
  loadFile(file: File): Promise<void>
  togglePlay(): Promise<void>
  seek(seconds: number): void
  setMode(mode: AbMode): void
  setMatch(match: boolean): void
  setVolume(volume: number): void
  /** Adds a preset to the stack, or takes it out. */
  togglePreset(id: string): void
  /** Back to the default preset, dropping slider changes too. */
  resetPresets(): void
  /** Applies the stack again, after the presets in it have changed. */
  refreshPresets(): void
  /** Replaces all settings with those suggested for this song, and plays the result. */
  autoFix(): Promise<void>
  resetSetting(key: keyof MasterSettings): void
  changeSetting(key: keyof MasterSettings, value: number): void
  setFormat(format: ExportFormat): void
  /** The finished file in the chosen format, or null after showing what went wrong. */
  renderSong(): Promise<Upload | null>
  exportSong(): Promise<void>
  /** Puts the open song away and frees its memory. */
  close(): void
}

// Audio objects stay outside the store: they are mutable and never rendered.
let player: AbPlayer | null = null
let source: AudioBuffer | null = null
let loadToken = 0
let measureToken = 0
let measureTimer: ReturnType<typeof setTimeout> | undefined

export const getPlayer = () => player

/** Current gain reduction in dB. Read by the meters every frame, so it is kept out of the store. */
export const reduction = { deEss: 0, limiter: 0 }

export const useStudio = create<StudioState>()((set, get) => {
  async function measure(): Promise<void> {
    const token = ++measureToken
    const { dry, settings } = get()
    if (!source || !dry) return
    set({ measuring: true })
    try {
      const preLimiter = await renderPreLimiter(source, settings, dry.lufs)
      if (token !== measureToken) return
      const master = await calibrate(preLimiter, settings.targetLufs)
      if (token !== measureToken) return
      player?.setMaster(dry.lufs, master)
      const { lufs, truePeakDb, peaks } = master // the samples are not needed for playback
      set({ wet: { lufs, truePeakDb, peaks }, measuring: false })
    } catch (cause) {
      console.error(cause)
      if (token === measureToken) set({ measuring: false, error: 'measureFailed' })
    }
  }

  function applySettings(settings: MasterSettings, delay: number): void {
    player?.setSettings(settings)
    measureToken++ // results still on their way belong to the old settings
    set({ settings, exported: null, error: null, measuring: source !== null })
    clearTimeout(measureTimer)
    measureTimer = setTimeout(() => void measure(), delay)
  }

  function stackPresets(presetIds: readonly string[]): void {
    const [base = PRESETS[0].id, ...layers] = presetIds
    const presetSettings = stackSettings([settingsOf(base), ...layers.map((id) => settingsOf(id))])
    set({ presetIds, presetSettings, autoFixed: false })
    applySettings(presetSettings, 0)
  }

  return {
    view: 'single',
    status: 'empty',
    error: null,
    fileName: '',
    duration: 0,
    sampleRate: 0,
    playing: false,
    mode: 'wet',
    match: true,
    volume: 0.9,
    presetIds: [],
    autoFixed: false,
    presetSettings: PRESETS[0].settings,
    settings: PRESETS[0].settings,
    format: 'wav24',
    dry: null,
    diagnosis: null,
    wet: null,
    measuring: false,
    exporting: false,
    exported: null,

    setView(view) {
      player?.pause()
      set({ view, playing: false })
    },

    async loadFile(file) {
      if (get().exporting) return
      get().close()
      const token = loadToken
      set({ status: 'loading', fileName: file.name })

      let ctx: AudioContext | undefined
      try {
        const buffer = await decodeFile(file)
        const dry = await analyseSource(buffer)
        if (token !== loadToken) return
        ctx = new AudioContext({ sampleRate: buffer.sampleRate, latencyHint: 'interactive' })
        const { settings, mode, match, volume } = get()
        const next = await AbPlayer.create(ctx, buffer, settings, dry.lufs)
        if (token !== loadToken) return void next.dispose()

        next.setMode(mode)
        next.setLoudnessMatch(match)
        next.setVolume(volume)
        next.setSettings(get().settings)
        next.onReduction((kind, db) => {
          reduction[kind] = db
        })
        next.onEnded = () => set({ playing: false })
        player = next
        source = buffer
        set({ dry, diagnosis: diagnose(dry.tone, dry.lufs, dry.truePeakDb), duration: buffer.duration, sampleRate: buffer.sampleRate })
        await measure()
        if (token === loadToken) set({ status: 'ready' })
      } catch (cause) {
        if (ctx && ctx.state !== 'closed') void ctx.close()
        if (token !== loadToken) return
        set({
          status: 'empty',
          error: errorCode(cause, 'openFailed'),
        })
      }
    },

    close() {
      loadToken++
      measureToken++
      clearTimeout(measureTimer)
      void player?.dispose()
      player = null
      source = null
      set({
        status: 'empty', error: null, fileName: '', playing: false, dry: null, diagnosis: null, wet: null,
        measuring: false, exported: null, duration: 0,
      })
      // Settings made for this song would be wrong for the next one.
      if (get().autoFixed) get().resetPresets()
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

    togglePreset(id) {
      const { presetIds } = get()
      stackPresets(presetIds.includes(id) ? presetIds.filter((other) => other !== id) : [...presetIds, id])
    },

    resetPresets() {
      stackPresets([])
    },

    refreshPresets() {
      stackPresets(get().presetIds)
    },

    async autoFix() {
      const { diagnosis, status, playing, setMode, togglePlay } = get()
      if (!diagnosis || status !== 'ready') return
      const presetSettings = diagnosis.recommendedParams
      set({ presetIds: [], presetSettings, autoFixed: true })
      applySettings(presetSettings, 0)
      setMode('wet')
      if (!playing) await togglePlay()
    },

    resetSetting(key) {
      get().changeSetting(key, get().presetSettings[key])
    },

    changeSetting(key, value) {
      applySettings({ ...get().settings, [key]: value }, RECALIBRATE_DELAY_MS)
    },

    setFormat(format) {
      set({ format, exported: null })
    },

    async renderSong() {
      const { dry, settings, format, fileName, exporting, status, exported } = get()
      if (!source || !dry || exporting || status !== 'ready') return null
      const name = masteredName(fileName, format)
      // Still set only while neither the song, the settings nor the format has changed.
      if (exported) return { name, blob: exported.blob }
      set({ exporting: true, error: null })
      try {
        const result = await exportMaster(source, settings, dry.lufs, format)
        const current = get().settings === settings && get().format === format
        set({ exporting: false, exported: current ? result : null })
        return { name, blob: result.blob }
      } catch (cause) {
        set({ exporting: false, error: errorCode(cause, 'exportFailed') })
        return null
      }
    },

    async exportSong() {
      const file = await get().renderSong()
      if (!file) return
      downloadBlob(file.blob, file.name)
      usePromo.getState().exported()
    },
  }
})
