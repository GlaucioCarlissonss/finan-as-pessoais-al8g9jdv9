/// Rota DESATIVADA — mantida só para o repositório ficar igual ao pod.
///
/// Era a contagem de verificação da limpeza (migrações 0016 a 0021).
/// Provado, lido do banco em 06/12: total=835 · fonte_whatsapp=1 (só o
/// lançamento real do dono, wa:3A1A7FC4A0B68CD4A326) · suspeitos=0.
routerAdd('GET', '/backend/v1/whatsapp/contagem-limpeza', (e) => {
  return e.json(410, { ok: false, erro: 'rota removida' })
})
