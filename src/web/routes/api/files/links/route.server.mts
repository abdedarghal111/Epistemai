/**
 * Controlador de FILE_LINKS_API_URL (@see /src/lib/api/FilesApi.mts): lista los enlaces de un archivo (GET
 * ?fileId=…), crea uno permanente o temporal (POST) y lo anula (DELETE). Solo para quien gestiona el archivo (los
 * admin y quien lo subió).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { StoredFile } from '@server/database/models/StoredFile.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { FileLinks } from '@server/files/FileLinks.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { linkMinutes, type DELETEFileLinksType, type GETFileLinksType, type POSTFileLinksType } from '@lib/api/FilesApi.mjs'

export class FileLinksController extends ApiController {
    static override readonly requiresSession = true

    /**
     * Busca un archivo que gestiona el usuario
     *
     * @param id - El id del archivo
     * @returns El archivo, o null si no existe o no lo gestiona
     */
    async findManaged(id: number | null): Promise<StoredFile | null> {
        let file = await ApiController.findById(StoredFile, id)
        return file !== null && FileStorage.canManage(file, this.request.user) ? file : null
    }

    /**
     * Los enlaces de un archivo
     */
    override async GET(): Promise<ControllerResponse> {
        let file = await this.findManaged(this.queryId('fileId'))
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        return this.json(200, { links: await FileLinks.list(file.id) } satisfies GETFileLinksType.server)
    }

    /**
     * Crea un enlace
     */
    override async POST(): Promise<ControllerResponse> {
        let body = this.request.body
        let file = await this.findManaged(isObject(body) ? ApiController.validId(body.fileId) : null)
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        let minutes = linkMinutes(isObject(body) ? body.minutes : undefined)
        if (minutes === undefined) {
            return this.message(400, 'La duración no es válida')
        }

        let created = await FileLinks.create(file, minutes, this.request.user!)
        if (created === null) {
            return this.message(503, 'Hay demasiados enlaces temporales; vuelve a intentarlo más tarde')
        }
        return this.json(201, created satisfies POSTFileLinksType.server)
    }

    /**
     * Anula un enlace
     */
    override async DELETE(): Promise<ControllerResponse> {
        let id = isObject(this.request.body) ? this.request.body.id : undefined
        let file = await this.findManaged(await FileLinks.fileIdOf(id))
        if (file === null) {
            return this.message(404, 'El enlace no existe')
        }

        await FileLinks.revoke(id as string)
        return this.json(200, { message: 'Enlace anulado' } satisfies DELETEFileLinksType.server)
    }
}
