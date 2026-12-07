/**
 * Controlador de DOCUMENTS_API_URL (@see /src/lib/api/DocumentsApi.mts), los documentos: la lista con la búsqueda o un
 * documento entero (GET), crear uno (POST), cambiarlo (PATCH) y borrarlo con sus versiones y sus adjuntos (DELETE).
 * Solo con sesión; crear y cambiar, solo con un rol que puede cambiar (@see canEdit); y borrar, solo con un rol que
 * puede borrar (@see canDelete).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import {
    isVersionNumber,
    validateDocument,
    type DELETEDocumentsType,
    type GETDocumentsType,
    type GETDocumentType,
    type PATCHDocumentsType,
    type POSTDocumentsType,
} from '@lib/api/DocumentsApi.mjs'
import { canDelete, canEdit } from '@lib/api/AccountApi.mjs'

export class DocumentsController extends ApiController {
    static override readonly requiresSession = true

    /**
     * La lista de los documentos (con ?q=…, los que llevan lo buscado) o, con ?id=…, un documento entero
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user!
        let vocabulary = await Documents.vocabulary()
        if (this.request.req.query.id !== undefined) {
            let document = await ApiController.findById(Document, this.queryId())
            if (document === null) {
                return this.message(404, 'El documento no existe')
            }
            return this.json(200, { document: await Documents.toFull(document, user), ...vocabulary, role: user.role } satisfies GETDocumentType.server)
        }
        let search = typeof this.request.req.query.q === 'string' ? this.request.req.query.q.slice(0, 200) : ''
        let documents = await Documents.search(search)
        return this.json(200, { documents: await Documents.toItems(documents), ...vocabulary, role: user.role } satisfies GETDocumentsType.server)
    }

    /**
     * Crea un documento
     */
    override async POST(): Promise<ControllerResponse> {
        let user = this.request.user!
        if (!canEdit(user.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let result = validateDocument(this.request.body)
        if ('error' in result) {
            return this.message(400, result.error)
        }
        let document = await Documents.create(result.fields, user)
        return this.json(201, await Documents.toFull(document, user) satisfies POSTDocumentsType.server)
    }

    /**
     * Cambia un documento, si nadie lo ha cambiado desde la versión que se editó; si no cambia nada, no guarda otra
     * versión
     */
    override async PATCH(): Promise<ControllerResponse> {
        let user = this.request.user!
        if (!canEdit(user.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let document = await ApiController.findById(Document, this.bodyId())
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        let result = validateDocument(this.request.body)
        if ('error' in result) {
            return this.message(400, result.error)
        }
        let version = (this.request.body as { version?: unknown }).version
        if (!isVersionNumber(version)) {
            return this.message(400, 'Falta la versión que se ha editado')
        }
        if (version !== document.version) {
            return this.message(409, `Alguien ha guardado la versión ${document.version} mientras editabas. Copia tus cambios, recarga la página y vuelve a aplicarlos.`)
        }
        if (!Documents.sameFields(document, result.fields)) {
            await Documents.update(document, result.fields, user)
        }
        return this.json(200, await Documents.toFull(document, user) satisfies PATCHDocumentsType.server)
    }

    /**
     * Borra un documento con sus versiones y sus adjuntos (los archivos siguen en la biblioteca)
     */
    override async DELETE(): Promise<ControllerResponse> {
        if (!canDelete(this.request.user!.role)) {
            return this.message(403, 'Solo la administración puede borrar documentos')
        }
        let document = await ApiController.findById(Document, this.bodyId())
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        await document.destroy()
        return this.json(200, { message: 'Documento borrado' } satisfies DELETEDocumentsType.server)
    }
}
