import { useEffect, useState } from 'react'
import { Calendar } from 'lucide-react'
import { useGoogleCalendar } from '@/hooks/useGoogleCalendar'
import { loadGISScript } from '@/services/googleCalendar'
import { useGoogleSyncStore } from '@/store/googleSyncStore'

/** S'affiche quand un rendez-vous change alors que la session Google a expiré. */
export function GoogleReconnectDialog() {
  const { connect } = useGoogleCalendar()
  const { isPromptOpen, closePrompt, reset } = useGoogleSyncStore()
  const [isConnecting, setIsConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Déconnexion de Salairio : ne rien envoyer dans l'agenda du compte suivant
  useEffect(() => reset, [reset])

  // Chargé d'avance : le navigateur bloque la fenêtre Google si elle s'ouvre trop longtemps après le clic
  useEffect(() => {
    if (isPromptOpen) loadGISScript().catch(() => {})
  }, [isPromptOpen])

  if (!isPromptOpen) return null

  function close() {
    setError(null)
    closePrompt()
  }

  async function reconnect() {
    setIsConnecting(true)
    setError(null)
    try {
      await connect()
      if (useGoogleSyncStore.getState().pending.length === 0) close()
      else setError('Google Agenda n\'a pas tout reçu. Réessaie.')
    } catch (err) {
      setError('Connexion annulée ou échouée. Réessaie.')
      console.error('[GoogleCalendar] reconnect:', err)
    } finally {
      setIsConnecting(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', zIndex: 200, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '1rem', paddingBottom: 'calc(var(--nav-height-mobile) + env(safe-area-inset-bottom, 0px) + 1rem)' }}>
      <div role="dialog" aria-modal="true" aria-labelledby="google-reconnect-title" style={{ width: '100%', maxWidth: 360, background: 'var(--paper-2)', border: '1px solid var(--rule)', borderRadius: 20, padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <h3 id="google-reconnect-title" style={{ fontWeight: 700, color: 'var(--ink)', margin: 0, fontSize: '1rem' }}>Google Agenda est déconnecté</h3>
        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
          C'est bien enregistré dans Salairio. Reconnecte-toi pour mettre aussi Google Agenda à jour.
        </p>
        {error && <p role="alert" style={{ margin: 0, fontSize: '0.82rem', color: 'var(--rose)' }}>{error}</p>}
        <button
          type="button"
          onClick={reconnect}
          disabled={isConnecting}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%', padding: '0.95rem', borderRadius: 12, border: 'none', background: 'var(--amber)', color: '#1d1a17', fontSize: '1rem', fontWeight: 700, cursor: isConnecting ? 'default' : 'pointer', opacity: isConnecting ? 0.6 : 1 }}
        >
          <Calendar size={18} />
          {isConnecting ? 'Connexion en cours…' : 'Se reconnecter'}
        </button>
        <button
          type="button"
          onClick={close}
          style={{ width: '100%', padding: '0.6rem', border: 'none', background: 'transparent', color: 'var(--ink-3)', fontSize: '0.88rem', cursor: 'pointer' }}
        >
          Plus tard
        </button>
      </div>
    </div>
  )
}
