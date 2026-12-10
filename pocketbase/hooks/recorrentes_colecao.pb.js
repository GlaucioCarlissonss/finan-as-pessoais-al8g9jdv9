/**
 * Regra de servidor dos modelos recorrentes (coleção `recorrentes`).
 *
 * POR QUE ESTE ARQUIVO EXISTE (defeito provado, 09/12/2026): a tela criava o
 * modelo sem `proxima_geracao` (src/lib/recorrentes.ts não enviava o campo) e o
 * cron filtra `proxima_geracao <= hoje` — campo vazio nunca casa, então as duas
 * recorrências do dono nunca geraram nada. Corrigir só a tela deixaria a regra
 * na interface; esta é a mesma regra no SERVIDOR, valendo para qualquer cliente.
 *
 *   - create: `mes_inicio` cai para o mês de `data_inicial`, `mes_fim` vazio =
 *     nunca, e `proxima_geracao` = primeira data da janela;
 *   - EXCEÇÃO DO CREATE (09/12/2026 — "recorrência na hora de salvar"): se o
 *     corpo já traz uma `proxima_geracao` POSTERIOR à primeira data da janela,
 *     ela é respeitada. É o caso do modelo criado junto com um lançamento que
 *     já entrou: o primeiro mês está lançado e não pode ser gerado de novo.
 *     Uma data depois de `mes_fim` vira vazio (o vazio é como o cron representa
 *     "a janela terminou");
 *   - update: quando `data_inicial`, `frequencia`, `mes_inicio` ou `mes_fim`
 *     mudam, `proxima_geracao` é recalculada a partir do último lançamento já
 *     gerado (nunca antes dele, nunca fora da janela, '' se a janela acabou);
 *     um update que mexe SÓ em `proxima_geracao` passa como veio — é assim que
 *     a tela avança o modelo depois de salvar o lançamento;
 *   - janela inválida (formato ou fim antes do início) é RECUSADA.
 *
 * JSVM: toda a regra é repetida DENTRO de cada callback. Não existe `load()` no
 * PocketBase 0.36.7 (`ReferenceError`) e `require` de arquivo do projeto dá
 * "Invalid module" no Skip (medido 09/12/2026) — declarações de nível superior
 * também não chegam ao callback.
 */
