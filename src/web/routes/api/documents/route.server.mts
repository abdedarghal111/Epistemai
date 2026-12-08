/**
 * Controlador de DOCUMENTS_API_URL (@see /src/lib/api/DocumentsApi.mts), los documentos: la lista con la búsqueda o un
 * documento entero (GET), crear uno (POST), cambiarlo o esconderlo (PATCH) y borrarlo con sus versiones, sus adjuntos
 * y sus enlaces (DELETE). Solo con sesión; los escondidos, crear y cambiar, solo con un rol que puede cambiar (@see canEdit); y
 * borrar, solo con un rol que puede borrar (@see canDelete).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import {
    hiddenOf,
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
     * La lista de los documentos que puede ver el usuario (con ?q=…, los que llevan lo buscado) o, con ?id=…, uno
     * entero
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user!
        let vocabulary = await Documents.vocabulary(user)
        if (this.request.req.query.id !== undefined) {
            let document = await ApiController.findById(Document, this.queryId())
            if (document === null || !Documents.canSee(document, user)) {
                return this.message(404, 'El documento no existe')
            }
            return this.json(200, { document: await Documents.toFull(document, user), ...vocabulary, role: user.role } satisfies GETDocumentType.server)
        }
        let search = typeof this.request.req.query.q === 'string' ? this.request.req.query.q.slice(0, 200) : ''
        let documents = await Documents.search(search, user)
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
        let hidden = hiddenOf((this.request.body as { hidden?: unknown }).hidden, false)
        if (hidden === null) {
            return this.message(400, 'Escondido tiene que ser sí o no')
        }
        let document = await Documents.create(result.fields, hidden, user)
        return this.json(201, await Documents.toFull(document, user) satisfies POSTDocumentsType.server)
    }

    /**
     * Cambia un documento, si nadie lo ha cambiado desde la versión que se editó; si no cambian sus campos, no guarda
     * otra versión. Esconderlo o mostrarlo no guarda una versión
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
        let body = this.request.body as { version?: unknown, hidden?: unknown }
        if (!isVersionNumber(body.version)) {
            return this.message(400, 'Falta la versión que se ha editado')
        }
        let hidden = hiddenOf(body.hidden, document.hidden)
        if (hidden === null) {
            return this.message(400, 'Escondido tiene que ser sí o no')
        }
        if (body.version !== document.version) {
            return this.message(409, `Alguien ha guardado la versión ${document.version} mientras editabas. Copia tus cambios, recarga la página y vuelve a aplicarlos.`)
        }
        if (hidden !== document.hidden) {
            await document.update({ hidden })
        }
        if (!Documents.sameFields(document, result.fields)) {
            await Documents.update(document, result.fields, user)
        }
        return this.json(200, await Documents.toFull(document, user) satisfies PATCHDocumentsType.server)
    }

    /**
     * Borra un documento con sus versiones, sus adjuntos y sus enlaces, los suyos y los que llevan a él (los archivos
     * siguen en la biblioteca)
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
