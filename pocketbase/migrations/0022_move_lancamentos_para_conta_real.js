// 0022_move_lancamentos_para_conta_real.js — corrige o dono dos lançamentos.
//
// CAUSA RAIZ do "não vi nada registrado": o secret WHATSAPP_FIN_USUARIOS
// apontava a instância grupo-bhc para ajuste.0412@financas.app, uma conta de
// teste. Os lançamentos do dono eram gravados lá, e ele — que entra com
// glauciocarlissonss@gmail.com — não via nada. O registro existia; o dono dele
// é que estava errado.
//
// Ações:
//  1. move os DOIS lançamentos reais do dono para a conta dele
//     (glauciocarlissonss@gmail.com): Padaria 10,00 e Galeto 41,00;
//  2. apaga o lançamento que EU criei agora para investigar (wa:ANO-*).
//
// Não toca em nenhum outro dado.
migrate(
  (app) => {
    var destino = null
    try {
      destino = app.findAuthRecordByEmail('users', 'glauciocarlissonss@gmail.com')
    } catch (err) {
      console.log('[0022] conta destino não encontrada: ' + err)
      return
    }
    if (!destino) {
      console.log('[0022] sem conta destino, abortando')
      return
    }
    console.log('[0022] conta destino: ' + destino.id + ' ' + destino.getString('email'))

    // Conta (contas) do dono, para o lançamento ficar coerente na tela.
    var contaDono = ''
    try {
      var cs = app.findRecordsByFilter('contas', 'user_id = "' + destino.id + '"', 'created', 1, 0)
      if (cs.length > 0) contaDono = cs[0].id
    } catch (_) {}

    var mover = [
      'wa:3A51EE29015E1DCDEA89', // Padaria 10,00
      'wa:3A1A7FC4A0B68CD4A326', // Galeto 41,00
    ]
    var movidos = 0
    for (var i = 0; i < mover.length; i++) {
      try {
        var rs = app.findRecordsByFilter(
          'lancamentos_user',
          'chave_externa = "' + mover[i] + '"',
          '',
          5,
          0,
        )
        for (var j = 0; j < rs.length; j++) {
          var de = rs[j].getString('user_id')
          rs[j].set('user_id', destino.id)
          if (contaDono) rs[j].set('conta_id', contaDono)
          app.save(rs[j])
          movidos += 1
          console.log('[0022] movido ' + mover[i] + ' de ' + de + ' para ' + destino.id)
        }
      } catch (err) {
        console.log('[0022] mover ' + mover[i] + ': ' + err)
      }
    }

    // Apaga o lançamento de diagnóstico que eu criei (wa:ANO-*).
    var apagados = 0
    try {
      var ts = app.findRecordsByFilter('lancamentos_user', 'chave_externa ~ "wa:ANO-"', '', 20, 0)
      for (var k = 0; k < ts.length; k++) {
        console.log('[0022] apagando diagnóstico ' + ts[k].getString('chave_externa'))
        app.delete(ts[k])
        apagados += 1
      }
    } catch (_) {}

    // PROVA: relê e confirma que os dois estão na conta certa.
    var naContaCerta = 0
    for (var m = 0; m < mover.length; m++) {
      try {
        var v = app.findRecordsByFilter(
          'lancamentos_user',
          'chave_externa = "' + mover[m] + '" && user_id = "' + destino.id + '"',
          '',
          5,
          0,
        )
        naContaCerta += v.length
      } catch (_) {}
    }
    console.log(
      '[0022] RESULTADO movidos=' +
        movidos +
        ' diagnostico_apagado=' +
        apagados +
        ' confirmados_na_conta_certa=' +
        naContaCerta,
    )
  },
  (app) => {
    console.log('[0022] rollback: não devolve à conta de teste')
  },
)
