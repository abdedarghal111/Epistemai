/**
 * Controlador de USERS_API_URL (@see /src/lib/api/UsersApi.mts): la gestión de los usuarios por un admin. Lista los
 * usuarios (GET), cambia su nombre o su rol (PATCH; con un rol que no puede cambiar, se quitan sus enlaces de subida
 * y sus propuestas de la IA) y lo borra (DELETE). Los usuarios se crean desde la terminal.
 * Nadie se cambia el rol ni se borra a sí mismo.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import { AiProposals } from '@server/ai/AiProposals.server.mjs'
import { AiUploads } from '@server/ai/AiUploads.server.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'
import {
    validateUser,
    type DELETEUsersType,
    type GETUsersType,
    type PATCHUsersType,
} from '@lib/api/UsersApi.mjs'

export class UsersController extends ApiController {
    static override readonly requiresAdmin = true

    /**
     * Todos los usuarios
     */
    override async GET(): Promise<ControllerResponse> {
        let users = await User.findAll({ order: [['username', 'ASC']] })
        return this.json(200, {
            me: this.request.user!.id,
            users: users.map(user => user.toJson()),
        } satisfies GETUsersType.server)
    }

    /**
     * Cambia el nombre o el rol de un usuario
     */
    override async PATCH(): Promise<ControllerResponse> {
        let user = await ApiController.findById(User, this.bodyId())
        if (user === null) {
            return this.message(404, 'El usuario no existe')
        }
        let result = validateUser(this.request.body)
        if ('error' in result) {
            return this.message(400, result.error)
        }
        let { username, role } = result.fields
        if (role !== undefined && role !== user.role && user.id === this.request.user!.id) {
            return this.message(409, 'No puedes cambiarte el rol a ti mismo')
        }
        if (username !== undefined && await User.usernameTaken(username, user.id)) {
            return this.message(409, `Ya hay un usuario llamado ${username}`)
        }

        await user.update({ username: username ?? user.username, role: role ?? user.role })
        if (!canEdit(user.role)) {
            AiUploads.endUserUploads(user.id)
            AiProposals.endUserProposals(user.id)
        }
        return this.json(200, user.toJson() satisfies PATCHUsersType.server)
    }

    /**
     * Borra un usuario y cierra sus sesiones
     */
    override async DELETE(): Promise<ControllerResponse> {
        let user = await ApiController.findById(User, this.bodyId())
        if (user === null) {
            return this.message(404, 'El usuario no existe')
        }
        if (user.id === this.request.user!.id) {
            return this.message(409, 'No puedes borrarte a ti mismo')
        }

        await user.destroy()
        SessionController.endUserSessions(user.id)
        return this.json(200, { message: 'Usuario borrado' } satisfies DELETEUsersType.server)
    }
}
