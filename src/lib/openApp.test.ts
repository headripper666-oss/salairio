import { afterEach, describe, expect, it, vi } from 'vitest'
import { findAddress } from './openApp'

const HOME = 'http://192.168.1.10/', VPN = 'http://10.0.0.1/'
/** Adresse qui répond après `ms`, qui refuse tout de suite (0), ou qui ne répond jamais (null). */
function network(delays: Record<string, number | null>) {
  vi.stubGlobal('fetch', vi.fn((url: string, { signal }: { signal: AbortSignal }) => new Promise((ok, ko) => {
    const ms = delays[url]
    if (ms === 0) ko(new TypeError('refusé'))
    else if (ms) setTimeout(ok, ms)
    signal.addEventListener('abort', () => ko(signal.reason))
  })))
}

describe('findAddress', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('prend l’adresse qui répond, à la maison ou par WireGuard', async () => {
    network({ [HOME]: 5, [VPN]: null })
    expect(await findAddress([HOME, VPN], 50)).toBe(HOME)
    network({ [HOME]: null, [VPN]: 5 })
    expect(await findAddress([HOME, VPN], 50)).toBe(VPN)
  })

  it('distingue l’absence de réponse du refus du navigateur', async () => {
    network({ [HOME]: null, [VPN]: null })
    expect(await findAddress([HOME, VPN], 20)).toBe('silence')
    network({ [HOME]: null, [VPN]: 0 })
    expect(await findAddress([HOME, VPN], 20)).toBe('silence')
    network({ [HOME]: 0, [VPN]: 0 })
    expect(await findAddress([HOME, VPN], 20)).toBe('refus')
  })
})
