/**
 * Controlador de DOCUMENT_LINKS_API_URL (@see /src/lib/api/DocumentsApi.mts), los enlaces entre documentos: enlaza un
 * documento a otro que puede ver el usuario (POST) y quita un enlace (DELETE) sin cambiar ninguno de los dos. Solo con
 * sesión y con un rol que puede cambiar (@see canEdit).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentLink } from '@server/database/models/DocumentLink.server.mjs'
import { Documents } from '@server/documents/Documents.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { isUuid, type DELETEDocumentLinksType, type POSTDocumentLinksType } from '@lib/api/DocumentsApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

export class DocumentLinksController extends ApiController {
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
     * Enlaza un documento a otro
     */
    override async POST(): Promise<ControllerResponse> {
        let user = this.request.user!
        if (!canEdit(user.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let document = await this.findDocument()
        if (document === null) {
            return this.message(404, 'El documento no existe')
        }
        let body = this.request.body as { targetId?: unknown }
        let target = await ApiController.findById(Document, ApiController.validId(body.targetId))
        if (target === null || !Documents.canSee(target, user)) {
            return this.message(404, 'El documento que se enlaza no existe')
        }
        if (target.id === document.id) {
            return this.message(400, 'Un documento no se puede enlazar a sí mismo')
        }
        if ((await DocumentLink.count({ where: { documentId: document.id, targetId: target.id } })) > 0) {
            return this.message(409, 'Ese documento ya está enlazado desde este')
        }
        let link = await DocumentLink.create({ documentId: document.id, targetId: target.id })
        return this.json(201, Documents.linkToJson(link, target) satisfies POSTDocumentLinksType.server)
    }

    /**
     * Quita un enlace de su documento
     */
    override async DELETE(): Promise<ControllerResponse> {
        if (!canEdit(this.request.user!.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let document = await this.findDocument()
        let uuid = (this.request.body as { uuid?: unknown } | undefined)?.uuid
        let link = document === null || !isUuid(uuid) ? null : await DocumentLink.findOne({ where: { documentId: document.id, uuid } })
        if (link === null) {
            return this.message(404, 'El enlace no existe')
        }
        await link.destroy()
        return this.json(200, { message: 'Enlace quitado del documento' } satisfies DELETEDocumentLinksType.server)
    }
}
