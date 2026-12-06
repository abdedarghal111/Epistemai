/**
 * Controlador de la página de los archivos (FILES_URL). Solo con sesión.
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class FilesPage extends PageController {
    static override readonly view = 'files'
}
