import { useEffect, useState, type FormEvent } from 'react'
import { useBatch } from '../batch/useBatch'
import { useI18n } from '../i18n/useLanguage'
import { DRIVE_FOLDER, loadGoogleSignIn } from '../services/googleDrive'
import { hasBuiltInClientId, isBusy, isClientId, useDrive } from '../store/useDrive'
import { useStudio } from '../store/useStudio'
import { Icon } from './Icon'
import { zipResults } from './useZipDownload'

export function DriveButton() {
  const { t } = useI18n()
  const { view, status, exporting, renderSong } = useStudio()
  const batch = view === 'batch'
  const unavailable = useBatch((s) => s.running || !s.items.some((item) => item.result))
  const { clientId, status: drive, save, setSettingsOpen } = useDrive()
  // Browsers only allow Google's window right after a click, so its script is fetched a moment earlier.
  const warmUp = () => {
    if (clientId) loadGoogleSignIn().catch(() => {})
  }
  return (
    <div className="flex h-10 rounded-lg border border-zinc-700 text-sm font-semibold max-sm:flex-1">
      <button
        type="button" title={t.driveTitle}
        disabled={isBusy(drive) || (batch ? unavailable : exporting || status !== 'ready')}
        onPointerEnter={warmUp} onFocus={warmUp}
        onClick={() => void save(batch ? zipResults : renderSong)}
        className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 whitespace-nowrap enabled:hover:bg-zinc-800 disabled:text-zinc-500"
      >
        <Icon name="cloud" className="size-5 lg:max-[1360px]:hidden" />{t.saveToDrive}
      </button>
      {!hasBuiltInClientId && (
        <button
          type="button" onClick={() => setSettingsOpen(true)} aria-label={t.driveSettings} title={t.driveSettings}
          className="grid w-9 place-items-center rounded-r-lg border-l border-zinc-700 text-zinc-400 hover:bg-zinc-800 hover:text-white"
        >
          <Icon name="gear" className="size-4" />
        </button>
      )}
    </div>
  )
}

/** Sign-in, upload progress, and the link to the saved file. */
export function DriveNotice() {
  const { t } = useI18n()
  const { status, dismiss } = useDrive()
  const busy = isBusy(status)

  useEffect(() => {
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

  if (status.step === 'idle') return null
  const percent = status.step === 'uploading' ? Math.round(status.ratio * 100) : 0
  return (
    <aside aria-label="Google Drive" className={`rounded-xl border bg-zinc-900 p-4 shadow-[0_12px_40px_rgb(0_0_0/0.7)] ${status.step === 'error' ? 'border-peak/60' : 'border-zinc-700'}`}>
      <div className="flex items-start gap-3">
        <Icon name="cloud" className={`size-5 ${status.step === 'error' ? 'text-red-400' : 'text-cyan-300'}`} />
        <div className="min-w-0 flex-1 text-sm">
          {status.step === 'error' && <p role="alert">{t.errors[status.code]}</p>}
          {status.step === 'saved' && (
            <>
              <p role="status" className="font-semibold">
                {t.driveSaved}{' '}
                <a href={status.link} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline underline-offset-4">{t.openInDrive} ↗</a>
              </p>
              <p className="mt-0.5 truncate text-xs text-zinc-400" title={status.name}>{DRIVE_FOLDER} / {status.name}</p>
            </>
          )}
          {busy && (
            <p className="flex justify-between gap-3 font-semibold">
              <span role="status">{status.step === 'signIn' ? t.driveSignIn : status.step === 'preparing' ? t.drivePreparing : t.driveUploading(DRIVE_FOLDER)}</span>
              {status.step === 'uploading' && <span className="num text-cyan-300">{percent}%</span>}
            </p>
          )}
          {status.step === 'uploading' && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full bg-wet" style={{ width: `${percent}%` }} />
            </div>
          )}
        </div>
        {!busy && (
          <button type="button" onClick={dismiss} aria-label={t.close} className="-mt-2.5 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white">
            <Icon name="close" className="size-4" />
          </button>
        )}
      </div>
    </aside>
  )
}

function SettingsForm() {
  const { t } = useI18n()
  const { clientId, setClientId, setSettingsOpen } = useDrive()
  const [text, setText] = useState(clientId)
  const id = text.trim()
  const valid = id === '' || isClientId(id)
  const close = () => setSettingsOpen(false)
  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!valid) return
    setClientId(id)
    close()
  }
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal()
      }}
      onClose={close}
      aria-labelledby="drive-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-900 p-5 text-zinc-100 backdrop:bg-black/70"
    >
      <form onSubmit={save}>
        <h2 id="drive-title" className="font-semibold">{t.driveSettings}</h2>
        <p className="mt-1 text-sm text-zinc-300">{t.driveSettingsText}</p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-zinc-300">
          <li>
            {t.driveStep1}{' '}
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline underline-offset-4">Google Cloud Console ↗</a>
          </li>
          <li>{t.driveStep2} <code className="num text-xs break-all text-cyan-300 select-all">{location.origin}</code></li>
          <li>{t.driveStep3}</li>
        </ol>
        <label className="mt-4 block text-sm">
          Client ID
          <input
            type="text" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off"
            placeholder="….apps.googleusercontent.com" aria-invalid={!valid} aria-describedby="drive-invalid"
            className="num mt-1.5 h-10 w-full rounded-lg border border-zinc-700 bg-black/40 px-3 text-base aria-invalid:border-peak sm:text-sm"
          />
        </label>
        <p id="drive-invalid" className="mt-1.5 min-h-5 text-xs text-red-400">{valid ? '' : t.driveInvalidId}</p>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={close} className="h-10 rounded-lg px-4 text-sm font-semibold text-zinc-300 hover:text-white">{t.cancel}</button>
          <button type="submit" disabled={!valid} className="h-10 rounded-lg bg-wet px-4 text-sm font-semibold text-night hover:bg-cyan-400 disabled:opacity-50">{t.saveSettings}</button>
        </div>
      </form>
    </dialog>
  )
}

export function DriveSettings() {
  const open = useDrive((s) => s.settingsOpen)
  return open ? <SettingsForm /> : null
}
