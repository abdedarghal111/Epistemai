/**
 * Controlador de una ruta de la API que recibe un archivo en el cuerpo de un POST (@see ApiController). Declara en
 * upload los Content-Type que acepta y el tamaño máximo; HttpController comprueba que la petición puede subir el
 * archivo (admitsUpload()) antes de leer el cuerpo, y lo deja en uploaded().
 */
import { ApiController } from '@server/http/ApiController.server.mjs'
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'

export class UploadController extends ApiController {
    /** Los Content-Type que acepta el cuerpo y su tamaño máximo, en bytes. */
    static readonly upload: { types: readonly string[], limit: number } = { types: [], limit: 0 }

    /**
     * Si una petición puede subir un archivo a la ruta, antes de leer su cuerpo; por defecto, si la ruta admite a su
     * usuario (@see admits())
     *
     * @param request - La petición, con su sesión ya cargada
     */
    static admitsUpload(request: HttpRequest): boolean {
        return this.admits(request.user)
    }

    /**
     * El archivo recibido en el cuerpo
     *
     * @returns Su contenido, o null si no hay o está vacío
     */
    uploaded(): Buffer | null {
        let data = this.request.body
        return Buffer.isBuffer(data) && data.length > 0 ? data : null
    }

    /**
     * El Content-Type del archivo recibido, sin parámetros y en minúsculas
     */
    uploadedType(): string {
        return this.request.req.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() ?? ''
    }
}
