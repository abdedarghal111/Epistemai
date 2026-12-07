/**
 * Controlador de AI_UPLOAD_API_URL (@see /src/lib/api/AiApi.mts): recibe el archivo que sube la IA desde su propio
 * entorno por un enlace de un solo uso (@see AiUploads), con su id en la query, y lo guarda en la biblioteca en nombre
 * del usuario del enlace si su rol puede cambiar (@see canEdit), preparado con prepareAttachment (POST). La subida
 * queda en el registro de la IA. Solo con el conector activado, y el archivo solo se lee si el enlace existe y no ha
 * caducado.
 */
import { UploadController } from '@server/http/UploadController.server.mjs'
import type { ControllerResponse } from '@server/http/Controller.server.mjs'
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AiLog } from '@server/ai/AiLog.server.mjs'
import { AiUploads } from '@server/ai/AiUploads.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { prepareAttachment, UploadError, type PreparedUpload } from '@server/files/Uploads.server.mjs'
import { MAX_ATTACHMENT_BYTES } from '@lib/api/FilesApi.mjs'
import type { AiUploadResult } from '@lib/api/AiApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

export class AiUploadController extends UploadController {
    static override readonly upload = { types: ['application/octet-stream'], limit: MAX_ATTACHMENT_BYTES }

    /**
     * Solo con el conector activado y un enlace de subida sin usar, antes de leer el archivo
     */
    static override admitsUpload(request: HttpRequest): boolean {
        return AiAuth.settings !== null && AiUploads.find(request.req.query.id) !== null
    }

    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.settings !== null
    }

    /**
     * Guarda el archivo del enlace en la biblioteca (si ya estaba y el usuario lo puede ver, responde el que había)
     */
    override async POST(): Promise<ControllerResponse> {
        let upload = AiUploads.take(this.request.req.query.id)
        let user = upload === null ? null : await User.findByPk(upload.userId)
        if (upload === null || user === null) {
            return this.message(404, 'El enlace de subida no existe, ha caducado o ya se ha usado. Pide otro con la herramienta crear_subida.')
        }
        if (!canEdit(user.role)) {
            return this.message(403, 'El usuario del enlace ya no puede subir archivos')
        }
        let data = this.uploaded()
        if (data === null) {
            return this.message(400, 'Falta el archivo: envíalo como cuerpo, con Content-Type: application/octet-stream')
        }

        let prepared: PreparedUpload
        try {
            prepared = await prepareAttachment(data, upload.name)
        } catch (error) {
            if (error instanceof UploadError) {
                return this.message(400, error.message)
            }
            throw error
        }
        let { file, repeated } = await FileStorage.save(prepared.data, prepared.name, prepared.type, user.id)
        let visible = !repeated || await FileStorage.canRead(file, user)
        await AiLog.add({ event: 'uploaded', userId: user.id, username: user.username, tool: 'crear_subida', args: { name: upload.name, fileId: visible ? file.id : null }, ok: visible })
        if (!visible) {
            return this.message(409, 'Este archivo ya está en la biblioteca, pero el usuario no lo puede ver')
        }
        return this.json(repeated ? 200 : 201, { id: file.id, name: file.name, type: file.type, bytes: file.bytes, repeated } satisfies AiUploadResult)
    }
}
