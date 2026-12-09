/**
 * Regras dos lançamentos recorrentes — módulo compartilhado (NÃO é hook: nome
 * sem `.pb.js`, então o PocketBase não o carrega sozinho).
 *
 * Como o runtime é PocketBase 0.36.7, aqui NÃO existe `load()` (medido em
 * 09/12/2026: `ReferenceError: load is not defined`, e por isso o cron antigo e
 * as rotas /backend/v1/api/* nunca chegaram a rodar). O caminho que funciona,
 * medido no mesmo binário, é `require(__hooks + '/recorrentes_regras.js')`
 * dentro do callback — e é o que o cron e o hook da coleção usam.
 *
 * REGRA DA JANELA (ordem do dono, 09/12/2026): o modelo tem `mes_inicio` e
 * `mes_fim` ('AAAA-MM'; fim vazio = nunca termina), inclusive nos dois.
 * `data_inicial` guarda o DIA do lançamento. A próxima geração é sempre a
 * primeira data da janela que ainda não foi gerada; janela terminada = campo
 * vazio (o modelo para).
 */

/** 'AAAA-MM' de uma data 'AAAA-MM-DD...' ('' quando vazia). */
function mesDeData(iso) {
  return iso ? String(iso).slice(0, 7) : ''
}

/**
 * Data do PocketBase a partir de 'AAAA-MM-DD', SEMPRE ao meio-dia UTC:
 * meia-noite UTC volta um dia em fuso negativo (Brasil).
 */
function dataMeioDia(iso) {
  return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
}

/** 'AAAA-MM-DD' de ano/mês/dia, com o dia limitado ao último dia do mês. */
function dataNoMes(ano, mes, dia) {
  var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  var d = dia > ultimoDia ? ultimoDia : dia
  var m = mes < 10 ? '0' + mes : '' + mes
  var dd = d < 10 ? '0' + d : '' + d
  return ano + '-' + m + '-' + dd
}

/**
 * Avança uma data 'AAAA-MM-DD' conforme a frequência.
 * semanal: +7 dias; mensal: +1 mês (dia limitado ao último do mês);
 * anual: +1 ano (29/fev vira 28/fev). Qualquer outro valor: +1 mês.
 */
function avancarDataISO(iso, frequencia) {
  var partes = String(iso).slice(0, 10).split('-')
  var ano = parseInt(partes[0], 10)
  var mes = parseInt(partes[1], 10)
  var dia = parseInt(partes[2], 10)
  if (frequencia === 'semanal') {
    var d = new Date(Date.UTC(ano, mes - 1, dia))
    d.setUTCDate(d.getUTCDate() + 7)
    return d.toISOString().slice(0, 10)
  }
  if (frequencia === 'anual') {
    ano += 1
  } else {
    mes += 1
    if (mes > 12) {
      mes = 1
      ano += 1
    }
  }
  return dataNoMes(ano, mes, dia)
}

/** Janela válida: meses AAAA-MM (vazios permitidos) e fim nunca antes do início. */
function janelaValida(mesInicio, mesFim) {
  var formato = /^\d{4}-(0[1-9]|1[0-2])$/
  if (mesInicio && !formato.test(mesInicio)) return false
  if (mesFim && !formato.test(mesFim)) return false
  if (mesInicio && mesFim && mesFim < mesInicio) return false
  return true
}

/**
 * Primeira geração que ainda NÃO foi feita, dentro da janela de meses
 * [mesInicio, mesFim] — inclusive nos dois; mesFim '' = sem limite.
 *
 * - nunca antes de data_inicial (o dia do lançamento é o dela);
 * - pula tudo o que já foi gerado (`ultimo`, '' quando nada);
 * - devolve '' quando a janela já terminou: não há mais o que gerar.
 */
function proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia) {
  if (!dataInicial) return ''
  var inicio = mesInicio || mesDeData(dataInicial)
  var atual = String(dataInicial).slice(0, 10)
  var limite = String(ultimo || '').slice(0, 10)
  var passos = 0
  while (mesDeData(atual) < inicio) {
    if (++passos > 4000) return ''
    atual = avancarDataISO(atual, frequencia)
  }
  while (limite !== '' && atual <= limite) {
    if (++passos > 4000) return ''
    atual = avancarDataISO(atual, frequencia)
  }
  if (mesFim && mesDeData(atual) > mesFim) return ''
  return atual
}

