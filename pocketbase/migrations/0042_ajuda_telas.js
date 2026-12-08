// 0042_ajuda_telas.js — pedido do dono (08/12/2026):
//
//   "Chatbot de dúvidas por tela: um chat no app que explica cada tela, sabendo
//    em qual tela o usuário está, listando as perguntas-chave dela, com as
//    regras do sistema, e atualizando a base a cada versão. Coleção
//    `ajuda_telas` com tela/pergunta/resposta/versao_sistema; a tela manda o
//    slug; o bot responde só daquela tela."
//
// Por que coleção e não o FAQ fixo que já existia: o FAQ da Central de Ajuda
// vive dentro do TSX e não sabe em que tela a pessoa está. Aqui cada linha é
// (tela, pergunta, resposta) com a VERSÃO em que aquela resposta foi escrita —
// quando uma regra muda, entra uma linha da versão nova e a antiga fica como
// histórico, em vez de a resposta velha continuar mentindo.
//
// Regras de acesso: leitura para quem está logado (é texto de ajuda, não dado
// financeiro); escrita NENHUMA pela API — a base é mantida por migração.
// A rota do chat ($app, superusuário) lê sem passar por listRule.
migrate(
  (app) => {
    const dono = "@request.auth.id != ''"
    const col = new Collection({
      name: 'ajuda_telas',
      type: 'base',
      listRule: dono,
      viewRule: dono,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        // slug da tela: 'inicio', 'lancamentos', 'cartoes'… casa com a rota
        { name: 'tela', type: 'text', required: true, max: 60 },
        { name: 'tela_nome', type: 'text', required: true, max: 80 },
        { name: 'pergunta', type: 'text', required: true, max: 240 },
        { name: 'resposta', type: 'text', required: true, max: 4000 },
        // palavras que ajudam a achar a linha quando a pessoa digita livre
        { name: 'palavras', type: 'text', max: 240 },
        // versão do app em que esta resposta foi conferida
        { name: 'versao_sistema', type: 'text', required: true, max: 20 },
        { name: 'ordem', type: 'number' },
        { name: 'ativo', type: 'bool' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_ajuda_tela ON ajuda_telas (tela, ordem)',
        'CREATE UNIQUE INDEX idx_ajuda_tela_pergunta ON ajuda_telas (tela, pergunta, versao_sistema)',
      ],
    })
    app.save(col)

    const VERSAO = '0.0.143'
    // [tela, nome, pergunta, resposta, palavras]
    const BASE = [
      [
        'inicio',
        'Início',
        'O que os cartões do topo mostram?',
        'São quatro números do mês escolhido no topo: receitas, despesas, saldo das contas e o total do cartão de crédito. O seletor de mês no cabeçalho muda todos eles de uma vez.',
        'cartao kpi resumo topo mes',
      ],
      [
        'inicio',
        'Início',
        'Por que o gasto no cartão não diminuiu o saldo?',
        'Compra no cartão de crédito não sai da conta na hora: ela entra na fatura e aparece no bloco "Cartão de crédito". O saldo das contas só muda quando você lança o pagamento da fatura.',
        'saldo cartao fatura nao diminuiu',
      ],
      [
        'inicio',
        'Início',
        'De onde vem o "Ainda posso gastar"?',
        'É a soma dos orçamentos do mês (tela Orçamentos) menos o que já foi gasto nas categorias com orçamento. Sem orçamento definido, o número aparece como zero.',
        'orcamento ainda posso gastar limite',
      ],
      [
        'inicio',
        'Início',
        'O mês que eu escolho aqui vale para as outras telas?',
        'Sim. O mês do cabeçalho é compartilhado: Lançamentos, Cartões, Orçamentos e Relatórios abrem no mesmo mês.',
        'mes filtro compartilhado cabecalho',
      ],
      [
        'lancamentos',
        'Lançamentos',
        'Qual a diferença entre "Data do consumo" e a coluna do mês?',
        'A "Data do consumo" é o dia real da compra. O mês do filtro é o da COMPETÊNCIA: se a compra foi feita até o dia de fechamento do cartão, ela cai no mês da compra; se foi depois, cai no mês seguinte. Compra em 30/12 com fechamento no 28 aparece na fatura de janeiro.',
        'data consumo competencia fatura fechamento mes',
      ],
      [
        'lancamentos',
        'Lançamentos',
        'O que significa a coluna "Parcela" com "3 de 10"?',
        'É a parcela daquela compra que está sendo lançada no mês. Numa compra de R$ 1.000 em 10 vezes, dezembro mostra "1 de 10" com R$ 100,00 e janeiro mostra "2 de 10" com o mesmo R$ 100,00.',
        'parcela 3 de 10 parcelado vezes',
      ],
      [
        'lancamentos',
        'Lançamentos',
        'Que valor aparece em "Valor total"?',
        'O valor cheio da compra, não a parcela do mês. Quando a compra vem da leitura da fatura, é parcela × quantidade de parcelas — compra com juros tem total maior que isso, e aí o total impresso na fatura é que vale.',
        'valor total compra parcela vezes juros',
      ],
      [
        'lancamentos',
        'Lançamentos',
        'Como separo o que já aconteceu do que ainda vai acontecer?',
        'A lista tem dois blocos: "Efetivados" (pago/recebido) e "Previstos / futuros". No modal, o botão "Pago" desligado deixa o lançamento como previsto.',
        'pago previsto futuro efetivado',
      ],
      [
        'lancamentos',
        'Lançamentos',
        'Como filtro por conta ou cartão?',
        'No filtro "Conta ou cartão", escolha a conta ou o cartão pelo nome. Os cartões aparecem com "(cartão)" no fim do nome.',
        'filtro conta cartao buscar',
      ],
      [
        'cartoes',
        'Cartões',
        'O que é o dia de fechamento?',
        'É o último dia de compras que entra na fatura daquele mês. Compra feita depois do fechamento entra na fatura seguinte. É o que define a competência de cada lançamento.',
        'fechamento dia fatura ciclo',
      ],
      [
        'cartoes',
        'Cartões',
        'O que é a fatura aberta?',
        'É a soma das compras cujo DIA da compra caiu no período entre o último fechamento e o próximo. É o que vai ser pago na próxima fatura, e é o que consome o limite.',
        'fatura aberta limite disponivel periodo',
      ],
      [
        'cartoes',
        'Cartões',
        'Por que o cartão tem titular e final?',
        'Para diferenciar dois cartões do mesmo banco — por exemplo, dois Nubank de titulares diferentes. O sistema casa o cartão pelo final para não duplicar o mesmo cartão ao ler uma fatura.',
        'titular final duplicar cartao banco',
      ],
      [
        'cartoes',
        'Cartões',
        'Consigo cadastrar o cartão sozinho mandando a fatura?',
        'Sim. Ao enviar o PDF da fatura pelo WhatsApp, o sistema lê titular, final, limite, fechamento e vencimento e cria ou completa o cartão antes de lançar as compras.',
        'fatura pdf whatsapp cadastrar cartao automatico',
      ],
      [
        'contas',
        'Contas',
        'Como o saldo da conta é calculado?',
        'Saldo inicial informado por você + receitas efetivadas − despesas efetivadas lançadas naquela conta. Lançamento no cartão não mexe no saldo da conta.',
        'saldo conta inicial calculo',
      ],
      [
        'contas',
        'Contas',
        'O que acontece com os lançamentos se eu excluir uma conta?',
        'Os lançamentos continuam existindo, mas ficam sem conta vinculada. Se quiser preservar o histórico com a conta, edite o nome em vez de excluir.',
        'excluir conta lancamentos ficam',
      ],
      [
        'categorias',
        'Categorias',
        'Para que serve a subcategoria?',
        'Para detalhar dentro de uma categoria principal (Alimentação → Mercado). O lançamento aponta para uma categoria só; relatórios agrupam pela categoria escolhida.',
        'subcategoria pai hierarquia',
      ],
      [
        'categorias',
        'Categorias',
        'Por que não consigo mudar o tipo de uma categoria já criada?',
        'O tipo (receita ou despesa) define quais lançamentos e orçamentos usam aquela categoria. Mudar depois misturaria despesa com receita no relatório — por isso o campo fica travado na edição.',
        'tipo receita despesa travar editar',
      ],
      [
        'orcamentos',
        'Orçamentos',
        'O orçamento vale para todos os meses?',
        'Não. O orçamento é de um mês específico: o da tela. Para repetir no mês seguinte, crie outro no mês seguinte.',
        'orcamento mes especifico repetir',
      ],
      [
        'orcamentos',
        'Orçamentos',
        'Quando a barra fica amarela ou vermelha?',
        'Verde até 79% do limite, amarela de 80% a 99%, vermelha a partir de 100% (com o valor excedido escrito ao lado).',
        'barra cor amarelo vermelho limite excedido',
      ],
      [
        'orcamentos',
        'Orçamentos',
        'Posso ter dois orçamentos da mesma categoria no mês?',
        'Não. O sistema recusa o segundo e pede para editar o existente.',
        'duplicado dois orcamentos mesma categoria',
      ],
      [
        'objetivos',
        'Objetivos',
        'Guardar dinheiro em um objetivo tira do saldo das contas?',
        'Não. O objetivo é um controle à parte: "Depositar" só soma no valor guardado do objetivo, não cria lançamento nem mexe no saldo.',
        'objetivo depositar saldo guardado meta',
      ],
      [
        'objetivos',
        'Objetivos',
        'O que acontece ao excluir um objetivo?',
        'A meta é removida e o valor guardado não volta automaticamente para nenhuma conta. Se o dinheiro existe, lance a entrada na conta antes.',
        'excluir objetivo valor guardado volta',
      ],
      [
        'recorrentes',
        'Recorrentes',
        'Quando o lançamento recorrente é criado?',
        'Todo dia às 03:17 (UTC). O sistema gera os lançamentos dos modelos ativos cuja data chegou, incluindo os atrasados que ficaram para trás.',
        'recorrente quando gera cron horario',
      ],
      [
        'recorrentes',
        'Recorrentes',
        'Se eu pausar o modelo, os lançamentos já criados somem?',
        'Não. Pausar impede a geração de novos lançamentos; os que já existem continuam na lista e nos relatórios.',
        'pausar ativo excluir ja criados',
      ],
      [
        'recorrentes',
        'Recorrentes',
        'O modelo pode gerar duas vezes na mesma data?',
        'Não. Antes de criar, o sistema confere se já existe lançamento daquele modelo naquela data.',
        'duplicar duas vezes mesmo dia',
      ],
      [
        'relatorios',
        'Relatórios',
        'O relatório usa o mês da compra ou o da fatura?',
        'Usa a competência (o mês em que o lançamento caiu), que é o mesmo mês mostrado na tela de Lançamentos. O dia real da compra aparece na lista, mas o total mensal é por competência.',
        'relatorio mes competencia compra fatura',
      ],
      [
        'relatorios',
        'Relatórios',
        'O CSV inclui as colunas de parcela?',
        'O CSV atual traz data, tipo, descrição, categoria, valor, pago, conta, cartão e tags. As colunas de parcela e valor total da compra ainda não entram no arquivo.',
        'csv exportar colunas parcela',
      ],
      [
        'dashboard-financeiro',
        'Dashboard Financeiro',
        'Qual a diferença entre a visão mensal e a anual?',
        'A mensal mostra receitas e despesas agrupadas por fonte (conta/cartão) no mês escolhido. A anual mostra a matriz do ano inteiro, uma coluna por mês.',
        'visao mensal anual matriz fonte',
      ],
      [
        'whatsapp',
        'WhatsApp',
        'Como faço o WhatsApp virar lançamento?',
        'Mande a mensagem começando com registre, lance, anote, gastei, paguei, comprei, recebi ou "meu assessor". Exemplo: "registre padaria 32,50". O sistema devolve a confirmação antes de gravar.',
        'whatsapp palavra chave registrar mensagem',
      ],
      [
        'whatsapp',
        'WhatsApp',
        'O que eu perco ao desconectar?',
        'Nenhuma mensagem vira lançamento, você perde as confirmações e, para voltar, precisa ler o QR Code de novo com o celular. Os lançamentos já gravados não são afetados.',
        'desconectar qr perder',
      ],
      [
        'whatsapp',
        'WhatsApp',
        'Posso mandar áudio?',
        'Sim. O áudio é transcrito e segue o mesmo fluxo do texto: o sistema mostra o que entendeu antes de gravar.',
        'audio voz transcrever',
      ],
      [
        'configuracoes',
        'Configurações',
        'Onde mudo meu nome?',
        'Em Configurações → Perfil. O nome aparece no avatar do cabeçalho.',
        'nome perfil avatar',
      ],
      [
        'configuracoes',
        'Configurações',
        'O tema escuro fica salvo?',
        'Sim, no dispositivo que você está usando. Em outro aparelho o tema pode continuar claro.',
        'tema escuro claro salvar dispositivo',
      ],
      [
        'ajuda',
        'Central de Ajuda',
        'Como tiro uma dúvida de uma tela específica?',
        'Abra o botão "Dúvidas desta tela" no canto da tela em que você está. O assistente responde só sobre aquela tela, com as perguntas mais comuns listadas.',
        'duvida chat ajuda tela perguntar',
      ],
      [
        'ajuda',
        'Central de Ajuda',
        'O assistente sabe tudo do app?',
        'Ele responde a partir da base de ajuda escrita para a tela em que você está. Se a resposta não estiver na base, ele diz que não sabe em vez de inventar — e vale conferir a Central de Ajuda.',
        'assistente sabe tudo inventar limite',
      ],
      [
        'geral',
        'Geral',
        'Quem enxerga os meus lançamentos?',
        'Só você. Cada conta vê apenas os próprios lançamentos, contas, cartões, categorias, orçamentos e objetivos — a regra vale no servidor, não só na tela.',
        'seguranca privacidade outro usuario ver',
      ],
      [
        'geral',
        'Geral',
        'Lançamento no cartão conta como despesa no mês?',
        'Sim, como despesa na competência da fatura. Ele não sai do saldo da conta até você lançar o pagamento da fatura.',
        'cartao despesa mes saldo pagamento fatura',
      ],
    ]

    const existentes = {}
    try {
      const ja = app.findRecordsByFilter('ajuda_telas', '', 'ordem', 1000, 0)
      for (let i = 0; i < ja.length; i++) {
        existentes[
          ja[i].getString('tela') +
            '|' +
            ja[i].getString('pergunta') +
            '|' +
            ja[i].getString('versao_sistema')
        ] = true
      }
    } catch (_) {}

    let criadas = 0
    const porTela = {}
    for (let i = 0; i < BASE.length; i++) {
      const tela = BASE[i][0]
      const nome = BASE[i][1]
      const pergunta = BASE[i][2]
      const resposta = BASE[i][3]
      const palavras = BASE[i][4]
      const chave = tela + '|' + pergunta + '|' + VERSAO
      if (existentes[chave]) continue
      porTela[tela] = (porTela[tela] || 0) + 1
      const r = new Record(app.findCollectionByNameOrId('ajuda_telas'))
      r.set('tela', tela)
      r.set('tela_nome', nome)
      r.set('pergunta', pergunta)
      r.set('resposta', resposta)
      r.set('palavras', palavras)
      r.set('versao_sistema', VERSAO)
      r.set('ordem', i)
      r.set('ativo', true)
      try {
        app.save(r)
        criadas++
      } catch (err) {
        console.log('[0042] falha ao semear (' + tela + '): ' + err)
      }
    }
    console.log('[0042] ajuda_telas: ' + criadas + ' pergunta(s) da versão ' + VERSAO)
  },
  (app) => {
    // A coleção é só de texto de ajuda; o rollback a remove inteira.
    try {
      app.delete(app.findCollectionByNameOrId('ajuda_telas'))
    } catch (_) {}
    console.log('[0042] rollback: ajuda_telas removida')
  },
)
