// Diagnóstico temporário de boot: mapeia o sistema de arquivos do backend.
// Roda uma vez, no carregamento dos hooks, e escreve no log do backend.
try {
  var h = __hooks
  console.log('[diag] __hooks=' + h)
  var alvos = [h, h + '/..', h + '/../..', h + '/../../..']
  for (var i = 0; i < alvos.length; i++) {
    try {
      var listagem = $os.readDir(alvos[i])
      var nomes = []
      for (var j = 0; j < listagem.length && j < 40; j++) nomes.push(String(listagem[j].name()))
      console.log('[diag] dir ' + alvos[i] + ' => ' + nomes.join(','))
    } catch (errDir) {
      console.log('[diag] dir ' + alvos[i] + ' => ERRO ' + String(errDir).slice(0, 60))
    }
  }
  var cands = [
    '../../package.json',
    '../package.json',
    'package.json',
    '../../.skip.config.json',
    '../.skip.config.json',
    '../pb.js',
  ]
  for (var k = 0; k < cands.length; k++) {
    try {
      var bytes = $os.readFile(h + '/' + cands[k])
      console.log('[diag] file ' + h + '/' + cands[k] + ' => ' + bytes.length + ' bytes')
    } catch (errFile) {
      console.log('[diag] file ' + h + '/' + cands[k] + ' => ERRO')
    }
  }
} catch (errGeral) {
  console.log('[diag] FALHOU: ' + String(errGeral))
}
