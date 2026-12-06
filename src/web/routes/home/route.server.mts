/**
 * Controlador de la página de inicio (HOME_URL). Solo con sesión.
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class HomePage extends PageController {
    static override readonly view = 'home'
}
