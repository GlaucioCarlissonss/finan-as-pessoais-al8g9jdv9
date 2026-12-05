/**
 * GET /backend/v1/api/docs — JSON descrevendo cada endpoint da API
 * (método, campos esperados no body e header exigido) para configuração do N8N.
 * Autenticação: header x-api-key com o valor do secret API_N8N_KEY.
 * Carrega utilidades de common_api.js.
 */

try {
  load('common_api.js')
} catch (_) {}

routerAdd('GET', API_BASE_PATH + 'docs', (e) => {
  try {
    if (!autenticar(e)) {
      return
    }

    var headerChave = {
      'x-api-key': {
        obrigatorio: true,
        descricao: 'Chave de API. Valor do secret API_N8N_KEY configurado no backend.',
      },
    }

    var docs = {
      success: true,
      data: {
        versao: 'v1',
        base: '/backend/v1/api/',
        autenticacao: {
          header: 'x-api-key',
          descricao:
            'Todas as requisições exigem o header x-api-key com o valor do secret API_N8N_KEY. Sem ele, a resposta é 401 com a mensagem "Chave de API inválida ou ausente.".',
        },
        formatoResposta: {
          sucesso: {
            success: true,
            data: 'registro ou array',
            total: 'nos endpoints de lista, contagem total de registros que casam com o filtro',
          },
          erro: { success: false, error: 'Mensagem de erro em PT-BR.' },
        },
        mapeamento: {
          descricao:
            'fontes = coleção contas; receitas = lancamentos_user com tipo="receita"; despesas = lancamentos_user com tipo="despesa"; recorrentes = coleção recorrentes (modelos que o cron diário transforma em lançamentos automáticos, rastreados pelo campo recorrente_id em lancamentos_user).',
          camposIgnorados: ['formaPagamento', 'recorrencia'],
          anexo: {
            descricao:
              'Cada lançamento pode ter um anexo: arquivo enviado pelo app (campo anexo) ou URL externa (campo anexo_url, informado como anexoUrl no body). A resposta traz anexo = { nome, url } e anexo_url; ambos vazios quando não há anexo. A URL externa tem prioridade sobre o arquivo quando os dois existem.',
            anexoUrl: 'opcional no POST/PUT de receitas/despesas, string URL http(s)',
          },
          observacao:
            'formaPagamento e recorrencia são aceitos e silenciosamente ignorados (não existem no schema). Para texto livre use observacao.',
        },
        endpoints: [
          {
            metodo: 'GET',
            caminho: '/backend/v1/api/receitas',
            descricao: 'Lista lançamentos com tipo="receita".',
            query: {
              limit: 'int, default 50, máx 200',
              offset: 'int, default 0',
              fonte: 'id da conta (conta_id) para filtrar',
              dataInicio: 'data inicial (AAAA-MM-DD) no campo data',
              dataFim: 'data final (AAAA-MM-DD) no campo data',
            },
            body: {},
            headers: headerChave,
            resposta: {
              success: true,
              data: '[lançamentos com todos os campos + conta_nome]',
              total: 'contagem total',
            },
            erros: {},
          },
          {
            metodo: 'POST',
            caminho: '/backend/v1/api/receitas',
            descricao: 'Cria um lançamento com tipo="receita".',
            body: {
              descricao: 'string, obrigatório',
              valor: 'número, obrigatório, > 0',
              data: 'data (AAAA-MM-DD), obrigatório',
              fonteId: 'string, obrigatório, id de uma conta existente',
              categoria: 'opcional, id de categoria existente (categorias_user)',
              observacao: 'opcional, texto livre',
              pago: 'opcional, boolean',
              formaPagamento: 'opcional, ignorado (sem campo no schema)',
              recorrencia: 'opcional (unica|mensal|semanal|anual), ignorado (sem campo no schema)',
              anexoUrl: 'opcional, string URL http(s) do anexo (salvo em anexo_url)',
            },
            headers: headerChave,
            resposta: { success: true, data: 'registro criado' },
            erros: { 400: 'campos ausentes/inválidos ou fonte/categoria inexistente' },
          },
          {
            metodo: 'PUT',
            caminho: '/backend/v1/api/receitas',
            descricao: 'Atualiza um lançamento tipo="receita" existente.',
            body: {
              id: 'string, obrigatório',
              descricao: 'opcional',
              valor: 'opcional, número > 0',
              data: 'opcional (AAAA-MM-DD)',
              fonteId: 'opcional, id de conta existente',
              categoria: 'opcional',
              observacao: 'opcional',
              pago: 'opcional, boolean',
              anexoUrl: 'opcional, string URL http(s) do anexo (salvo em anexo_url)',
            },
            headers: headerChave,
            resposta: { success: true, data: 'registro atualizado' },
            erros: { 400: 'id ausente ou dado inválido', 404: 'lançamento não encontrado' },
          },
          {
            metodo: 'DELETE',
            caminho: '/backend/v1/api/receitas',
            descricao: 'Exclui um lançamento tipo="receita".',
            body: { id: 'string, obrigatório (ou query param id)' },
            headers: headerChave,
            resposta: { success: true, data: null, mensagem: 'Lançamento excluído com sucesso.' },
            erros: { 400: 'id ausente', 404: 'lançamento não encontrado' },
          },
          {
            metodo: 'GET',
            caminho: '/backend/v1/api/despesas',
            descricao: 'Lista lançamentos com tipo="despesa".',
            query: {
              limit: 'int, default 50, máx 200',
              offset: 'int, default 0',
              fonte: 'id da conta (conta_id) para filtrar',
              dataInicio: 'data inicial (AAAA-MM-DD) no campo data',
              dataFim: 'data final (AAAA-MM-DD) no campo data',
            },
            body: {},
            headers: headerChave,
            resposta: {
              success: true,
              data: '[lançamentos com todos os campos + conta_nome]',
              total: 'contagem total',
            },
            erros: {},
          },
          {
            metodo: 'POST',
            caminho: '/backend/v1/api/despesas',
            descricao: 'Cria um lançamento com tipo="despesa".',
            body: {
              descricao: 'string, obrigatório',
              valor: 'número, obrigatório, > 0',
              data: 'data (AAAA-MM-DD), obrigatório',
              fonteId: 'string, obrigatório, id de uma conta existente',
              categoria: 'opcional, id de categoria existente (categorias_user)',
              observacao: 'opcional, texto livre',
              pago: 'opcional, boolean',
              formaPagamento: 'opcional, ignorado (sem campo no schema)',
              recorrencia: 'opcional (unica|mensal|semanal|anual), ignorado (sem campo no schema)',
              anexoUrl: 'opcional, string URL http(s) do anexo (salvo em anexo_url)',
            },
            headers: headerChave,
            resposta: { success: true, data: 'registro criado' },
            erros: { 400: 'campos ausentes/inválidos ou fonte/categoria inexistente' },
          },
          {
            metodo: 'PUT',
            caminho: '/backend/v1/api/despesas',
            descricao: 'Atualiza um lançamento tipo="despesa" existente.',
            body: {
              id: 'string, obrigatório',
              descricao: 'opcional',
              valor: 'opcional, número > 0',
              data: 'opcional (AAAA-MM-DD)',
              fonteId: 'opcional, id de conta existente',
              categoria: 'opcional',
              observacao: 'opcional',
              pago: 'opcional, boolean',
              anexoUrl: 'opcional, string URL http(s) do anexo (salvo em anexo_url)',
            },
            headers: headerChave,
            resposta: { success: true, data: 'registro atualizado' },
            erros: { 400: 'id ausente ou dado inválido', 404: 'lançamento não encontrado' },
          },
          {
            metodo: 'DELETE',
            caminho: '/backend/v1/api/despesas',
            descricao: 'Exclui um lançamento tipo="despesa".',
            body: { id: 'string, obrigatório (ou query param id)' },
            headers: headerChave,
            resposta: { success: true, data: null, mensagem: 'Lançamento excluído com sucesso.' },
            erros: { 400: 'id ausente', 404: 'lançamento não encontrado' },
          },
          {
            metodo: 'GET',
            caminho: '/backend/v1/api/fontes',
            descricao: 'Lista fontes (contas) existentes.',
            query: {
              limit: 'int, default 50, máx 200',
              offset: 'int, default 0',
            },
            body: {},
            headers: headerChave,
            resposta: { success: true, data: '[fontes]', total: 'contagem total' },
            erros: {},
          },
          {
            metodo: 'POST',
            caminho: '/backend/v1/api/fontes',
            descricao: 'Cria uma fonte (conta).',
            body: {
              nome: 'string, obrigatório',
              tipo: 'opcional (corrente|poupanca|carteira|outros)',
              cor: 'opcional',
              icone: 'opcional',
              saldoInicial: 'opcional, número',
            },
            headers: headerChave,
            resposta: { success: true, data: 'fonte criada' },
            erros: { 400: 'nome ausente, tipo inválido ou usuário padrão inexistente' },
          },
          {
            metodo: 'PUT',
            caminho: '/backend/v1/api/fontes',
            descricao: 'Atualiza uma fonte (conta) existente.',
            body: {
              id: 'string, obrigatório',
              nome: 'opcional',
              tipo: 'opcional (corrente|poupanca|carteira|outros)',
              cor: 'opcional',
              icone: 'opcional',
              saldoInicial: 'opcional, número',
            },
            headers: headerChave,
            resposta: { success: true, data: 'fonte atualizada' },
            erros: { 400: 'id ausente ou dado inválido', 404: 'fonte não encontrada' },
          },
          {
            metodo: 'DELETE',
            caminho: '/backend/v1/api/fontes',
            descricao:
              'Exclui uma fonte (conta). Bloqueia a exclusão quando há lançamentos vinculados.',
            body: { id: 'string, obrigatório (ou query param id)' },
            headers: headerChave,
            resposta: { success: true, data: null, mensagem: 'Fonte excluída com sucesso.' },
            erros: {
              400: 'id ausente',
              404: 'fonte não encontrada',
              409: 'Não é possível excluir: existem lançamentos vinculados a esta fonte.',
            },
          },
          {
            metodo: 'GET',
            caminho: '/backend/v1/api/recorrentes',
            descricao:
              'Lista os modelos de lançamentos recorrentes (gerados automaticamente pelo cron diário).',
            query: {
              limit: 'int, default 50, máx 200',
              offset: 'int, default 0',
              ativo: 'true|false — filtra por modelos ativos/inativos',
              frequencia: 'semanal|mensal|anual — filtra pela frequência',
            },
            body: {},
            headers: headerChave,
            resposta: {
              success: true,
              data: '[modelos recorrentes: user_id, descricao, valor, tipo, categoria_id, conta_id, cartao_id, frequencia, data_inicial, proxima_geracao, ativo]',
              total: 'contagem total',
            },
            erros: {},
          },
          {
            metodo: 'POST',
            caminho: '/backend/v1/api/recorrentes',
            descricao:
              'Cria um modelo de lançamento recorrente. proxima_geracao começa na data_inicial; o cron diário cria os lançamentos quando chegar o dia (idempotente: um modelo não gera dois lançamentos na mesma data).',
            body: {
              descricao: 'string, obrigatório',
              valor: 'número, obrigatório, > 0',
              data: 'data (AAAA-MM-DD) da primeira geração, obrigatório',
              frequencia: 'obrigatório (semanal|mensal|anual)',
              tipo: 'opcional (receita|despesa)',
              fonteId: 'opcional, id de uma conta existente (contas)',
              categoria: 'opcional, id de categoria existente (categorias_user)',
              cartaoId: 'opcional, id de cartão existente (cartoes_fatura)',
              ativo: 'opcional, boolean (default true)',
            },
            headers: headerChave,
            resposta: { success: true, data: 'modelo criado (com proxima_geracao calculada)' },
            erros: {
              400: 'campos ausentes/inválidos, frequencia/tipo fora da lista, fonte/categoria/cartão inexistente ou usuário padrão inexistente',
            },
          },
          {
            metodo: 'PUT',
            caminho: '/backend/v1/api/recorrentes',
            descricao: 'Atualiza um modelo de lançamento recorrente existente.',
            body: {
              id: 'string, obrigatório',
              descricao: 'opcional',
              valor: 'opcional, número > 0',
              data: 'opcional (AAAA-MM-DD) — atualiza data_inicial',
              frequencia: 'opcional (semanal|mensal|anual)',
              tipo: 'opcional (receita|despesa)',
              fonteId: 'opcional, id de conta existente; string vazia limpa o campo',
              categoria: 'opcional, id de categoria; string vazia limpa o campo',
              cartaoId: 'opcional, id de cartão; string vazia limpa o campo',
              ativo: 'opcional, boolean — false impede a geração de novos lançamentos',
            },
            headers: headerChave,
            resposta: { success: true, data: 'modelo atualizado' },
            erros: { 400: 'id ausente ou dado inválido', 404: 'modelo recorrente não encontrado' },
          },
          {
            metodo: 'DELETE',
            caminho: '/backend/v1/api/recorrentes',
            descricao:
              'Exclui um modelo de lançamento recorrente (os lançamentos já gerados permanecem).',
            body: { id: 'string, obrigatório (ou query param id)' },
            headers: headerChave,
            resposta: {
              success: true,
              data: null,
              mensagem: 'Lançamento recorrente excluído com sucesso.',
            },
            erros: { 400: 'id ausente', 404: 'modelo recorrente não encontrado' },
          },
        ],
      },
    }

    return responderJson(e, 200, docs)
  } catch (erro) {
    console.log('GET /backend/v1/api/docs erro: ' + erro)
    return respostaErro(e, 500, 'Erro interno ao carregar a documentação da API.')
  }
})
