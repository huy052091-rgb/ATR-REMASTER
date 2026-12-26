import { UserError } from '../errors'

export const DRIVE_FOLDER = 'ATR-REMASTERED'
/** Lets the app see only the files and folders it made itself. */
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GSI_URL = 'https://accounts.google.com/gsi/client'
const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
/** Google accepts multipart uploads up to 5 MB. Anything larger has to use a resumable one. */
export const MULTIPART_LIMIT = 5 * 1024 * 1024
const MAX_RESUMES = 3
/** Rendering comes between signing in and uploading, so a token about to run out is not worth reusing. */
const TOKEN_MARGIN_MS = 10 * 60_000

export interface DriveFile {
  id: string
  webViewLink: string
}

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback(response: TokenResponse): void
    error_callback(error: { type: string }): void
  }): { requestAccessToken(): void }
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth } }
  }
}

let library: Promise<GoogleOAuth> | null = null

/** Loads Google's sign-in script once. A failed load is tried again on the next call. */
export function loadGoogleSignIn(): Promise<GoogleOAuth> {
  library ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GSI_URL
    script.async = true
    script.onload = () => {
      const oauth2 = window.google?.accounts?.oauth2
      if (oauth2) resolve(oauth2)
      else reject(new UserError('driveSignIn'))
    }
    script.onerror = () => {
      script.remove()
      reject(new UserError('driveSignIn'))
    }
    document.head.append(script)
  }).catch((cause) => {
    library = null
    throw cause
  })
  return library
}

let session: { clientId: string; token: string; expiresAt: number } | null = null

/** An access token, kept in memory only. Opens Google's window unless the last one is still good. */
export async function signIn(clientId: string): Promise<string> {
  if (session?.clientId === clientId && session.expiresAt - TOKEN_MARGIN_MS > Date.now()) return session.token
  const oauth2 = await loadGoogleSignIn()
  const response = await new Promise<TokenResponse>((resolve, reject) => {
    oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: resolve,
      error_callback: ({ type }) =>
        reject(new UserError(type === 'popup_failed_to_open' ? 'drivePopup' : type === 'popup_closed' ? 'driveCancelled' : 'driveSignIn')),
    }).requestAccessToken()
  })
  if (response.error === 'access_denied') throw new UserError('driveCancelled')
  if (response.error || !response.access_token) throw new UserError('driveSignIn')
  // Google lets people untick the permission and still finish signing in.
  if (!response.scope?.split(' ').includes(SCOPE)) throw new UserError('drivePermission')
  session = { clientId, token: response.access_token, expiresAt: Date.now() + Number(response.expires_in ?? 0) * 1000 }
  return session.token
}

/** Turns a refused request into a message the listener can act on. */
async function refuse(status: number, body: string): Promise<never> {
  console.error(`Google Drive ${status}: ${body}`)
  if (status === 401) {
    session = null
    throw new UserError('driveExpired')
  }
  if (body.includes('storageQuotaExceeded')) throw new UserError('driveFull')
  if (body.includes('accessNotConfigured') || body.includes('SERVICE_DISABLED')) throw new UserError('driveApiOff')
  throw new UserError('driveUpload')
}

async function call(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } })
  return response.ok ? response : refuse(response.status, await response.text())
}

const JSON_TYPE = 'application/json; charset=UTF-8'

/** The app's folder in the listener's Drive, made on first use or when it was put in the bin. */
export async function findOrCreateFolder(token: string): Promise<string> {
  const query = new URLSearchParams({
    q: `name = '${DRIVE_FOLDER}' and mimeType = '${FOLDER_TYPE}' and trashed = false`,
    fields: 'files(id)',
    orderBy: 'createdTime',
    pageSize: '1',
  })
  const { files } = await (await call(`${FILES_URL}?${query}`, token)).json() as { files: { id: string }[] }
  if (files.length > 0) return files[0].id
  const created = await call(`${FILES_URL}?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': JSON_TYPE },
    body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: FOLDER_TYPE }),
  })
  return (await created.json() as { id: string }).id
}

/** Metadata and file in one request body. */
export function multipartBody(metadata: object, blob: Blob, boundary: string): Blob {
  return new Blob([
    `--${boundary}\r\nContent-Type: ${JSON_TYPE}\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`,
    blob,
    `\r\n--${boundary}--`,
  ])
}

interface Reply {
  /** 0 when the connection broke. */
  status: number
  body: string
  /** How much Google already has, when it says so. */
  range: string | null
}

/** XMLHttpRequest, because fetch cannot report upload progress. */
function send(method: string, url: string, headers: Record<string, string>, body: Blob | null, onSent?: (bytes: number) => void): Promise<Reply> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest()
    request.open(method, url)
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value)
    if (onSent) request.upload.onprogress = ({ loaded }) => onSent(loaded)
    request.onloadend = () => resolve({
      status: request.status,
      body: request.responseText,
      range: request.status === 308 ? request.getResponseHeader('Range') : null,
    })
    request.send(body)
  })
}

const isDone = ({ status }: Reply) => status === 200 || status === 201
const canResume = ({ status }: Reply) => status === 0 || status >= 500

/** First byte Google is still missing, from a header such as "bytes=0-524287". */
export function nextByte(range: string | null): number | null {
  const last = range?.match(/^bytes=0-(\d+)$/)?.[1]
  return last === undefined ? null : Number(last) + 1
}

async function uploadResumable(token: string, metadata: object, blob: Blob, onProgress: (ratio: number) => void): Promise<string> {
  const start = await call(`${UPLOAD_URL}?uploadType=resumable&fields=id,webViewLink`, token, {
    method: 'POST',
    headers: { 'Content-Type': JSON_TYPE, 'X-Upload-Content-Type': blob.type, 'X-Upload-Content-Length': String(blob.size) },
    body: JSON.stringify(metadata),
  })
  const address = start.headers.get('Location')
  if (!address) throw new UserError('driveUpload')

  let offset = 0
  for (let attempt = 0; ; attempt++) {
    const range: Record<string, string> = offset > 0 ? { 'Content-Range': `bytes ${offset}-${blob.size - 1}/${blob.size}` } : {}
    let reply = await send('PUT', address, range, offset > 0 ? blob.slice(offset) : blob, (sent) =>
      onProgress(Math.min(1, (offset + sent) / blob.size)))
    if (isDone(reply)) return reply.body
    if (!canResume(reply) || attempt === MAX_RESUMES) return refuse(reply.status, reply.body)
    // The connection dropped: ask how much arrived, and carry on from there.
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt))
    reply = await send('PUT', address, { 'Content-Range': `bytes */${blob.size}` }, null)
    if (isDone(reply)) return reply.body
    const next = nextByte(reply.range)
    if (next !== null) offset = next
    else if (reply.status !== 308 && !canResume(reply)) return refuse(reply.status, reply.body)
  }
}

export async function uploadToDrive(token: string, name: string, blob: Blob, onProgress: (ratio: number) => void): Promise<DriveFile> {
  const metadata = { name, parents: [await findOrCreateFolder(token)] }
  if (blob.size > MULTIPART_LIMIT) return JSON.parse(await uploadResumable(token, metadata, blob, onProgress)) as DriveFile
  const boundary = `atr-${crypto.randomUUID()}`
  const reply = await send(
    'POST', `${UPLOAD_URL}?uploadType=multipart&fields=id,webViewLink`,
    { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    multipartBody(metadata, blob, boundary), (sent) => onProgress(Math.min(1, sent / blob.size)),
  )
  return isDone(reply) ? JSON.parse(reply.body) as DriveFile : refuse(reply.status, reply.body)
}
