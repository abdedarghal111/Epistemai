/**
 * Controlador de USER_PASSWORD_API_URL (@see /src/lib/api/UsersApi.mts): un admin da a un usuario una contraseña
 * aleatoria nueva (POST) y se cierran las demás sesiones de ese usuario.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { hashPassword, randomPassword } from '@server/auth/passwords.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import type { POSTUserPasswordType } from '@lib/api/UsersApi.mjs'

export class UserPasswordController extends ApiController {
    static override readonly requiresAdmin = true

    /**
     * Da una contraseña aleatoria nueva a un usuario
     */
    override async POST(): Promise<ControllerResponse> {
        let user = await ApiController.findById(User, this.bodyId())
        if (user === null) {
            return this.message(404, 'El usuario no existe')
        }

        let password = randomPassword()
        await user.update({ password: hashPassword(password) })
        SessionController.endUserSessions(user.id, this.request.sessionId)
        return this.json(200, { password } satisfies POSTUserPasswordType.server)
    }
}
