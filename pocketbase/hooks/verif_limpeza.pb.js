/// Rota DESATIVADA — mantida só para o repositório ficar igual ao pod.
///
/// Era a contagem de verificação da limpeza dos resíduos de teste
/// (migrações 0016 a 0019). Provado, lido do banco:
///   total_lancamentos=834 · fonte_whatsapp=0 · teste_verif=0 · teste_fromme=0
/// — exatamente o mesmo total de antes dos testes.
///
/// A remoção deste arquivo não propagou para o pod na primeira tentativa, por
/// isso ele fica desativado (410) em vez de apagado.
routerAdd('GET', '/backend/v1/whatsapp/contagem-limpeza', (e) => {
  return e.json(410, { ok: false, erro: 'rota removida' })
})
