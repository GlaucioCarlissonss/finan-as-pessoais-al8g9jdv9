/**
 * Regra de servidor dos modelos recorrentes (coleção `recorrentes`).
 *
 * POR QUE ESTE ARQUIVO EXISTE (defeito provado, 09/12/2026): a tela criava o
 * modelo sem `proxima_geracao` (src/lib/recorrentes.ts não enviava o campo), o
 * cron filtra `proxima_geracao <= hoje` e campo vazio nunca casa — as duas
 * recorrências do dono nunca geraram nada. Corrigir só a tela deixaria a regra
 * na interface; esta é a mesma regra no SERVIDOR, valendo para qualquer cliente
 * (tela, API, importação):
 *
 *   - create: `mes_inicio` cai para o mês de `data_inicial`, `mes_fim` vazio =
 *     nunca, e `proxima_geracao` = primeira data da janela;
 *   - update: quando `data_inicial`, `frequencia`, `mes_inicio` ou `mes_fim`
 *     mudam, `proxima_geracao` é recalculada a partir do último lançamento já
 *     gerado (nunca antes dele, nunca fora da janela, '' se a janela acabou);
 *   - janela inválida (formato ou fim antes do início) é RECUSADA.
 *
 * A regra em si vive em recorrentes_regras.js e é a MESMA usada pelo cron e pela
 * rota de prova — uma implementação só, para não voltar a divergir.
 */
onRecordCreateRequest((e) => {
  var R = require(__hooks + '/recorrentes_regras.js')
  var rec = e.record
  if (rec.getBool('ativo') === false) {
    rec.set('ativo', false)
  }
  var dataInicial = String(rec.getString('data_inicial') || '').slice(0, 10)
  if (dataInicial === '') {
    throw new BadRequestError('Informe a data inicial do recorrente.')
  }
  var mesInicio = String(rec.getString('mes_inicio') || '') || R.mesDeData(dataInicial)
  var mesFim = String(rec.getString('mes_fim') || '')
  if (!R.janelaValida(mesInicio, mesFim)) {
    throw new BadRequestError(
      'Janela de meses inválida: use AAAA-MM no início e no fim, e o fim não pode ser anterior ao início.',
    )
  }
  rec.set('mes_inicio', mesInicio)
  rec.set('data_inicial', R.dataMeioDia(dataInicial))
  rec.set(
    'proxima_geracao',
    R.dataMeioDia(
      R.proximaGeracao(
        dataInicial,
        mesInicio,
        mesFim,
        '',
        String(rec.getString('frequencia') || 'mensal'),
      ),
    ),
  )
  e.next()
}, 'recorrentes')

onRecordUpdateRequest((e) => {
  var R = require(__hooks + '/recorrentes_regras.js')
  var rec = e.record
  var original = rec.original()
  var mudouRegra =
    String(rec.getString('data_inicial') || '').slice(0, 10) !==
      String(original.getString('data_inicial') || '').slice(0, 10) ||
    String(rec.getString('frequencia') || '') !== String(original.getString('frequencia') || '') ||
    String(rec.getString('mes_inicio') || '') !== String(original.getString('mes_inicio') || '') ||
    String(rec.getString('mes_fim') || '') !== String(original.getString('mes_fim') || '')
  if (!mudouRegra) {
    return e.next()
  }

  var dataInicial = String(rec.getString('data_inicial') || '').slice(0, 10)
  if (dataInicial === '') {
    throw new BadRequestError('Informe a data inicial do recorrente.')
  }
  var mesInicio = String(rec.getString('mes_inicio') || '') || R.mesDeData(dataInicial)
  var mesFim = String(rec.getString('mes_fim') || '')
  if (!R.janelaValida(mesInicio, mesFim)) {
    throw new BadRequestError(
      'Janela de meses inválida: use AAAA-MM no início e no fim, e o fim não pode ser anterior ao início.',
    )
  }
  rec.set('mes_inicio', mesInicio)
  rec.set('data_inicial', R.dataMeioDia(dataInicial))

  // Recalcula a partir do último lançamento já gerado (nunca antes dele).
  var ultimo = R.ultimaGeracaoDoModelo(e.app, original.id || rec.id)
  rec.set(
    'proxima_geracao',
    R.dataMeioDia(
      R.proximaGeracao(
        dataInicial,
        mesInicio,
        mesFim,
        ultimo,
        String(rec.getString('frequencia') || 'mensal'),
      ),
    ),
  )
  e.next()
}, 'recorrentes')
