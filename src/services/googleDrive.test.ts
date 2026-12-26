import { afterEach, describe, expect, it, vi } from 'vitest'
import { isClientId } from '../store/useDrive'
import { findOrCreateFolder, multipartBody, nextByte } from './googleDrive'

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('Google Drive', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('reuses the folder it made before', async () => {
    const request = vi.fn(async (_url: string, _init: RequestInit) => reply({ files: [{ id: 'old' }] }))
    vi.stubGlobal('fetch', request)
    expect(await findOrCreateFolder('token')).toBe('old')
    expect(request).toHaveBeenCalledTimes(1)
    const [url, init] = request.mock.calls[0]
    expect(new URL(url).searchParams.get('q')).toContain("name = 'ATR-REMASTERED'")
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token' })
  })
  it('makes the folder when there is none', async () => {
    const request = vi.fn(async (_url: string, init: RequestInit) => reply(init.method === 'POST' ? { id: 'new' } : { files: [] }))
    vi.stubGlobal('fetch', request)
    expect(await findOrCreateFolder('token')).toBe('new')
    expect(JSON.parse(request.mock.calls[1][1].body as string)).toEqual({
      name: 'ATR-REMASTERED', mimeType: 'application/vnd.google-apps.folder',
    })
  })
  it.each([
    [401, {}, 'driveExpired'],
    [403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 'driveFull'],
    [403, { error: { errors: [{ reason: 'accessNotConfigured' }] } }, 'driveApiOff'],
    [400, {}, 'driveUpload'],
  ])('explains a %i reply', async (status, body, code) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => reply(body, status))
    await expect(findOrCreateFolder('token')).rejects.toThrow(code)
  })
  it('puts the metadata and the file in one body', async () => {
    const body = multipartBody({ name: 'Đêm.mp3' }, new Blob(['abc'], { type: 'audio/mpeg' }), 'x')
    expect(await body.text()).toBe(
      '--x\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"Đêm.mp3"}\r\n' +
      '--x\r\nContent-Type: audio/mpeg\r\n\r\nabc\r\n--x--')
  })
  it('knows where to resume', () => {
    expect(nextByte('bytes=0-524287')).toBe(524288)
    expect(nextByte(null)).toBeNull()
  })
  it('tells a client id from a client secret', () => {
    expect(isClientId('123-abc.apps.googleusercontent.com')).toBe(true)
    expect(isClientId('GOCSPX-abc')).toBe(false)
  })
})
