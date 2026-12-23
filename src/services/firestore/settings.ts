import { arrayRemove, arrayUnion, doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import type { UserSettings } from '@/types/firestore'

const ref = (uid: string) => doc(db, 'users', uid, 'settings', 'main')

export async function getSettings(uid: string): Promise<UserSettings | null> {
  const snap = await getDoc(ref(uid))
  return snap.exists() ? (snap.data() as UserSettings) : null
}

export async function setSettings(
  uid: string,
  updates: Partial<Omit<UserSettings, 'updatedAt'>>,
): Promise<void> {
  await setDoc(ref(uid), { ...updates, updatedAt: serverTimestamp() }, { merge: true })
}

// Remplace toute la liste : `setSettings` fusionne, et garderait les rappels supprimés.
export async function setPillGoogleEventIds(
  uid: string,
  ids: NonNullable<UserSettings['pillGoogleEventIds']>,
): Promise<void> {
  await updateDoc(ref(uid), { pillGoogleEventIds: ids })
}

// Ajoute ou retire une seule clé : deux appuis rapprochés ne s'effacent pas l'un l'autre.
export async function setConflictAccepted(uid: string, key: string, accepted: boolean): Promise<void> {
  await updateDoc(ref(uid), { acceptedConflicts: accepted ? arrayUnion(key) : arrayRemove(key) })
}
