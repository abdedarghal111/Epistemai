/**
 * Controlador de FILE_DOWNLOAD_API_URL (@see /src/lib/api/FilesApi.mts): envía un archivo (GET ?id=…) a quien lo
 * puede ver. Solo con sesión.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'

export class FileDownloadController extends ApiController {
    static override readonly requiresSession = true

    /**
     * Envía el archivo
     */
    override async GET(): Promise<ControllerResponse> {
        let file = await FileStorage.findReadable(this.queryId(), this.request.user)
        if (file === null) {
            return this.message(404, 'El archivo no existe')
        }
        return FileStorage.response(file)
    }
}
