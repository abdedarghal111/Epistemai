/**
 * Utilidades de terminal para gestionar los usuarios
 */
import { type EntryType, prompt } from '@src/scripts/main.server.mjs'
import 'colors'
import { User } from '@server/database/models/User.server.mjs'
import { validIndexNumber as validIndexEntry } from '@src/scripts/scriptUtils.server.mjs'
import { hashPassword, randomPassword } from '@server/auth/passwords.server.mjs'
import { newPasswordError, ROLES, type Role } from '@lib/api/AccountApi.mjs'
import { cleanUsername, MAX_USERNAME, MIN_USERNAME } from '@lib/api/UsersApi.mjs'

let actions = [
    ['Crear un usuario', async (rl) => {
        let username = cleanUsername(await prompt('Nombre de usuario: '.yellow))

        if (username === null) {
            return {
                success: false,
                message: `El nombre de usuario debe tener entre ${MIN_USERNAME} y ${MAX_USERNAME} caracteres: letras sin tilde, números, . _ -`.yellow
            }
        }

        if (await User.usernameTaken(username)) {
            return {
                success: false,
                message: `Ya existe un usuario llamado ${username}.`.yellow
            }
        }

        let role = (await prompt(`Rol (${ROLES.join('/')}): `.yellow)).trim() as Role
        if (!ROLES.includes(role)) {
            return {
                success: false,
                message: `El rol tiene que ser uno de estos: ${ROLES.join(', ')}.`.yellow
            }
        }

        // contraseña aleatoria (se muestra una sola vez)
        let password = randomPassword()

        await User.create({
            username,
            password: hashPassword(password),
            role
        })

        return {
            success: true,
            message: `Usuario ${username} (${role}) creado correctamente con la contraseña: ${password}`.green
        }
    }],
    ['Cambiar contraseña de un usuario', async (rl) => {
        let users = await User.findAll({ order: [['username', 'ASC']] })

        if (users.length === 0) {
            return {
                success: false,
                message: 'No hay usuarios registrados.'.yellow
            }
        }

        users.forEach((user, index) => {
            console.log(`- ${index + 1}: ${user.username}`.green)
        })

        let answer = await prompt('Elige el usuario al que cambiarle la contraseña: '.yellow)
        let index = validIndexEntry(answer.trim(), users.length)
        if (typeof index !== 'number') {
            return index
        }

        let user = users[index]!
        console.log(`Seleccionado: ${user.username}`.cyan)

        let newPassword = await prompt('Nueva contraseña: '.yellow)

        let invalid = newPasswordError(newPassword)
        if (invalid !== null) {
            return {
                success: false,
                message: `${invalid}.`.yellow
            }
        }

        user.password = hashPassword(newPassword)
        await user.save()

        return {
            success: true,
            message: `Contraseña de ${user.username} actualizada correctamente.`.green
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