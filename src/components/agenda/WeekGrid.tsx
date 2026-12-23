import { dayStart, formatRange, type AgendaItem } from '@/engine/agenda'
import { toTime } from '@/engine/appointments'
import { STATUS_STYLES } from '@/utils/colorUtils'

const HOUR = 42

interface WeekGridProps {
  week: string[]
  items: AgendaItem[]
  conflicting: Set<string>
  selected: string
  onSelect: (item: AgendaItem) => void
}

/** La semaine à l'échelle, sur ordinateur : un vide à l'écran est un vrai créneau libre. */
export function WeekGrid({ week, items, conflicting, selected, onSelect }: WeekGridProps) {
  const local = (i: AgendaItem, m: number) => m - dayStart(i.date)
  const from = Math.floor(Math.min(7 * 60, ...items.map(i => local(i, i.start))) / 60)
  const to = Math.min(24, Math.ceil(Math.max(22 * 60, ...items.map(i => local(i, i.end))) / 60))
  const y = (minutes: number) => (Math.min(to * 60, Math.max(from * 60, minutes)) / 60 - from) * HOUR
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i)

  return (
    <div className="week-grid" style={{ height: (to - from) * HOUR, '--hour': `${HOUR}px` } as React.CSSProperties}>
      <div className="week-hours" aria-hidden="true">
        {hours.map(h => <span key={h} style={{ top: (h - from) * HOUR }}>{h} h</span>)}
      </div>
      {week.map(date => (
        <div key={date} className={`week-col${date === selected ? ' week-col--on' : ''}`}>
          {items.filter(i => i.date === date).map((i, n, day) => {
            const top = y(local(i, i.start)), height = Math.max(20, y(local(i, i.end)) - top)
            // Deux activités à la même heure : la seconde se décale pour laisser lire la première
            const shifted = i.kind !== 'travail' && day.slice(0, n).some(o => o.kind !== 'travail' && o.end > i.start)
            const s = i.status && STATUS_STYLES[i.status]
            return (
              <div key={i.id}>
                {i.kind === 'rdv' && (
                  <div className="week-travel" style={{ top: y(local(i, i.busyStart)), height: y(local(i, i.busyEnd)) - y(local(i, i.busyStart)) }} />
                )}
                <button
                  type="button"
                  className={`week-block week-block--${i.kind}${i.flexible ? ' week-block--flexible' : ''}${conflicting.has(i.id) ? ' week-block--conflict' : ''}${height < 38 ? ' week-block--short' : ''}`}
                  style={{ top, height, ...(shifted && { left: '50%' }), ...(s && { background: s.bgCell, borderColor: s.borderColor }) }}
                  onClick={() => onSelect(i)}
                  title={`${i.title}, ${formatRange(i.start, i.end)}`}
                >
                  <strong>{i.title}</strong>
                  <span>{toTime(i.start)}</span>
                </button>
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}
