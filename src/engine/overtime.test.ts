import { describe, it, expect } from 'vitest'
import { computeOvertimeValuation, getShiftDurationMinutes } from './overtime'
import type { MajorationKey, UserSettings } from '@/types/firestore'
import { makeDefaultSettings } from './constants'

function makeSettings(hourlyRateGross: number): UserSettings {
  return {
    ...makeDefaultSettings(),
    hourlyRateGross,
    grossMonthlySalary: hourlyRateGross * 151.67,
  }
}

describe('getShiftDurationMinutes', () => {
  it('retourne la durée du shift matin (454 min)', () => {
    const s = makeSettings(10)
    expect(getShiftDurationMinutes(s, 'matin')).toBe(454)
  })

  it('retourne la durée du shift apres_midi (454 min)', () => {
    const s = makeSettings(10)
    expect(getShiftDurationMinutes(s, 'apres_midi')).toBe(454)
  })

  it('retourne le premier shift par défaut si shiftKey absent', () => {
    const s = makeSettings(10)
    expect(getShiftDurationMinutes(s)).toBe(454)
  })

  it('retourne 454 si shiftKey inconnu', () => {
    const s = makeSettings(10)
    expect(getShiftDurationMinutes(s, 'inexistant')).toBe(454)
  })
})

describe('computeOvertimeValuation', () => {
  it('jour normal (supp 25%) : 60 min @ 10€/h → 12.50€', () => {
    const s = makeSettings(10)
    // 2026-04-07 = mardi ordinaire
    const result = computeOvertimeValuation(60, '2026-04-07', false, s)
    expect(result).toBeCloseTo(12.5)
  })

  it('dimanche (25%) : 60 min @ 10€/h → 12.50€', () => {
    const s = makeSettings(10)
    // 2026-04-12 = dimanche
    const result = computeOvertimeValuation(60, '2026-04-12', false, s)
    expect(result).toBeCloseTo(12.5)
  })

  it('jour férié ordinaire (100%) : 60 min @ 10€/h → 20.00€', () => {
    const s = makeSettings(10)
    // 2026-04-06 = lundi de Pâques (isFerie=true, pas dimanche)
    const result = computeOvertimeValuation(60, '2026-04-06', true, s)
    expect(result).toBeCloseTo(20)
  })

  it('1er Mai (100%, prioritaire) : 60 min @ 10€/h → 20.00€', () => {
    const s = makeSettings(10)
    const result = computeOvertimeValuation(60, '2026-05-01', true, s)
    expect(result).toBeCloseTo(20)
  })

  it('0 minute → 0€ quel que soit le type', () => {
    const s = makeSettings(10)
    expect(computeOvertimeValuation(0, '2026-04-07', false, s)).toBe(0)
  })
})

describe('computeOvertimeValuation — réglages des majorations', () => {
  // 60 min @ 10€/h : heure supp 25 %, dimanche 30 %, férié 100 %, 1er Mai 150 %
  const RATES: Partial<Record<MajorationKey, number>> = { dimanche: 30, premier_mai: 150 }

  function valorise(date: string, isFerie: boolean, mode: UserSettings['majorationMode'], off: MajorationKey[] = []) {
    const base = makeSettings(10)
    return computeOvertimeValuation(60, date, isFerie, {
      ...base,
      majorationMode: mode,
      majorationRules: base.majorationRules.map(r => ({
        ...r, ratePercent: RATES[r.key] ?? r.ratePercent, enabled: r.enabled && !off.includes(r.key),
      })),
    })
  }

  const MARDI = '2026-04-07'
  const DIMANCHE = '2026-04-12'
  const LUNDI_PAQUES = '2026-04-06'
  const DIMANCHE_FERIE = '2026-11-01'
  const PREMIER_MAI = '2026-05-01'

  it.each<[string, string, boolean, MajorationKey[], number]>([
    ['heure supp. désactivée, jour normal → taux normal', MARDI, false, ['heure_supp_25'], 10],
    ['dimanche désactivé → reste les 25 %', DIMANCHE, false, ['dimanche'], 12.5],
    ['férié désactivé → reste les 25 %', LUNDI_PAQUES, true, ['ferie'], 12.5],
    ['1er Mai désactivé → reste le férié', PREMIER_MAI, true, ['premier_mai'], 20],
    ['tout désactivé → taux normal', DIMANCHE_FERIE, true, ['heure_supp_25', 'dimanche', 'ferie'], 10],
  ])('priorité : %s', (_nom, date, isFerie, off, attendu) => {
    expect(valorise(date, isFerie, 'priorite', off)).toBeCloseTo(attendu)
  })

  it('priorité : seul le taux le plus haut compte', () => {
    expect(valorise(DIMANCHE, false, 'priorite')).toBeCloseTo(13)
    expect(valorise(DIMANCHE_FERIE, true, 'priorite')).toBeCloseTo(20)
    expect(valorise(DIMANCHE_FERIE, true, 'priorite', ['ferie'])).toBeCloseTo(13)
  })

  it('cumul : les taux applicables s’additionnent', () => {
    expect(valorise(MARDI, false, 'cumul')).toBeCloseTo(12.5)
    expect(valorise(DIMANCHE, false, 'cumul')).toBeCloseTo(15.5)
    expect(valorise(LUNDI_PAQUES, true, 'cumul')).toBeCloseTo(22.5)
    expect(valorise(DIMANCHE_FERIE, true, 'cumul')).toBeCloseTo(25.5)
  })

  it('cumul : une majoration désactivée n’est pas additionnée', () => {
    expect(valorise(DIMANCHE_FERIE, true, 'cumul', ['dimanche'])).toBeCloseTo(22.5)
  })

  it('cumul : le 1er Mai remplace le férié, il ne s’y ajoute pas', () => {
    expect(valorise(PREMIER_MAI, true, 'cumul')).toBeCloseTo(27.5)
  })
})
