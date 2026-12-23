import { beforeEach, describe, expect, it } from 'vitest'
import { useGoogleSyncStore } from './googleSyncStore'

const store = () => useGoogleSyncStore.getState()
const appt = (id: string, title = 'Dentiste') => ({ id, title, date: '2027-01-12', time: '14:00' })

describe('rendez-vous en attente de Google Agenda', () => {
  beforeEach(() => store().reset())

  it('ouvre l\'alerte quand un rendez-vous ne peut pas partir', () => {
    store().queue({ id: 'a', appt: appt('a') })
    expect(store().isPromptOpen).toBe(true)
    expect(store().pending).toHaveLength(1)
  })

  it('ne garde que la dernière version d\'un rendez-vous, pour ne pas le créer deux fois', () => {
    store().queue({ id: 'a', appt: appt('a') })
    store().queue({ id: 'a', appt: appt('a', 'Dentiste déplacé') })
    expect(store().pending).toEqual([{ id: 'a', appt: appt('a', 'Dentiste déplacé') }])
  })

  it('« Plus tard » ferme l\'alerte sans oublier le rendez-vous', () => {
    store().queue({ id: 'a', appt: appt('a') })
    store().closePrompt()
    expect(store().isPromptOpen).toBe(false)
    expect(store().pending).toHaveLength(1)
  })

  it('oublie un rendez-vous envoyé ou supprimé, et garde les autres', () => {
    store().queue({ id: 'a', appt: appt('a') })
    store().queue({ id: 'b', deletedEventId: 'google-b' })
    store().forget('a')
    expect(store().pending).toEqual([{ id: 'b', deletedEventId: 'google-b' }])
  })
})
