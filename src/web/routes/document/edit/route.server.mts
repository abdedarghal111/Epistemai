/**
 * Controlador de la página que crea o cambia un documento (DOCUMENT_EDIT_URL, @see /src/lib/api/DocumentsApi.mts).
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class DocumentEditPage extends PageController {
    static override readonly view = 'document/edit'
}
