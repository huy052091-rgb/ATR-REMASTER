import JSZip from 'jszip'
import { describe, expect, it, vi } from 'vitest'
import { masteredName } from '../audio/master'
import { PRESETS } from '../audio/presets'
import { UserError } from '../errors'
import { createBatchStore, needsWork, type MasterFn } from './batchStore'
import { buildZip, uniqueNames } from './zip'

const [vpop, , , edm] = PRESETS.map((p) => p.settings)
const files = (...names: string[]) => names.map((name) => new File([name], name))
const ok: MasterFn = async (file, settings, _format, onAnalysed) => {
  onAnalysed({ duration: 60, lufs: -19 })
  return { blob: new Blob([file.name]), lufs: settings.targetLufs, truePeakDb: -1.2 }
}
const store = (master: MasterFn) => createBatchStore(master, async () => 61)
const statuses = (s: ReturnType<typeof store>) => s.getState().items.map((item) => item.status)

describe('batch queue', () => {
  it('works through the songs in order, one at a time, with the same controls', async () => {
    let active = 0
    const seen: string[] = []
    const s = store(async (...args) => {
      expect(++active).toBe(1)
      await new Promise((resolve) => setTimeout(resolve, 2))
      seen.push(args[0].name)
      expect(args[1]).toBe(vpop)
      active--
      return ok(...args)
    })
    s.getState().add(files('a.wav', 'b.flac', 'c.m4a'))
    expect(statuses(s)).toEqual(['waiting', 'waiting', 'waiting'])
    const run = s.getState().start(vpop, 'wav24')
    expect(statuses(s)).toEqual(['working', 'waiting', 'waiting'])
    await run
    expect(seen).toEqual(['a.wav', 'b.flac', 'c.m4a'])
    expect(statuses(s)).toEqual(['done', 'done', 'done'])
    expect(s.getState().items[0]).toMatchObject({ duration: 60, sourceLufs: -19, result: { lufs: -14, format: 'wav24', truePeakDb: -1.2 } })
    expect(s.getState().running).toBe(false)
  })

  it('marks a broken song and carries on', async () => {
    const s = store(async (...args) => {
      if (args[0].name === 'bad.mp3') throw new UserError('silent')
      return ok(...args)
    })
    s.getState().add(files('bad.mp3', 'good.mp3'))
    await s.getState().start(vpop, 'mp3')
    expect(statuses(s)).toEqual(['error', 'done'])
    expect(s.getState().items[0].error).toBe('silent')
  })

  it('redoes only songs that do not match the controls', async () => {
    const master = vi.fn(ok)
    const s = store(master)
    s.getState().add(files('a.wav'))
    await s.getState().start(vpop, 'wav24')
    s.getState().add(files('b.wav'))
    await s.getState().start({ ...vpop }, 'wav24')
    expect(master.mock.calls.map(([file]) => file.name)).toEqual(['a.wav', 'b.wav'])
    expect(needsWork(s.getState().items[0], edm, 'wav24')).toBe(true)
    expect(needsWork(s.getState().items[0], vpop, 'mp3')).toBe(true)
    await s.getState().start(edm, 'wav24')
    expect(master).toHaveBeenCalledTimes(4)
    expect(s.getState().items[0].result?.lufs).toBe(-9)
  })

  it('stops after the current song, and handles songs added or removed on the way', async () => {
    const s = store(async (...args) => {
      const { add, remove, stop, items } = s.getState()
      if (args[0].name === 'a.wav') {
        remove(items[0].id) // being worked on: stays
        remove(items[1].id)
        add(files('late.wav', 'never.wav'))
      }
      if (args[0].name === 'late.wav') stop()
      return ok(...args)
    })
    s.getState().add(files('a.wav', 'b.wav'))
    await s.getState().start(vpop, 'wav24')
    expect(s.getState().items.map((item) => [item.file.name, item.status])).toEqual([
      ['a.wav', 'done'], ['late.wav', 'done'], ['never.wav', 'waiting'],
    ])
  })
})

describe('ZIP', () => {
  it('names files after the source', () => {
    expect(masteredName('Mưa.đêm.flac', 'mp3')).toBe('Mưa.đêm_Mastered.mp3')
    expect(uniqueNames(['a.wav', 'A.wav', 'a.wav'])).toEqual(['a.wav', 'A (2).wav', 'a (3).wav'])
  })

  it('holds every song intact, with Vietnamese and repeated names', async () => {
    const zip = await buildZip([
      { name: 'Bài hát_Mastered.wav', blob: new Blob(['một']) },
      { name: 'Bài hát_Mastered.wav', blob: new Blob(['hai hai']) },
      { name: 'c_Mastered.mp3', blob: new Blob([new Uint8Array(5000).fill(7)]) },
    ])
    const read = await JSZip.loadAsync(await zip.arrayBuffer(), { checkCRC32: true })
    expect(Object.keys(read.files)).toEqual(['Bài hát_Mastered.wav', 'Bài hát_Mastered (2).wav', 'c_Mastered.mp3'])
    expect(await read.file('Bài hát_Mastered (2).wav')!.async('string')).toBe('hai hai')
    expect((await read.file('c_Mastered.mp3')!.async('uint8array')).every((v) => v === 7)).toBe(true)
  })
})
