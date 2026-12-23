import { format } from 'date-fns'
import { useAgendaItems } from '@/hooks/useAgenda'
import { clashesWith, draftItem, formatRange, nearestFree } from '@/engine/agenda'
import { toTime } from '@/engine/appointments'
import { shiftDate, todayStr } from '@/utils/dateUtils'

interface SlotCheckProps {
  /** Activité modifiée, pour ne pas la comparer à elle-même. */
  id?: string
  date: string
  time: string
  duration?: number
  travel?: number
  onPick: (time: string) => void
}

/** Pendant la saisie : ce qui gêne à cette heure, et où ça tiendrait. Pour information, rien n'empêche d'enregistrer. */
export function SlotCheck({ id, date, time, duration, travel, onPick }: SlotCheckProps) {
  const { items, ready } = useAgendaItems(shiftDate(date, -1), shiftDate(date, 1))
  const others = items.filter(i => i.id !== id)
  const draft = draftItem({ id, date, time, duration, travel })
  const clashes = ready && draft ? clashesWith(draft, others) : []
  const free = draft && clashes.length > 0 ? nearestFree(draft, others, { date: todayStr(), time: format(new Date(), 'HH:mm') }) : []

  return (
    <div className="slot-check" role="status">
      {clashes.length > 0 && (
        <>
          {clashes.map(({ item, travelOnly }) => (
            <p key={item.id}>
              {travelOnly ? 'Trajet en conflit avec' : 'Conflit avec'} <strong>{item.title}</strong>, {formatRange(item.start, item.end)}
            </p>
          ))}
          {free.length > 0 ? (
            <div className="appt-chips">
              <span>Libre à</span>
              {free.map(m => <button key={m} type="button" onClick={() => onPick(toTime(m))}>{toTime(m)}</button>)}
            </div>
          ) : <p>Rien de libre ce jour-là pour cette durée.</p>}
        </>
      )}
    </div>
  )
}
