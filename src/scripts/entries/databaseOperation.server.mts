/**
 * Script con operaciones sencillas sobre la base de datos
 */
import { DatabaseController } from '@server/database/DatabaseController.server.mjs'
import { type EntryType, prompt } from '@src/scripts/main.server.mjs'
import 'colors'
import { validIndexNumber as validIndexEntry } from '@src/scripts/scriptUtils.server.mjs'

let actions = [
    ['Borrar Base de datos', async (rl) => {
        // preguntar al usuario si está seguro de borrar todos los datos
        let response = await prompt(`¿Seguro segurisimo de que quieres eliminar todos los registros de la base de datos? Esta acción no se puede deshacer. [si/no]: `.red)

        // si la respuesta no es si, entonces retroceder
        if (response.toLocaleLowerCase() !== 'si') {
            console.log('Operación cancelada.'.yellow)
            return {
                success: false,
                message: 'Operación cancelada'
            }
        }

        // el force true hace que dropee todas las tablas
        await DatabaseController.sequelize.sync({ force: true })

        // devolver el mensaje
        return {
            success: true,
            message: 'Base de datos borrada'
        }
    }],
    ['Ver tablas y número de registros', async (rl) => {
        let queryInterface = DatabaseController.sequelize.getQueryInterface()
        let tables = await queryInterface.showAllTables()

        for (let table of tables) {
            let [rows] = await DatabaseController.sequelize.query(`SELECT COUNT(*) AS total FROM "${table}"`)
            console.log(`- ${table}: ${(rows[0] as { total: number }).total} registros`.green)
        }

        return {
            success: true,
            message: `${tables.length} tablas`
        }
    }],
] as [string, EntryType][]

export const main: EntryType = async (rl) => {
    // mostrar las "actions disponibles"
    console.log('Acciones disponibles:'.cyan)
    actions.forEach(([actionName, action], index) => {
        console.log(`- ${index + 1}: ${actionName}`.green)
    })

    // preguntar por acción a ejecutar
    let answer = await prompt('Introduce el número de la acción que quieres realizar: '.yellow)
    // validar que es un número
    let index = validIndexEntry(answer.trim(), actions.length)
    if (typeof index !== 'number') {
        return index // inválido
    }

    let actionName = actions[index]![0]
    let action = actions[index]![1]

    // preguntar al usuario si está seguro de la acción
    let response = await prompt(`¿Estás seguro que lo quieres realizar? Esta acción no se puede deshacer. [si/no]: `.red)

    // si la respuesta no es si, entonces retroceder
    if (response.toLocaleLowerCase() !== 'si') {
        return {
            success: false,
            message: 'Operación cancelada'
        }
    }

    // realizar acción y devolver resultado
    return await action(rl)
}