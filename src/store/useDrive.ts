import { create } from 'zustand'
import { errorCode } from '../errors'
import type { ErrorCode } from '../i18n/translations'
import { signIn, uploadToDrive } from '../services/googleDrive'
import { usePromo } from './usePromo'

const STORAGE_KEY = 'atr-google-client-id'

/** Set when the site is built. It is public, as in every web app: Google protects it by the site addresses it allows. */
const BUILT_IN_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()
export const hasBuiltInClientId = BUILT_IN_ID !== ''

export const isClientId = (text: string) => /^[\w-]+\.apps\.googleusercontent\.com$/.test(text)

function savedClientId(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export interface Upload {
  name: string
  blob: Blob
}

export type DriveStatus =
  | { step: 'idle' | 'signIn' | 'preparing' }
  | { step: 'uploading'; ratio: number }
  | { step: 'saved'; name: string; link: string }
  | { step: 'error'; code: ErrorCode }

interface DriveState {
  /** The built-in id, else the one pasted into the settings, else empty. */
  clientId: string
  settingsOpen: boolean
  status: DriveStatus
  setClientId(id: string): void
  setSettingsOpen(open: boolean): void
  /** Signs in first, while the click still allows a pop-up, then makes the file and sends it. */
  save(prepare: () => Promise<Upload | null>): Promise<void>
  dismiss(): void
}

export const isBusy = ({ step }: DriveStatus) => step === 'signIn' || step === 'preparing' || step === 'uploading'

export const useDrive = create<DriveState>()((set, get) => ({
  clientId: BUILT_IN_ID || savedClientId(),
  settingsOpen: false,
  status: { step: 'idle' },

  setClientId(id) {
    set({ clientId: BUILT_IN_ID || id })
    try {
      if (id) localStorage.setItem(STORAGE_KEY, id)
      else localStorage.removeItem(STORAGE_KEY)
    } catch {
      // The id still works until the page is closed.
    }
  },

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),

  async save(prepare) {
    const { clientId, status } = get()
    if (isBusy(status)) return
    if (!clientId) return set({ settingsOpen: true })
    try {
      set({ status: { step: 'signIn' } })
      const token = await signIn(clientId)
      set({ status: { step: 'preparing' } })
      const file = await prepare()
      if (!file) return set({ status: { step: 'idle' } }) // the app already shows why
      set({ status: { step: 'uploading', ratio: 0 } })
      const { webViewLink } = await uploadToDrive(token, file.name, file.blob, (ratio) => set({ status: { step: 'uploading', ratio } }))
      set({ status: { step: 'saved', name: file.name, link: webViewLink } })
      usePromo.getState().exported()
    } catch (cause) {
      set({ status: { step: 'error', code: errorCode(cause, 'driveUpload') } })
    }
  },

  dismiss: () => set({ status: { step: 'idle' } }),
}))
