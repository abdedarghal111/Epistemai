/**
 * Controlador de DOCUMENT_FILES_API_URL (@see /src/lib/api/DocumentsApi.mts), los adjuntos de los documentos: enlaza
 * a un documento un archivo de la biblioteca que puede ver el usuario (POST) y desenlaza un adjunto (DELETE) sin
 * borrar el archivo. Solo con sesión y con un rol que puede cambiar (@see canEdit).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { isUuid, type DELETEDocumentFilesType, type POSTDocumentFilesType } from '@lib/api/DocumentsApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

export class DocumentFilesController extends ApiController {
    static override readonly requiresSession = true

    /**
     * El documento del cuerpo de la petición ({ documentId })
     *
     * @returns El documento, o null si no existe
     */
    async findDocument(): Promise<Document | null> {
        let body = this.request.body
        return ApiController.findById(Document, ApiController.validId(isObject(body) ? body.documentId : null))
    }

    /**
     * Enlaza un archivo a un documento
     */
    override async POST(): Promise<ControllerResponse> {
        if (!canEdit(this.request.user!.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let document = await this.findDocument()
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        let body = this.request.body as { fileId?: unknown }
        let file = await FileStorage.findReadable(ApiController.validId(body.fileId), this.request.user)
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        if ((await DocumentFile.count({ where: { documentId: document.id, fileId: file.id } })) > 0) {
            return this.message(409, 'Ese archivo ya está adjunto a este documento')
        }
        let attachment = await DocumentFile.create({ documentId: document.id, fileId: file.id })
        return this.json(201, Documents.fileToJson(attachment, file) satisfies POSTDocumentFilesType.server)
    }

    /**
     * Desenlaza un adjunto de su documento
     */
    override async DELETE(): Promise<ControllerResponse> {
        if (!canEdit(this.request.user!.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let document = await this.findDocument()
        let uuid = (this.request.body as { uuid?: unknown } | undefined)?.uuid
        let attachment = document === null || !isUuid(uuid) ? null : await DocumentFile.findOne({ where: { documentId: document.id, uuid } })
        if (attachment === null) {
            return this.message(404, 'El adjunto no existe')
        }
        await attachment.destroy()
        return this.json(200, { message: 'Adjunto quitado del documento' } satisfies DELETEDocumentFilesType.server)
    }
}
