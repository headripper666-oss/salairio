import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { DEFAULT_TRAVEL, formatDuration } from '@/engine/appointments'
import { formatDay, formatRange, type AgendaItem, type Conflict } from '@/engine/agenda'
import type { Appointment } from '@/types/firestore'

const DURATIONS = [30, 45, 60, 90, 120]

interface ConflictListProps {
  conflicts: Conflict[]
  accepted: Conflict[]
  defaultOpen: boolean
  onSelect: (item: AgendaItem) => void
  onDuration: (appt: Appointment, minutes: number) => void
  onAccept: (key: string, value: boolean) => void
}

const appts = (c: Conflict) => [c.a, c.b].flatMap(i => (i.appt ? [i.appt] : []))

function travelText({ travelMinutes }: Appointment) {
  if (travelMinutes === undefined) return `, avec ${DEFAULT_TRAVEL} min de trajet par défaut`
  return travelMinutes > 0 ? `, avec ${formatDuration(travelMinutes)} de trajet` : ''
}

function Line({ item }: { item: AgendaItem }) {
  return (
    <p className="conflict-line">
      <span className="agenda-time">{formatRange(item.start, item.end)}</span>
      <span>
        {item.title}
        {item.appt && <small>Bloqué {formatRange(item.busyStart, item.busyEnd)}{travelText(item.appt)}</small>}
      </span>
    </p>
  )
}

/** Conflits à venir. Repliée sur téléphone, pour laisser la place à la journée. */
export function ConflictList({ conflicts, accepted, defaultOpen, onSelect, onDuration, onAccept }: ConflictListProps) {
  const [open, setOpen] = useState(defaultOpen)
  const [showAccepted, setShowAccepted] = useState(false)
  const n = conflicts.length

  return (
    <section aria-label="Conflits d'horaires">
      {n === 0 ? (
        <p className="agenda-quiet">Aucun conflit dans les 60 prochains jours.</p>
      ) : (
        <div className="conflicts">
          <button type="button" className="conflicts-head" aria-expanded={open} onClick={() => setOpen(o => !o)}>
            {n} conflit{n > 1 ? 's' : ''} à régler
            <ChevronDown size={18} aria-hidden="true" />
          </button>
          {open && conflicts.map(c => (
            <article key={c.key} className="conflict">
              <h3>{formatDay(c.b.date)}</h3>
              <Line item={c.a} />
              <Line item={c.b} />
              {appts(c).filter(a => a.durationMinutes === undefined).map(a => (
                <div key={a.id} className="appt-chips" role="group" aria-label={`Durée de ${a.title}`}>
                  <span className="conflict-ask">Combien de temps dure « {a.title} » ?</span>
                  {DURATIONS.map(d => <button key={d} type="button" onClick={() => onDuration(a, d)}>{formatDuration(d)}</button>)}
                </div>
              ))}
              <div className="conflict-actions">
                {[c.a, c.b].filter(i => i.kind !== 'travail').map(i => (
                  <button key={i.id} type="button" className="btn-primary" onClick={() => onSelect(i)}>
                    {i.kind === 'sport' ? "Changer l'heure du sport" : i.kind === 'menage' ? "Changer l'heure du ménage" : appts(c).length > 1 ? `Modifier « ${i.title} »` : 'Modifier le rendez-vous'}
                  </button>
                ))}
                <button type="button" className="btn-ghost" onClick={() => onAccept(c.key, true)}>C'est voulu</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {accepted.length > 0 && (
        <div className="agenda-quiet">
          <button type="button" className="agenda-link" aria-expanded={showAccepted} onClick={() => setShowAccepted(s => !s)}>
            {accepted.length} conflit{accepted.length > 1 ? 's' : ''} accepté{accepted.length > 1 ? 's' : ''}
          </button>
          {showAccepted && accepted.map(c => (
            <p key={c.key} className="conflict-accepted">
              <span>{formatDay(c.b.date)} : {c.a.title} et {c.b.title}</span>
              <button type="button" className="agenda-link" onClick={() => onAccept(c.key, false)}>À régler finalement</button>
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
