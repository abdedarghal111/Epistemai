/**
 * Controlador de /api/logout: cierra la sesión (DELETE).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'

export class LogoutController extends ApiController {
    /**
     * Cierra la sesión
     */
    override async DELETE(): Promise<ControllerResponse> {
        SessionController.end(this.request)
        return this.message(200, "Sesión cerrada correctamente")
    }
}
