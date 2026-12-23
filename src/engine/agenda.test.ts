import { describe, expect, it } from 'vitest'
import { buildItems, clashesWith, draftItem, findConflicts, freeSlots, formatRange, linkOn, nearestFree, readChores, readLink, readSports } from './agenda'
import { DEFAULT_SETTINGS } from './constants'

const shifts = DEFAULT_SETTINGS.shifts
const day = (date: string, status: string) => ({ date, status }) as never
const appt = (id: string, date: string, time: string, durationMinutes?: number, travelMinutes?: number) =>
  ({ id, date, time, title: id, durationMinutes, travelMinutes }) as never
const items = (days: never[], appts: never[]) => buildItems(days, appts, shifts)
const pairs = (days: never[], appts: never[]) => findConflicts(items(days, appts)).map(c => [c.a.id, c.b.id])

describe('buildItems', () => {
  it('prend les horaires de poste des réglages, dans l’ordre de la journée', () => {
    const l = items([day('2026-12-24', 'matin')], [appt('dentiste', '2026-12-24', '16:00', 30)])
    expect(l.map(i => [i.kind, formatRange(i.start, i.end), formatRange(i.busyStart, i.busyEnd)])).toEqual([
      ['travail', '06:00 – 14:00', '06:00 – 14:00'],
      ['rdv', '16:00 – 16:30', '15:15 – 17:15'],
    ])
  })

  it('compte 8 h – 18 h pour un jour supplémentaire, rien pour un congé ou une récupération', () => {
    const l = items([day('2026-12-24', 'jour_supp'), day('2026-12-25', 'conge_paye'), day('2026-12-26', 'recuperation'), day('2026-12-27', 'vide')], [])
    expect(l.map(i => formatRange(i.start, i.end))).toEqual(['08:00 – 18:00'])
  })

  it('laisse de côté un rendez-vous sans heure', () => {
    expect(items([], [appt('a', '2026-12-24', '')])).toEqual([])
  })

  it('suit un poste de nuit après minuit', () => {
    const nuit = [{ ...shifts[0], startTime: '22:00', endTime: '06:00' }]
    const l = buildItems([day('2026-12-24', 'matin')], [], nuit)
    expect(formatRange(l[0].start, l[0].end)).toBe('22:00 – 06:00')
    expect(l[0].end - l[0].start).toBe(480)
  })
})

describe('findConflicts', () => {
  it('compte le trajet : un rendez-vous à 14:00 gêne le poste du matin, à 14:45 non', () => {
    const matin = [day('2026-12-24', 'matin')]
    expect(pairs(matin, [appt('a', '2026-12-24', '14:00', 30)])).toHaveLength(1)
    expect(pairs(matin, [appt('a', '2026-12-24', '14:45', 30)])).toEqual([])
  })

  it('un trajet court lève le conflit, un trajet long en crée un', () => {
    const matin = [day('2026-12-24', 'matin')]
    expect(pairs(matin, [appt('a', '2026-12-24', '14:15', 30, 15)])).toEqual([])
    expect(pairs(matin, [appt('a', '2026-12-24', '14:15', 30, 0)])).toEqual([])
    expect(pairs(matin, [appt('a', '2026-12-24', '14:45', 30, 60)])).toHaveLength(1)
  })

  it('entre deux rendez-vous, le plus long des deux trajets compte', () => {
    const premier = appt('a', '2026-12-24', '09:00', 60, 10)
    expect(pairs([], [premier, appt('b', '2026-12-24', '10:30', 30, 30)])).toEqual([])
    expect(pairs([], [premier, appt('b', '2026-12-24', '10:20', 30, 30)])).toHaveLength(1)
  })

  it('ne compte le trajet qu’une fois entre deux rendez-vous', () => {
    const premier = appt('a', '2026-12-24', '09:00', 60)
    expect(pairs([], [premier, appt('b', '2026-12-24', '10:45', 30)])).toEqual([])
    expect(pairs([], [premier, appt('b', '2026-12-24', '10:30', 30)])).toEqual([['rdv-a', 'rdv-b']])
  })

  it('une durée inconnue bloque jusqu’à 1 h 45 après le début ; la préciser peut lever le conflit', () => {
    const soir = [day('2026-12-24', 'apres_midi')]
    expect(pairs(soir, [appt('a', '2026-12-24', '12:30')])).toHaveLength(1)
    expect(pairs(soir, [appt('a', '2026-12-24', '12:30', 45)])).toEqual([])
  })

  it('voit un conflit qui passe minuit', () => {
    expect(pairs([day('2026-12-25', 'matin')], [appt('a', '2026-12-24', '23:00', 400)])).toHaveLength(1)
  })

  it('un conflit accepté revient si l’heure ou le trajet change', () => {
    const cle = (t: string, trajet?: number) => findConflicts(items([day('2026-12-24', 'matin')], [appt('a', '2026-12-24', t, 30, trajet)]))[0].key
    expect(cle('13:00')).not.toBe(cle('13:00', 60))
    expect(cle('13:00')).toBe(cle('13:00'))
    expect(cle('13:00')).not.toBe(cle('13:30'))
  })
})

