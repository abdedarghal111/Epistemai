/**
 * Controlador de FILES_API_URL (@see /src/lib/api/FilesApi.mts), la biblioteca de archivos: lista los archivos que
 * puede ver el usuario (GET), sube uno que no esté ya en ella (POST ?name=…, con el archivo como cuerpo, preparado con
 * prepareAttachment), cambia quién puede ver uno (PATCH) y lo borra definitivamente (DELETE). Solo con sesión; subir,
 * solo con un rol que puede cambiar (@see canEdit); cambiar, solo quien gestiona el archivo (@see
 * FileStorage.canManage); y borrar, solo con un rol que puede borrar (@see canDelete).
 */
import { UploadController } from '@server/http/UploadController.server.mjs'
import type { ControllerResponse } from '@server/http/Controller.server.mjs'
import { StoredFile } from '@server/database/models/StoredFile.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { prepareAttachment, UploadError, type PreparedUpload } from '@server/files/Uploads.server.mjs'
import { cleanAttachmentName, MAX_ATTACHMENT_BYTES, validateAccess, type DELETEFilesType, type GETFilesType, type PATCHFilesType, type POSTFilesType } from '@lib/api/FilesApi.mjs'
import { canDelete, canEdit } from '@lib/api/AccountApi.mjs'

export class FilesController extends UploadController {
    static override readonly requiresSession = true
    static override readonly upload = { types: ['application/octet-stream'], limit: MAX_ATTACHMENT_BYTES }

    /**
     * Busca un archivo que gestiona el usuario
     *
     * @returns El archivo, o null si no existe o no lo gestiona
     */
    async findManaged(): Promise<StoredFile | null> {
        let file = await UploadController.findById(StoredFile, this.bodyId())
        return file !== null && FileStorage.canManage(file, this.request.user) ? file : null
    }

    /**
     * Los archivos que puede ver el usuario y los usuarios, para elegir quién los ve
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user!
        let [files, users] = await Promise.all([
            FileStorage.readableBy(user),
            User.findAll({ order: [['username', 'ASC']] }),
        ])
        return this.json(200, {
            files: await FileStorage.toJson(files, user),
            users: users.map(other => ({ id: other.id, username: other.username })),
            role: user.role,
        } satisfies GETFilesType.server)
    }

    /**
     * Sube un archivo a la biblioteca
     */
    override async POST(): Promise<ControllerResponse> {
        if (!canEdit(this.request.user!.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let data = this.uploaded()
        if (data === null) {
            return this.message(400, 'Falta el archivo')
        }
        let name = cleanAttachmentName(this.request.req.query.name)
        if (name === null) {
            return this.message(400, 'El nombre del archivo no es válido')
        }

        let prepared: PreparedUpload
        try {
            prepared = await prepareAttachment(data, name)
        } catch (error) {
            if (error instanceof UploadError) {
                return this.message(400, error.message)
            }
            throw error
        }

        let { file, repeated } = await FileStorage.save(prepared.data, prepared.name, prepared.type, this.request.user!.id)
        if (repeated) {
            return this.message(409, 'Este archivo ya está en la biblioteca')
        }
        let [json] = await FileStorage.toJson([file], this.request.user!)
        return this.json(201, json! satisfies POSTFilesType.server)
    }

    /**
     * Cambia quién puede ver un archivo
     */
    override async PATCH(): Promise<ControllerResponse> {
        let file = await this.findManaged()
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        let result = validateAccess(this.request.body)
        if ('error' in result) {
            return this.message(400, result.error)
        }
        let { visibility, userIds } = result.fields
        if ((await User.count({ where: { id: userIds } })) !== userIds.length) {
            return this.message(400, 'Algún usuario no existe')
        }

        await FileStorage.setAccess(file, visibility, userIds)
        let [json] = await FileStorage.toJson([file], this.request.user!)
        return this.json(200, json! satisfies PATCHFilesType.server)
    }

    /**
     * Borra un archivo definitivamente, del disco, con sus enlaces, sus permisos y sus adjuntos (y deja sin foto los
     * productos que lo usan)
     */
    override async DELETE(): Promise<ControllerResponse> {
        if (!canDelete(this.request.user!.role)) {
            return this.message(403, 'Solo la administración puede borrar archivos')
        }
        let file = await this.findManaged()
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }

        await file.destroy()
        return this.json(200, { message: 'Archivo eliminado definitivamente' } satisfies DELETEFilesType.server)
    }
}
