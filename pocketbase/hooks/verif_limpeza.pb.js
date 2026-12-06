/// Rota DESATIVADA — mantida só para o repositório ficar igual ao pod.
///
/// Era a contagem de verificação da limpeza dos resíduos de teste (0016/0017/
/// 0018). A limpeza já foi provada: total=834, fonte_whatsapp=0, teste=0.
/// A remoção do arquivo não propagou para o pod, então a rota fica aqui
/// respondendo 410 Gone — inofensiva, protegida pelo apikey do webhook.
routerAdd('GET', '/backend/v1/whatsapp/contagem-limpeza', (e) => {
  return e.json(410, { ok: false, erro: 'rota removida' })
})
