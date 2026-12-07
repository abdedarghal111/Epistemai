/**
 * Controlador de DOCUMENT_FILE_API_URL (@see /src/lib/api/DocumentsApi.mts): envía el archivo de un adjunto (GET
 * ?id=…, con el UUID del adjunto) a quien puede ver el archivo. Solo con sesión.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { isUuid } from '@lib/api/DocumentsApi.mjs'

export class DocumentFileController extends ApiController {
    static override readonly requiresSession = true

    /**
     * Envía el archivo del adjunto
     */
    override async GET(): Promise<ControllerResponse> {
        let uuid = this.request.req.query.id
        let attachment = isUuid(uuid) ? await DocumentFile.findOne({ where: { uuid } }) : null
        let file = attachment === null ? null : await FileStorage.findReadable(attachment.fileId, this.request.user)
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        return FileStorage.response(file)
    }
}
