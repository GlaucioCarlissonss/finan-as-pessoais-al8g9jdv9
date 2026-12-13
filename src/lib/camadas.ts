/* Destravamento da tela — rede de segurança da pilha de camadas.
 *
 * Defeito medido em 13/12/2026 (defeito A): com o detalhe (Camada, z=51) e o
 * diálogo de alcance (Radix, z=50) abertos, fechar o DETALHE pelo X deixava
 * `body.style.pointerEvents = 'none'` e `overflow = 'hidden'` — a tela morta.
 * O Radix devolve, ao fechar, o valor de pointer-events que ele mesmo leu na
 * abertura, e a camada que travou a rolagem já tinha desmontado.
 *
 * A regra, em uma frase: quando NÃO existe nenhum diálogo na tela, o body não
 * tem motivo para ficar travado.
 *
 * Três gatilhos, porque fechar um diálogo pode acontecer de três jeitos:
 *   1. `restaurarTela()` chamado pela limpeza de cada Camada;
 *   2. um ouvinte de `pointerup`/`keydown` (o fechamento termina no mesmo gesto);
 *   3. um MutationObserver no body (pega a desmontagem que o Radix faz sozinho,
 *      inclusive devolvendo `pointer-events: none`).
 *
 * Nunca mexe em nada enquanto há diálogo montado: aí a trava é de quem está na
 * tela, e destravar no meio deixaria a tela de trás rolar por baixo do modal.
 */

/** Existe algum diálogo (camada flutuante, Radix ou alertdialog) montado? */
export function temDialogoNaTela(): boolean {
  return document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length > 0
}

/** O body está travado por alguém? */
function corpoTravado(): boolean {
  const b = document.body
  return Boolean(
    b.style.pointerEvents || b.style.overflow || (b.dataset.camadas && b.dataset.camadas !== '0'),
  )
}

/**
 * Devolve o body ao normal quando a última camada saiu.
 * Idempotente e seguro: chamar duas vezes (ou com diálogo aberto) não faz nada.
 */
export function restaurarTela(): void {
  if (temDialogoNaTela()) return
  const b = document.body
  if (b.style.pointerEvents) b.style.pointerEvents = ''
  if (b.style.overflow) b.style.overflow = ''
  if (b.dataset.camadas && b.dataset.camadas !== '0') b.dataset.camadas = '0'
}

let instalado = false

/**
 * Liga os três gatilhos. Chamado pela primeira Camada que monta; a partir daí
 * vale para a aplicação inteira.
 */
export function instalarRestaurador(): void {
  if (instalado) return
  instalado = true

  const verificar = () => {
    // Depois do ciclo do React/Radix: o cleanup deles chega no mesmo tick.
    setTimeout(() => {
      if (corpoTravado()) restaurarTela()
    }, 0)
  }

  document.addEventListener('pointerup', verificar, true)
  document.addEventListener('keydown', verificar, true)

  /* A desmontagem do diálogo é a pista mais direta: assim que o último
     `[role=dialog]` sai do DOM, se o body ficou travado, destrava. */
  new MutationObserver(() => {
    if (!corpoTravado()) return
    if (temDialogoNaTela()) return
    restaurarTela()
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['role', 'data-state'],
  })
}
