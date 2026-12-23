/**
 * Première des adresses qui répond. 'silence' : aucune n'a répondu à temps.
 * 'refus' : le navigateur ne laisse pas essayer (Firefox, ou accès au réseau local refusé dans Chrome).
 */
export async function findAddress(urls: string[], timeout: number): Promise<string> {
  const signal = AbortSignal.timeout(timeout)
  const tries = urls.map(url => fetch(url, { mode: 'no-cors', cache: 'no-store', signal }).then(() => url))
  return Promise.any(tries).catch((e: AggregateError) => e.errors.some(x => x?.name === 'TimeoutError') ? 'silence' : 'refus')
}

/** 3 s suffisent, sauf la première fois : Chrome demande d'abord l'accès au réseau local. */
export async function patience(): Promise<{ asks: boolean; timeout: number }> {
  for (const name of ['local-network', 'local-network-access']) {
    const state = await navigator.permissions?.query({ name: name as PermissionName }).then(p => p.state, () => null)
    if (state) return { asks: state === 'prompt', timeout: state === 'prompt' ? 20_000 : 3_000 }
  }
  return { asks: false, timeout: 3_000 }
}
