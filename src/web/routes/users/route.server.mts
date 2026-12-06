/**
 * Controlador de la página de los usuarios (USERS_URL). Solo con el rol admin.
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class UsersPage extends PageController {
    static override readonly requiresAdmin = true
    static override readonly view = 'users'
}
