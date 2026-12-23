import { FieldPath, doc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { readSports } from '@/engine/agenda'
import type { SportSession } from '@/types/firestore'

// Document écrit par MuscuFlow ; absent tant que les deux apps ne sont pas reliées.
const ref = (uid: string) => doc(db, 'users', uid, 'integrations', 'muscuflow')

export async function getSports(uid: string): Promise<SportSession[]> {
  const snap = await getDoc(ref(uid))
  return snap.exists() ? readSports(snap.data().sessions) : []
}

// N'écrit que l'heure de ce jour : le reste appartient à MuscuFlow.
export async function setSportTime(uid: string, date: string, time: string): Promise<void> {
  await updateDoc(ref(uid), new FieldPath('sessions', date, 'time'), time)
}