onRecordCreateRequest((e) => {
  var rec = e.record

  function mesDeData(iso) {
    return iso ? String(iso).slice(0, 7) : ''
  }
  function dataNoMes(ano, mes, dia) {
    var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    var d = dia > ultimoDia ? ultimoDia : dia
    return ano + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (d < 10 ? '0' + d : d)
  }
  function avancar(iso, frequencia) {
    var p = String(iso).slice(0, 10).split('-')
    var ano = parseInt(p[0], 10)
    var mes = parseInt(p[1], 10)
    var dia = parseInt(p[2], 10)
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
  function proximaGeracao(dataInicial, mesInicio, mesFim, frequencia) {
    if (!dataInicial) return ''
    var inicio = mesInicio || mesDeData(dataInicial)
    var atual = String(dataInicial).slice(0, 10)
    var passos = 0
    while (mesDeData(atual) < inicio) {
      if (++passos > 4000) return ''
      atual = avancar(atual, frequencia)
    }
    if (mesFim && mesDeData(atual) > mesFim) return ''
    return atual
  }
  function dataMeioDia(iso) {
    return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
  }

  var dataInicial = String(rec.getString('data_inicial') || '').slice(0, 10)
  if (dataInicial === '') throw new BadRequestError('Informe a data do lançamento.')
  var mesInicio = String(rec.getString('mes_inicio') || '') || mesDeData(dataInicial)
  var mesFim = String(rec.getString('mes_fim') || '')
  var formato = /^\d{4}-(0[1-9]|1[0-2])$/
  if (!formato.test(mesInicio) || (mesFim !== '' && !formato.test(mesFim))) {
    throw new BadRequestError('Janela de meses inválida: use mês/ano no início e no fim.')
  }
  if (mesFim !== '' && mesFim < mesInicio) {
    throw new BadRequestError('O mês de fim não pode ser anterior ao mês de início.')
  }

  var frequencia = String(rec.getString('frequencia') || '') || 'mensal'
  var primeira = proximaGeracao(dataInicial, mesInicio, mesFim, frequencia)
  var pedida = String(rec.getString('proxima_geracao') || '').slice(0, 10)

  rec.set('mes_inicio', mesInicio)
  rec.set('mes_fim', mesFim)
  rec.set('data_inicial', dataInicial + ' 12:00:00.000Z')

  if (pedida !== '' && pedida > primeira) {
    // Modelo criado junto com o lançamento: o primeiro mês já entrou.
    var foraDaJanela = mesFim !== '' && mesDeData(pedida) > mesFim
    rec.set('proxima_geracao', foraDaJanela ? '' : dataMeioDia(pedida))
  } else {
    rec.set('proxima_geracao', dataMeioDia(primeira))
  }

  e.next()
}, 'recorrentes')

onRecordUpdateRequest((e) => {
  var rec = e.record
  var original = rec.original()

  function mesDeData(iso) {
    return iso ? String(iso).slice(0, 7) : ''
  }
  function dataNoMes(ano, mes, dia) {
    var ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    var d = dia > ultimoDia ? ultimoDia : dia
    return ano + '-' + (mes < 10 ? '0' + mes : mes) + '-' + (d < 10 ? '0' + d : d)
  }
  function avancar(iso, frequencia) {
    var p = String(iso).slice(0, 10).split('-')
    var ano = parseInt(p[0], 10)
    var mes = parseInt(p[1], 10)
    var dia = parseInt(p[2], 10)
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
  function proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia) {
    if (!dataInicial) return ''
    var inicio = mesInicio || mesDeData(dataInicial)
    var atual = String(dataInicial).slice(0, 10)
    var limite = String(ultimo || '').slice(0, 10)
    var passos = 0
    while (mesDeData(atual) < inicio) {
      if (++passos > 4000) return ''
      atual = avancar(atual, frequencia)
    }
    while (limite !== '' && atual <= limite) {
      if (++passos > 4000) return ''
      atual = avancar(atual, frequencia)
    }
    if (mesFim && mesDeData(atual) > mesFim) return ''
    return atual
  }
  function dataMeioDia(iso) {
    return iso ? String(iso).slice(0, 10) + ' 12:00:00.000Z' : ''
  }

  var mudouRegra =
    String(rec.getString('data_inicial') || '').slice(0, 10) !==
      String(original.getString('data_inicial') || '').slice(0, 10) ||
    String(rec.getString('frequencia') || '') !== String(original.getString('frequencia') || '') ||
    String(rec.getString('mes_inicio') || '') !== String(original.getString('mes_inicio') || '') ||
    String(rec.getString('mes_fim') || '') !== String(original.getString('mes_fim') || '')

  if (!mudouRegra) {
    // Update que não mexe na janela (pausar, ativar, avançar a próxima geração
    // depois de salvar o lançamento): passa como veio, sem recalcular por cima.
    e.next()
    return
  }

  var dataInicial = String(rec.getString('data_inicial') || '').slice(0, 10)
  if (dataInicial === '') throw new BadRequestError('Informe a data do lançamento.')
  var mesInicio = String(rec.getString('mes_inicio') || '') || mesDeData(dataInicial)
  var mesFim = String(rec.getString('mes_fim') || '')
  var formato = /^\d{4}-(0[1-9]|1[0-2])$/
  if (!formato.test(mesInicio) || (mesFim !== '' && !formato.test(mesFim))) {
    throw new BadRequestError('Janela de meses inválida: use mês/ano no início e no fim.')
  }
  if (mesFim !== '' && mesFim < mesInicio) {
    throw new BadRequestError('O mês de fim não pode ser anterior ao mês de início.')
  }

  // Último lançamento já gerado: a próxima geração nunca volta para antes dele.
  var ultimo = ''
  try {
    var achados = e.app.findRecordsByFilter(
      'lancamentos_user',
      'recorrente_id = "' + (original.id || rec.id) + '"',
      '-data',
      1,
      0,
    )
    if (achados.length > 0) ultimo = String(achados[0].getString('data') || '').slice(0, 10)
  } catch (_) {
    ultimo = ''
  }

  var frequencia = String(rec.getString('frequencia') || '') || 'mensal'
  rec.set('mes_inicio', mesInicio)
  rec.set('mes_fim', mesFim)
  rec.set('data_inicial', dataInicial + ' 12:00:00.000Z')
  rec.set(
    'proxima_geracao',
    dataMeioDia(proximaGeracao(dataInicial, mesInicio, mesFim, ultimo, frequencia)),
  )

  e.next()
}, 'recorrentes')
