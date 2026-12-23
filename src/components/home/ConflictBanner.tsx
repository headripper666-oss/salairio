import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useConflicts } from '@/hooks/useAgenda'
import { formatDay } from '@/engine/agenda'

/** Sur l'accueil, seulement s'il reste des conflits à régler ; ouvre leur liste dans l'Agenda. */
export function ConflictBanner() {
  const { open, ready } = useConflicts()
  if (!ready || open.length === 0) return null
  return (
    <Link to="/agenda" state={{ conflicts: true }} className="conflict-banner">
      <span>
        <strong>{open.length} conflit{open.length > 1 ? 's' : ''} à régler</strong>
        <small>{open.length > 1 ? 'Le premier ' : ''}{formatDay(open[0].b.date)}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  )
}