describe('freeSlots', () => {
  const slots = (l: ReturnType<typeof items>, now?: string) =>
    freeSlots('2026-12-24', l, now ? { date: '2026-12-24', time: now } : undefined).map(s => formatRange(s.start, s.end))

  it('donne les trous entre 7 h et 22 h, trajets retirés', () => {
    expect(slots([])).toEqual(['07:00 – 22:00'])
    expect(slots(items([day('2026-12-24', 'matin')], [appt('a', '2026-12-24', '16:00', 30)]))).toEqual(['14:00 – 15:15', '17:15 – 22:00'])
  })

  it('suit le trajet indiqué', () => {
    expect(slots(items([day('2026-12-24', 'matin')], [appt('a', '2026-12-24', '16:00', 30, 10)]))).toEqual(['14:00 – 15:50', '16:40 – 22:00'])
  })

  it('oublie les trous de moins de 30 minutes et ce qui est déjà passé', () => {
    expect(slots(items([day('2026-12-24', 'matin')], [appt('a', '2026-12-24', '15:00', 30)]))).toEqual(['16:15 – 22:00'])
    expect(slots([], '18:32')).toEqual(['18:35 – 22:00'])
    expect(slots([], '21:45')).toEqual([])
  })
})

describe('séances de sport', () => {
  const sport = (time: string, durationMinutes = 40, title = 'Belly Sculpt') => ({ date: '2026-12-24', title, time, durationMinutes })
  const avec = (days: never[], appts: never[], time: string) => buildItems(days, appts, shifts, [sport(time)])

  it('prend sa durée, sans trajet, et se place dans la journée', () => {
    const l = avec([day('2026-12-24', 'matin')], [], '18:30')
    expect(l.map(i => [i.title, formatRange(i.busyStart, i.busyEnd)])).toEqual([['Travail, matin', '06:00 – 14:00'], ['Sport, Belly Sculpt', '18:30 – 19:10']])
    expect(buildItems([], [], shifts, [sport('10:00', 40, '')])[0].title).toBe('Sport')
    expect(buildItems([], [], shifts, [sport('')])).toEqual([])
  })

  it('gêne le travail, et le trajet d’un rendez-vous', () => {
    expect(findConflicts(avec([day('2026-12-24', 'matin')], [], '13:30'))).toHaveLength(1)
    expect(findConflicts(avec([day('2026-12-24', 'matin')], [], '14:00'))).toEqual([])
    const kine = appt('kiné', '2026-12-24', '19:30', 30)
    expect(findConflicts(avec([], [kine], '18:30'))).toHaveLength(1)
    expect(findConflicts(avec([], [kine], '18:05'))).toEqual([])
  })

  it('retire son créneau du temps libre', () => {
    expect(freeSlots('2026-12-24', avec([], [], '18:30')).map(s => formatRange(s.start, s.end))).toEqual(['07:00 – 18:30', '19:10 – 22:00'])
  })

  it('ignore ce qui est incomplet', () => {
    expect(readSports(undefined)).toEqual([])
    expect(readSports({ '2026-12-24': { time: '10:00' }, '2026-12-25': { title: '', time: '', durationMinutes: 45 } }))
      .toEqual([{ date: '2026-12-25', title: '', time: '', durationMinutes: 45 }])
  })
})

