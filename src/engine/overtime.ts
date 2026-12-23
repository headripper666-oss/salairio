import type { MajorationKey, UserSettings } from '@/types/firestore'
import { isDimanche } from '@/utils/dateUtils'

export function getShiftDurationMinutes(settings: UserSettings, shiftKey?: string): number {
  if (shiftKey) {
    const shift = settings.shifts.find(s => s.key === shiftKey)
    if (shift) return shift.durationMinutes
  }
  return settings.shifts[0]?.durationMinutes ?? 454
}

export function computeOvertimeValuation(
  minutes: number,
  date: string,
  isFerie: boolean,
  settings: UserSettings,
): number {
  // Taux d'une majoration, ou 0 si elle est désactivée dans les réglages
  const rateOf = (key: MajorationKey) => {
    const rule = settings.majorationRules.find(r => r.key === key)
    return rule?.enabled ? rule.ratePercent : 0
  }

  const rates = [rateOf('heure_supp_25')]
  if (isDimanche(date)) rates.push(rateOf('dimanche'))
  // Le 1er Mai remplace le férié : les deux ne s'additionnent jamais
  const premierMaiRate = date.endsWith('-05-01') ? rateOf('premier_mai') : 0
  if (premierMaiRate > 0) rates.push(premierMaiRate)
  else if (isFerie) rates.push(rateOf('ferie'))

  const rate = settings.majorationMode === 'cumul'
    ? rates.reduce((sum, r) => sum + r, 0)
    : Math.max(...rates)

  return minutes * (settings.hourlyRateGross / 60) * (1 + rate / 100)
}
