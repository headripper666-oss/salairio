// Rendez-vous que Google Agenda n'a pas reçus, session expirée. Envoyés à la reconnexion.

import { create } from 'zustand'
import type { Appointment } from '@/types/firestore'

export type PendingSync =
  | { id: string; appt: Omit<Appointment, 'createdAt'> }
  | { id: string; deletedEventId: string }

interface GoogleSyncState {
  pending: PendingSync[]
  isPromptOpen: boolean
  queue: (item: PendingSync) => void
  forget: (id: string) => void
  closePrompt: () => void
  reset: () => void
}

export const useGoogleSyncStore = create<GoogleSyncState>((set) => ({
  pending: [],
  isPromptOpen: false,
  queue:       (item) => set(s => ({ pending: [...s.pending.filter(p => p.id !== item.id), item], isPromptOpen: true })),
  forget:      (id)   => set(s => ({ pending: s.pending.filter(p => p.id !== id) })),
  closePrompt: ()     => set({ isPromptOpen: false }),
  reset:       ()     => set({ pending: [], isPromptOpen: false }),
}))
