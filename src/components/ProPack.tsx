import type { ReactNode } from 'react'
import { PRO_PACK } from '../config/monetization'
import { useI18n } from '../i18n/useLanguage'
import { usePromo } from '../store/usePromo'
import { useStudio } from '../store/useStudio'
import { Icon } from './Icon'

/** The only way to the shop, so every buy button has the same address and opens a new tab. */
export function BuyLink({ className, children }: { className: string; children: ReactNode }) {
  const { t } = useI18n()
  return (
    <a href={PRO_PACK.url} target="_blank" rel="noopener noreferrer" title={t.packNote} className={className}>
      {children}
    </a>
  )
}

const BUY = 'flex h-10 items-center justify-center rounded-lg bg-wet px-4 text-sm font-semibold whitespace-nowrap text-night hover:bg-cyan-400'

export function ProPackDialog() {
  const { t } = useI18n()
  const { dialogOpen, setDialogOpen } = usePromo()
  if (!dialogOpen) return null
  const close = () => setDialogOpen(false)
  return (
    <dialog
      ref={(dialog) => {
        if (dialog && !dialog.open) dialog.showModal()
      }}
      onClose={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      aria-labelledby="pack-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-100 backdrop:bg-black/70"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="pack-title" className="text-lg leading-snug font-bold text-balance">{PRO_PACK.name}</h2>
          <button type="button" onClick={close} aria-label={t.close} className="-mt-1.5 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white">
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <h3 className="mt-4 text-sm font-semibold">{t.packPresets}</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {PRO_PACK.presets.map((name) => (
            <li key={name} className="rounded-md border border-zinc-700 bg-black/30 px-2 py-1 text-xs text-zinc-200">{name}</li>
          ))}
        </ul>
        <h3 className="mt-4 text-sm font-semibold">{t.packPrompts}</h3>
        <p className="mt-1 text-sm text-zinc-300">{t.packPromptsText}</p>
        <BuyLink className={`${BUY} mt-5 h-11!`}>{t.buyPack(PRO_PACK.price)}</BuyLink>
        <p className="mt-2.5 text-xs leading-5 text-zinc-400">{t.packNote}</p>
      </div>
    </dialog>
  )
}

/** Shown once an export has been saved. On a desktop it sits over the spectrum, clear of the measured result. */
export function ExportNotice() {
  const { t } = useI18n()
  const view = useStudio((s) => s.view)
  const { noticeOpen, dismissNotice, setDialogOpen } = usePromo()
  if (!noticeOpen) return null
  return (
    <aside
      aria-label={t.exportSaved}
      className={`fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 ${view === 'single' ? 'lg:top-16 lg:bottom-auto' : ''} w-[min(25rem,calc(100vw-2rem))] rounded-xl border border-zinc-700 bg-zinc-900 p-4 shadow-[0_12px_40px_rgb(0_0_0/0.7)]`}
    >
      <div className="flex items-start justify-between gap-3">
        <div role="status">
          <p className="text-sm font-semibold text-cyan-300">{t.exportSaved}</p>
          <p className="mt-0.5 text-sm">{t.packPitch}</p>
        </div>
        <button type="button" onClick={dismissNotice} aria-label={t.close} className="-mt-2 -mr-2 grid size-10 shrink-0 place-items-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white">
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-zinc-400">{t.packNote}</p>
      <div className="mt-3 flex gap-2">
        <BuyLink className={`${BUY} flex-1`}>{t.buyPack(PRO_PACK.price)}</BuyLink>
        <button type="button" onClick={() => setDialogOpen(true)} className="h-10 rounded-lg border border-zinc-700 px-3 text-sm font-semibold whitespace-nowrap hover:border-zinc-400">
          {t.packDetails}
        </button>
      </div>
    </aside>
  )
}
