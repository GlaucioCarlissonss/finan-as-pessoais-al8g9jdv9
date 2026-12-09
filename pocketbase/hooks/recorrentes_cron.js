/**
 * Cron diário de lançamentos recorrentes (03:17 UTC).
 *
 * Varre a coleção recorrentes (ativo = true e proxima_geracao <= hoje) e gera,
 * para cada modelo, os lançamentos devidos em lancamentos_user (data da geração,
 * recorrente_id = id do modelo), sempre DENTRO da janela de meses do modelo
 * (mes_inicio..mes_fim, inclusive; mes_fim '' = nunca), até alcançar hoje
 * (catch-up). Janela terminada = proxima_geracao vazia e o modelo para.
 *
 * A regra da janela NÃO é escrita aqui: vem de recorrentes_regras.js, a mesma
 * que o hook da coleção e a rota de prova usam — uma implementação só.
 *
 * IMPORTANTE (runtime PocketBase 0.36.7): `load()` não existe e as declarações
 * de nível superior do arquivo não chegam ao callback (ele roda em outro
 * executor). Por isso o módulo entra por `require(__hooks + '/...')` DENTRO do
 * handler — o único caminho que funciona, medido neste binário em 09/12/2026.
 * Era esse o defeito que mantinha este cron sem gerar nada além das rotinas
 * antigas: o arquivo anterior abria com `load(...)` e o cron morria calado.
 */
cronAdd('gerar-recorrentes', '17 3 * * *', () => {
  var R = null
  try {
    R = require(__hooks + '/recorrentes_regras.js')
  } catch (erroLoad) {
    console.log('cron gerar-recorrentes: regras nao carregaram: ' + erroLoad)
    return
  }

  var hoje = new Date().toISOString().slice(0, 10)
  var filtro = 'ativo = true && proxima_geracao <= "' + hoje + ' 23:59:59.000Z"'
  var modelos = []
  try {
    modelos = $app.findRecordsByFilter('recorrentes', filtro, 'proxima_geracao', 500, 0)
  } catch (erroBusca) {
    console.log('cron gerar-recorrentes: erro ao buscar modelos: ' + erroBusca)
    return
  }

  if (modelos.length === 0) {
    return
  }

  var criados = 0
  for (var i = 0; i < modelos.length; i++) {
    var modelo = modelos[i]
    // try/catch POR MODELO: um erro não para os demais.
    try {
      var r = R.gerarDevidos($app, modelo, hoje)
      criados += r.criados
      modelo.set('proxima_geracao', R.dataMeioDia(r.proxima))
      if (String(modelo.getString('mes_inicio') || '') === '') {
        modelo.set('mes_inicio', R.mesDeData(String(modelo.getString('data_inicial') || '')))
      }
      $app.save(modelo)
    } catch (erroModelo) {
      console.log('cron gerar-recorrentes: erro no modelo ' + modelo.id + ': ' + erroModelo)
    }
  }

  console.log(
    'cron gerar-recorrentes: ' +
      modelos.length +
      ' modelo(s); ' +
      criados +
      ' lançamento(s) criado(s).',
  )
})
