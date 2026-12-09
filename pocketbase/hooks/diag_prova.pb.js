/// GET /backend/v1/diag/prova — DESATIVADA (09/12/2026).
///
/// Esta rota existiu só para MEDIR, nesta rodada: contagens da limpeza da 0048
/// e as somas de dez/2026 da carteira do dono, sem expor registro nenhum.
/// A medição terminou e o resultado está no laudo
/// `artifacts/entrega-81359-saldo-e-escrita-09-12.md`.
///
/// Ela é mantida registrada aqui, respondendo 410 (Gone), em vez de apagada: o
/// PocketBase carrega os hooks na subida e apagar o arquivo NÃO desregistra a
/// rota no processo que já está no ar — foi exatamente o que aconteceu (arquivo
/// apagado, rota ainda respondendo 200). Com o arquivo de volta e sem nenhuma
/// leitura, a rota não tem como devolver dado, nem antes nem depois do reload.
routerAdd(
  'GET',
  '/backend/v1/diag/prova',
  (e) => {
    return e.json(410, {
      ok: false,
      erro: 'rota de diagnostico desativada; ver artifacts/entrega-81359-saldo-e-escrita-09-12.md',
    })
  },
  $apis.requireAuth(),
)
