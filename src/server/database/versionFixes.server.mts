/**
 * Fichero que contiene todos los arreglos y modificaciones que se tienen que establecer para cada versión atrasada
 *
 * Importante mantener el orden del array, de la version mayor a menor
 *
 * es un array de {[key: 'X.X.X' = "función con cambios a aplicar"]}
 *
 * Para actualizaciones de DB revisar https://sequelize.org/docs/v6/other-topics/migrations/
 *
 * En la instalación nueva, DatabaseController.sync() crea todas las tablas de los modelos.
 *
 * Ejemplo (añadir arriba del todo al subir la versión en package.json):
 *
 *  ['0.3.0', async () => {
 *      let { Logger } = await import("@server/core/Logger.server.mjs")
 *      const { DatabaseController } = await import('@server/database/DatabaseController.server.mjs')
 *      const { DataTypes } = await import('sequelize')
 *      let queryInterface = DatabaseController.sequelize.getQueryInterface()
 *
 *      await queryInterface.addColumn('users', 'role', { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'user' })
 *
 *      Logger.success("Columna 'role' añadida a 'users'", 2)
 *  }],
 */
const versions: [string, () => Promise<void>][] = [
    // la tabla de los enlaces entre documentos
    ['1.1.0', async () => {
        const { Logger } = await import('@server/core/Logger.server.mjs')
        const { DocumentLink } = await import('@server/database/models/DocumentLink.server.mjs')
        await DocumentLink.sync()
        Logger.success(`Tabla '${DocumentLink.table}' creada`, 2)
    }],
]

export default versions
