/**
 * Controlador de la página de un documento (DOCUMENT_URL, @see /src/lib/api/DocumentsApi.mts).
 */
import { PageController } from '@server/http/PageController.server.mjs'

export class DocumentPage extends PageController {
    static override readonly view = 'document'
}