describe('pendant la saisie', () => {
  const matin = [day('2026-12-24', 'matin')]
  const essai = (time: string, duration?: number, travel?: number) => draftItem({ date: '2026-12-24', time, duration, travel })!
  const libre = (brouillon: ReturnType<typeof essai>, autres: ReturnType<typeof items>, now?: { date: string; time: string }) =>
    nearestFree(brouillon, autres, now).map(m => formatRange(m, m).slice(0, 5))

  it('nomme ce qui gêne, et distingue le trajet seul', () => {
    const autres = items(matin, [appt('kiné', '2026-12-24', '16:00', 30, 0)])
    expect(clashesWith(essai('13:30', 30, 0), autres).map(c => [c.item.title, c.travelOnly])).toEqual([['Travail, matin', false]])
    expect(clashesWith(essai('14:15', 30, 45), autres).map(c => [c.item.title, c.travelOnly])).toEqual([['Travail, matin', true]])
    expect(clashesWith(essai('14:45', 30, 45), autres)).toEqual([])
  })

  it('propose les heures les plus proches avant et après, trajets compris', () => {
    const autres = items([], [appt('dentiste', '2026-12-24', '14:00', 60)])
    expect(libre(essai('14:15', 30, 45), autres)).toEqual(['12:45', '15:45'])
    expect(libre(essai('14:15', 30, 0), autres)).toEqual(['12:45', '15:45'])
    // l'heure proposée ne gêne vraiment plus rien
    for (const m of nearestFree(essai('14:15', 30, 45), autres)) expect(clashesWith(essai(formatRange(m, m).slice(0, 5), 30, 45), autres)).toEqual([])
  })

  it('ne propose rien avant 7 h, après 22 h, ni dans le passé', () => {
    const autres = items(matin, [])
    expect(libre(essai('10:00', 60, 30), autres)).toEqual(['14:30'])
    expect(libre(essai('10:00', 60, 30), autres, { date: '2026-12-24', time: '17:02' })).toEqual(['17:05'])
    expect(libre(essai('10:00', 60, 30), autres, { date: '2026-12-24', time: '21:30' })).toEqual([])
    expect(libre(essai('10:00', 480, 30), autres)).toEqual([])
  })

  it('sans heure, il n’y a rien à vérifier', () => {
    expect(draftItem({ date: '2026-12-24', time: '' })).toBeNull()
  })
})

describe('sport réservé et ménage', () => {
  const J = '2026-12-24'
  const jours = { [J]: [{ time: '10:00', durationMinutes: 40, tasks: 2 }, { time: '17:30', durationMinutes: 20, tasks: 1 }] }
  const avec = (menage: unknown, ...appts: never[]) => buildItems([], appts, shifts, [], readChores(jours, menage))

  it('garde la marque d’un créneau réservé', () => {
    expect(readSports({ [J]: { title: '', time: '18:00', durationMinutes: 45, slot: true } })).toEqual([{ date: J, title: '', time: '18:00', durationMinutes: 45, slot: true }])
  })

  it('le ménage placé par TaskFlow ne crée pas de conflit et n’empêche aucune heure', () => {
    const l = avec({}, appt('kiné', J, '10:15', 30, 0))
    expect(l.map(i => i.title)).toEqual(['Ménage, 2 tâches', 'kiné', 'Ménage, 1 tâche'])
    expect(findConflicts(l)).toEqual([])
    expect(clashesWith(draftItem({ date: J, time: '10:00', duration: 30 })!, avec({}))).toEqual([])
  })

  it('un créneau bloqué remplace celui de TaskFlow ce jour-là, et compte', () => {
    const l = avec({ [J]: { time: '09:00', durationMinutes: 90 } }, appt('kiné', J, '10:15', 30, 0))
    expect(l.map(i => [i.title, formatRange(i.start, i.end)])).toEqual([['Ménage, 3 tâches', '09:00 – 10:30'], ['kiné', '10:15 – 10:45']])
    expect(findConflicts(l)).toHaveLength(1)
  })

  it('ignore ce qui est illisible', () => {
    expect(readChores(undefined, undefined)).toEqual([])
    expect(readChores({ [J]: 'x', '2026-12-25': [{ time: 'midi', durationMinutes: 10 }, null] }, { [J]: { time: '10:00' }, '2026-12-26': null })).toEqual([])
  })

  it('n’ouvre que des adresses web ou d’application', () => {
    expect(readLink('http://192.168.1.10/')).toBe('http://192.168.1.10/')
    expect(readLink('intent://x#Intent;end')).toBe('intent://x#Intent;end')
    for (const v of ['javascript:alert(1)', 'data:text/html,x', '', undefined, 3]) expect(readLink(v)).toBeNull()
  })

  it('ouvre l’autre app sur le jour touché', () => {
    expect(linkOn('http://192.168.1.10/', '2026-12-27')).toBe('http://192.168.1.10/#/jour/2026-12-27')
    expect(linkOn('intent://ouvrir#Intent;scheme=x;end', '2026-12-27')).toBe('intent://ouvrir/2026-12-27#Intent;scheme=x;end')
  })
})
