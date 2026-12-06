/**
 * Controlador de la página del registro de errores (ERRORS_URL). Solo con el rol admin.
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class ErrorsPage extends PageController {
    static override readonly requiresAdmin = true
    static override readonly view = 'errors'
}
