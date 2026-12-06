/**
 * Controlador de PUBLIC_FILE_URL/:token (@see /src/lib/api/FilesApi.mts): envía sin sesión el archivo de un enlace
 * permanente o temporal (@see FileLinks). Un token que no existe, ha caducado o es de un archivo borrado da el
 * mismo 404 que una ruta que no existe.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { FileLinks } from '@server/files/FileLinks.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'

export class PublicFileController extends ApiController {
    /**
     * Envía el archivo del enlace
     */
    override async GET(): Promise<ControllerResponse> {
        let file = await FileLinks.find(this.request.req.params.token)
        if (file === null) {
            return this.notFound()
        }
        return FileStorage.response(file)
    }
}
