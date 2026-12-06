/**
 * Controlador de la raíz (/): con la sesión iniciada, lleva al inicio (HOME_URL).
 */
import { PageController, type ControllerResponse } from '@server/http/PageController.server.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'

export class RootPage extends PageController {
    /**
     * Redirige al inicio
     */
    override async GET(): Promise<ControllerResponse> {
        return this.redirect(HOME_URL)
    }
}
