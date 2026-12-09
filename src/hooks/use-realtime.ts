import { useEffect, useRef } from 'react'
import type { RecordModel, RecordSubscription } from 'pocketbase'

import pb from '@/lib/pocketbase/client'

/**
 * Hook for real-time subscriptions to a PocketBase collection.
 * ALWAYS use this hook instead of subscribing inline.
 * Uses the per-listener UnsubscribeFunc so multiple components
 * can safely subscribe to the same collection without conflicts.
 *
 * Generic over the record type: pass your collection's interface as
 * `useRealtime<MyRecord>(...)` to get a typed subscription payload
 * instead of `unknown`.
 *
 * ESCOPO DO USUÁRIO (09/12/2026): o PocketBase já entrega só os registros que
 * a regra de lista da coleção permite (hoje dono-apenas, migração 0047), e a
 * leitura por HTTP de outro usuário foi provada 404. Ainda assim o evento passa
 * por este filtro: se no futuro alguém afrouxar a regra (foi o que a 0046 fez
 * por um dia), o app não pinta na tela o cartão/lançamento de outra conta —
 * ele descarta em silêncio. A lista carregada por `listar()` também filtra por
 * `user_id`; este filtro é a segunda barreira, no caminho do tempo real.
 */
export function useRealtime<TRecord extends RecordModel = RecordModel>(
  collectionName: string,
  callback: (data: RecordSubscription<TRecord>) => void,
  enabled: boolean = true,
) {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    if (!enabled) return

    const meuId = String((pb.authStore.model as { id?: string } | null)?.id || '')

    let unsubscribeFn: (() => Promise<void>) | undefined
    let cancelled = false

    pb.collection<TRecord>(collectionName)
      .subscribe('*', (e) => {
        /* Registro de outra carteira não entra no estado do app. Registro sem
           `user_id` (as coleções compartilhadas, que não têm o campo) passa. */
        const dono = String((e.record as { user_id?: string } | undefined)?.user_id || '')
        if (meuId && dono && dono !== meuId) return
        callbackRef.current(e)
      })
      .then((fn) => {
        if (cancelled) {
          fn().catch(() => {})
        } else {
          unsubscribeFn = fn
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
      if (unsubscribeFn) {
        unsubscribeFn().catch(() => {})
      }
    }
  }, [collectionName, enabled])
}

export default useRealtime
