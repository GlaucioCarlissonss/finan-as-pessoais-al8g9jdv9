// Adiciona pai_id (hierarquia de subcategorias) em categorias_user.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('categorias_user')
    if (!col.fields.getByName('pai_id')) {
      col.fields.add(
        new RelationField({
          name: 'pai_id',
          collectionId: app.findCollectionByNameOrId('categorias_user').id,
          required: false,
          minSelect: 0,
          maxSelect: 1,
        }),
      )
      app.save(col)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('categorias_user')
    if (col.fields.getByName('pai_id')) {
      col.fields.removeByName('pai_id')
      app.save(col)
    }
  },
)
