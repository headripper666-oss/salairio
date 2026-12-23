import { Plus } from 'lucide-react'
import { DEFAULT_TRAVEL, formatDuration, toTime } from '@/engine/appointments'
import { dayStart, formatRange, sportTitle, type AgendaItem } from '@/engine/agenda'
import { STATUS_STYLES } from '@/utils/colorUtils'
import type { Appointment, CalendarDay, SportSession } from '@/types/firestore'

interface DayPlanProps {
  date: string
  day?: CalendarDay
  items: AgendaItem[]
  free: { start: number; end: number }[]
  untimed: Appointment[]
  untimedSport?: SportSession
  /** Activités qui font partie d'un conflit à régler. */
  conflicting: Set<string>
  onSelect: (item: AgendaItem) => void
  onEdit: (appt: Appointment) => void
  onSport: (session: SportSession) => void
  onAdd: (time: string) => void
  onOpenDay: () => void
}

/** La journée dans l'ordre : ce qui est prévu, et les créneaux libres entre deux. */
export function DayPlan({ date, day, items, free, untimed, untimedSport, conflicting, onSelect, onEdit, onSport, onAdd, onOpenDay }: DayPlanProps) {
  const rows = [
    ...items.map(item => ({ start: item.start, item, slot: null })),
    ...free.map(slot => ({ start: slot.start, item: null, slot })),
  ].sort((a, b) => a.start - b.start)

  return (
    <ul className="day-plan">
      {!items.some(i => i.kind === 'travail') && (
        <li>
          <button type="button" className="plan-row plan-row--day" onClick={onOpenDay}>
            <span className="agenda-time">Poste</span>
            <span>{day && day.status !== 'vide' ? STATUS_STYLES[day.status].label : 'Aucun'}</span>
          </button>
        </li>
      )}

      {rows.map(({ item, slot }) => {
        if (slot) {
          // Après le travail ou le sport, laisser le temps du trajet si le créneau le permet
          const needsTravel = items.some(i => i.kind !== 'rdv' && !i.flexible && i.end === slot.start) && slot.start + DEFAULT_TRAVEL < slot.end
          const time = slot.start - dayStart(date) + (needsTravel ? DEFAULT_TRAVEL : 0)
          return (
            <li key={`libre-${slot.start}`}>
              <button type="button" className="plan-row plan-row--free" onClick={() => onAdd(toTime(time))} aria-label={`Libre ${formatRange(slot.start, slot.end)}, ajouter quelque chose`}>
                <span className="agenda-time">{formatRange(slot.start, slot.end)}</span>
                <span>Libre, {formatDuration(slot.end - slot.start)}</span>
                <Plus size={16} aria-hidden="true" />
              </button>
            </li>
          )
        }
        const { appt, status } = item!
        return (
          <li key={item!.id}>
            <button
              type="button"
              className={`plan-row plan-row--${item!.kind}${item!.flexible ? ' plan-row--flexible' : ''}`}
              style={status && { background: STATUS_STYLES[status].bgCell, borderColor: STATUS_STYLES[status].borderColor }}
              onClick={() => onSelect(item!)}
            >
              <span className="agenda-time">{formatRange(item!.start, item!.end)}</span>
              <span>
                {item!.title}
                {appt && <small>Bloqué {formatRange(item!.busyStart, item!.busyEnd)}</small>}
                {appt && appt.durationMinutes === undefined && <small>Durée inconnue, comptée 1 h</small>}
                {item!.sport?.slot && <small>Séance à choisir dans MuscuFlow</small>}
                {item!.chore && <small>{item!.flexible ? 'Placé par TaskFlow' : 'Bloqué'}</small>}
                {conflicting.has(item!.id) && <small className="plan-conflict">En conflit</small>}
              </span>
            </button>
          </li>
        )
      })}

      {untimedSport && (
        <li>
          <button type="button" className="plan-row plan-row--sport" onClick={() => onSport(untimedSport)}>
            <span className="agenda-time">Sans heure</span>
            <span>{sportTitle(untimedSport)}<small>{formatDuration(untimedSport.durationMinutes)}</small></span>
          </button>
        </li>
      )}

      {untimed.map(appt => (
        <li key={appt.id}>
          <button type="button" className="plan-row plan-row--rdv" onClick={() => onEdit(appt)}>
            <span className="agenda-time">Sans heure</span>
            <span>{appt.title}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
