/// Rota DESATIVADA — mantida só para o repositório ficar igual ao pod.
///
/// Era a leitura de cartões para conferir o "cartão em branco" (a API pública
/// devolve vazio por RLS, só o servidor enxerga). O diagnóstico está fechado;
/// a remoção do arquivo não propagou para o pod, então ela fica como 410 Gone.
routerAdd('GET', '/backend/v1/whatsapp/ver-cartoes', (e) => {
  return e.json(410, { ok: false, erro: 'rota removida' })
})
