/**
 * Controlador de la página de inicio de sesión (LOGIN_URL): se sirve sin sesión y, con ella, lleva al inicio.
 */
import { PageController, type ControllerResponse } from '@server/http/PageController.server.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'

export class LoginPage extends PageController {
    static override readonly requiresSession = false
    static override readonly view = 'login'

    /**
     * Responde el formulario, o lleva al inicio si ya hay sesión
     */
    override async GET(): Promise<ControllerResponse> {
        return this.request.user === null ? this.view() : this.redirect(HOME_URL)
    }
}
