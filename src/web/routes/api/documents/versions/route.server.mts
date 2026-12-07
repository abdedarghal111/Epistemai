/**
 * Controlador de DOCUMENT_VERSIONS_API_URL (@see /src/lib/api/DocumentsApi.mts), las versiones de los documentos: la
 * lista de las de un documento (GET ?documentId=…) y recuperar una como una versión nueva, con sus campos y sin tocar
 * las demás ni los adjuntos (POST). Solo para la administración.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentVersion } from '@server/database/models/DocumentVersion.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { isVersionNumber, type GETDocumentVersionsType, type POSTDocumentVersionsType } from '@lib/api/DocumentsApi.mjs'

export class DocumentVersionsController extends ApiController {
    static override readonly requiresAdmin = true

    /**
     * Las versiones de un documento, de la última a la primera
     */
    override async GET(): Promise<ControllerResponse> {
        let document = await ApiController.findById(Document, this.queryId('documentId'))
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        return this.json(200, { versions: await Documents.versionsOf(document) } satisfies GETDocumentVersionsType.server)
    }

    /**
     * Recupera una versión: guarda sus campos como una versión nueva del documento
     */
    override async POST(): Promise<ControllerResponse> {
        let body = this.request.body
        let document = await ApiController.findById(Document, ApiController.validId(isObject(body) ? body.documentId : null))
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        let number = isObject(body) ? body.number : null
        let version = isVersionNumber(number) ? await DocumentVersion.findOne({ where: { documentId: document.id, number } }) : null
        if (version === null) {
            return this.message(404, 'La versión no existe')
        }
        if (Documents.sameFields(document, Documents.fieldsOf(version))) {
            return this.message(409, `La versión ${version.number} es igual que la actual`)
        }
        await Documents.update(document, Documents.fieldsOf(version), this.request.user!, version.number)
        return this.json(200, await Documents.toFull(document, this.request.user!) satisfies POSTDocumentVersionsType.server)
    }
}
