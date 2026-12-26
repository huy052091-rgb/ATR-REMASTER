import { create } from 'zustand'

interface PromoState {
  dialogOpen: boolean
  /** The message shown after an export. */
  noticeOpen: boolean
  /** Closing the message keeps it away until the app is opened again. */
  noticeDismissed: boolean
  setDialogOpen(open: boolean): void
  exported(): void
  dismissNotice(): void
}

export const usePromo = create<PromoState>()((set) => ({
  dialogOpen: false,
  noticeOpen: false,
  noticeDismissed: false,
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
  exported: () => set((state) => ({ noticeOpen: !state.noticeDismissed })),
  dismissNotice: () => set({ noticeOpen: false, noticeDismissed: true }),
}))
