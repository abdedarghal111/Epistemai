/**
 * Controlador de ACCOUNT_API_URL (@see /src/lib/api/AccountApi.mts): los datos del usuario con la sesión iniciada, con
 * los errores y los bloqueos de entrada sin ver si es admin (GET), y el cambio de su contraseña (PATCH), que cierra sus demás sesiones.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { checkPassword, hashPassword } from '@server/auth/passwords.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import { ErrorLog } from '@server/database/models/ErrorLog.server.mjs'
import { LoginBlock } from '@server/database/models/LoginBlock.server.mjs'
import { newPasswordError, type GETAccountType, type PATCHAccountType } from '@lib/api/AccountApi.mjs'

export class AccountController extends ApiController {
    static override readonly requiresSession = true

    /**
     * El nombre y el rol del usuario y, si es admin, cuántos errores hay sin ver
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user!
        return this.json(200, {
            username: user.username,
            role: user.role,
            unseenErrors: user.role === 'admin' ? await ErrorLog.unseenCount() + await LoginBlock.unseenCount() : 0,
        } satisfies GETAccountType.server)
    }

    /**
     * Cambia la contraseña del usuario si la actual es correcta
     */
    override async PATCH(): Promise<ControllerResponse> {
        let body = this.request.body as Partial<PATCHAccountType.client> | undefined
        if (typeof body?.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
            return this.message(400, 'Los datos no son válidos')
        }
        let error = newPasswordError(body.newPassword)
        if (error !== null) {
            return this.message(400, error)
        }

        let user = this.request.user!
        if (!(await checkPassword(body.currentPassword, user.password))) {
            return this.message(403, 'La contraseña actual no es correcta')
        }

        await user.update({ password: hashPassword(body.newPassword) })
        SessionController.endUserSessions(user.id, this.request.sessionId)
        return this.json(200, { message: 'Contraseña cambiada' } satisfies PATCHAccountType.server)
    }
}
