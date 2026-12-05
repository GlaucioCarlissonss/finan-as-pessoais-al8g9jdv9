/**
 * Adiciona à coleção lancamentos_user os campos de anexo:
 *  - anexo: arquivo (imagem, PDF ou documento comum), 1 arquivo, até 5 MB;
 *  - anexo_url: URL externa opcional (alternativa ao arquivo enviado pelo app,
 *    ex.: link enviado pela API do N8N).
 * Idempotente: só adiciona o campo quando ele ainda não existe.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')

    if (!col.fields.getByName('anexo')) {
      col.fields.add(
        new FileField({
          name: 'anexo',
          maxSelect: 1,
          maxSize: 5242880, // 5 MB
          mimeTypes: [
            'image/jpeg',
            'image/png',
            'image/gif',
            'image/webp',
            'image/heic',
            'image/heif',
            'application/pdf',
            'text/plain',
            'text/csv',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          ],
        }),
      )
    }

    if (!col.fields.getByName('anexo_url')) {
      col.fields.add(new URLField({ name: 'anexo_url' }))
    }

    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('lancamentos_user')

    if (col.fields.getByName('anexo_url')) {
      col.fields.removeByName('anexo_url')
    }
    if (col.fields.getByName('anexo')) {
      col.fields.removeByName('anexo')
    }

    app.save(col)
  },
)