/** Data ('AAAA-MM-DD') do último lançamento gerado por este modelo ('' nada). */
function ultimaGeracaoDoModelo(app, idModelo) {
  try {
    var achados = app.findRecordsByFilter(
      'lancamentos_user',
      'recorrente_id = "' + idModelo + '"',
      '-data',
      1,
      0,
    )
    return achados.length > 0 ? String(achados[0].getString('data') || '').slice(0, 10) : ''
  } catch (_) {
    return ''
  }
}

/**
 * Recalcula `proxima_geracao` do registro a partir da janela e do último
 * lançamento já gerado. NÃO salva — quem chama decide.
 * Devolve a data calculada ('' = janela terminou).
 */
function recalcular(app, registro) {
  var dataInicial = String(registro.getString('data_inicial') || '').slice(0, 10)
  var mesInicio = String(registro.getString('mes_inicio') || '') || mesDeData(dataInicial)
  var mesFim = String(registro.getString('mes_fim') || '')
  var frequencia = String(registro.getString('frequencia') || '') || 'mensal'
  var ultimo = ultimaGeracaoDoModelo(app, registro.id)
  var proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)
  registro.set('mes_inicio', mesInicio)
  registro.set('proxima_geracao', dataMeioDia(proxima))
  return proxima
}

/** Já existe lançamento gerado deste modelo nesta data? */
function lancamentoDoModeloExiste(app, idModelo, dataISO) {
  var filtro =
    'recorrente_id = "' +
    idModelo +
    '" && data >= "' +
    dataISO +
    ' 00:00:00.000Z" && data <= "' +
    dataISO +
    ' 23:59:59.000Z"'
  try {
    return app.findRecordsByFilter('lancamentos_user', filtro, '', 1, 0).length > 0
  } catch (_) {
    return false
  }
}

/** Cria o lançamento do modelo para a data indicada (meio-dia UTC). */
function criarLancamentoDoModelo(app, modelo, dataISO) {
  var registro = new Record(app.findCollectionByNameOrId('lancamentos_user'))
  registro.set('user_id', modelo.getString('user_id'))
  registro.set('data', dataMeioDia(dataISO))
  registro.set('descricao', modelo.getString('descricao'))
  registro.set('valor', modelo.getFloat('valor'))
  registro.set('tipo', modelo.getString('tipo'))
  registro.set('recorrente_id', modelo.id)
  var categoriaId = modelo.getString('categoria_id')
  if (categoriaId !== '') registro.set('categoria_id', categoriaId)
  var contaId = modelo.getString('conta_id')
  if (contaId !== '') registro.set('conta_id', contaId)
  var cartaoId = modelo.getString('cartao_id')
  if (cartaoId !== '') registro.set('cartao_id', cartaoId)
  app.save(registro)
  return registro
}

/**
 * Gera os lançamentos devidos até `hoje` ('AAAA-MM-DD') para UM modelo.
 * Idempotente: não cria duas vezes para a mesma data (checagem + recuo pelo
 * último já gerado). Devolve { criados, datas, proxima, ultimo }.
 * NÃO salva o modelo; o chamador grava `proxima_geracao`.
 */
function gerarDevidos(app, modelo, hoje) {
  var dataInicial = String(modelo.getString('data_inicial') || '').slice(0, 10)
  var mesInicio = String(modelo.getString('mes_inicio') || '') || mesDeData(dataInicial)
  var mesFim = String(modelo.getString('mes_fim') || '')
  var frequencia = String(modelo.getString('frequencia') || '') || 'mensal'
  var ultimo = ultimaGeracaoDoModelo(app, modelo.id)
  var proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)
  var criados = 0
  var datas = []
  var guarda = 0
  while (proxima !== '' && proxima <= hoje && guarda < 400) {
    guarda++
    if (!lancamentoDoModeloExiste(app, modelo.id, proxima)) {
      criarLancamentoDoModelo(app, modelo, proxima)
      criados++
      datas.push(proxima)
    }
    ultimo = proxima
    proxima = proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)
  }
  return { criados: criados, datas: datas, proxima: proxima, ultimo: ultimo }
}

module.exports = {
  mesDeData: mesDeData,
  dataMeioDia: dataMeioDia,
  avancarDataISO: avancarDataISO,
  janelaValida: janelaValida,
  proximaGeracao: proximaGeracao,
  ultimaGeracaoDoModelo: ultimaGeracaoDoModelo,
  recalcular: recalcular,
  gerarDevidos: gerarDevidos,
}
