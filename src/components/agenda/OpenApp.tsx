import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { findAddress, patience } from '@/lib/openApp'

export interface LinkedApp {
  name: string
  href: string
  /** La même page par WireGuard : l'adresse de la maison n'y répond pas. */
  vpn?: string
}

const ANDROID = /Android/.test(navigator.userAgent)

/** Ouvre l'autre app. Sur le téléphone, avec deux adresses, on n'ouvre que celle qui répond : jamais de page vide. */
export function OpenApp({ name, href, vpn }: LinkedApp) {
  const [state, setState] = useState<'' | 'accord' | 'cherche' | 'silence' | 'refus'>('')
  const choose = ANDROID && vpn ? vpn : undefined
  const busy = state === 'accord' || state === 'cherche'

  async function open(vpnUrl: string) {
    const { asks, timeout } = await patience()
    setState(asks ? 'accord' : 'cherche')
    const found = await findAddress([href, vpnUrl], timeout)
    if (found === 'silence' || found === 'refus') return setState(found)
    setState('')
    window.location.href = found
  }

  if (!choose) return (
    <div className="activity-app">
      {/* Sur Android, pas de nouvel onglet : depuis l'app installée, Firefox l'ouvre vide */}
      <a href={href} target={ANDROID ? undefined : '_blank'} rel="noopener noreferrer" className="btn-ghost">
        Ouvrir {name} <ExternalLink size={15} aria-hidden="true" />
      </a>
    </div>
  )
  return (
    <div className="activity-app">
      {state !== 'refus' && (
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => open(choose)}>
          {busy ? 'Connexion…' : state === 'silence' ? 'Réessayer' : `Ouvrir ${name}`}
          {!state && <ExternalLink size={15} aria-hidden="true" />}
        </button>
      )}
      <small role="status">
        {state === 'accord' ? 'Chrome demande l’accès au réseau local : accepte, une seule fois.'
          : state === 'silence' ? `${name} ne répond pas. Connecte-toi au Wi-Fi de la maison, ou active WireGuard.`
          : state === 'refus' ? `Pour ouvrir ${name}, comment es-tu connecté ?`
          : ''}
      </small>
      {state === 'refus' && (
        <div className="activity-choice">
          <a href={href} className="btn-ghost">Wi-Fi maison</a>
          <a href={choose} className="btn-ghost">WireGuard</a>
        </div>
      )}
    </div>
  )
}
