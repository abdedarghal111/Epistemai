/**
 * Controlador de DOCUMENT_FILE_API_URL (@see /src/lib/api/DocumentsApi.mts): envía el archivo de un adjunto (GET
 * ?id=…, con el UUID del adjunto) a quien puede ver el archivo y su documento. Solo con sesión.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { isUuid } from '@lib/api/DocumentsApi.mjs'

export class DocumentFileController extends ApiController {
    static override readonly requiresSession = true

    /**
     * Envía el archivo del adjunto
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user!
        let uuid = this.request.req.query.id
        let attachment = isUuid(uuid) ? await DocumentFile.findOne({ where: { uuid } }) : null
        let document = attachment === null ? null : await Document.findByPk(attachment.documentId)
        let file = attachment === null || document === null || !Documents.canSee(document, user) ? null : await FileStorage.findReadable(attachment.fileId, user)
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        return FileStorage.response(file)
    }
}
