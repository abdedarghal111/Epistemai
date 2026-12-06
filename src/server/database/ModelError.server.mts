/**
 * Error de un modelo: una comprobación del modelo que no se cumple (@see BaseModel), con el estado HTTP y el mensaje
 * que se responden a la petición (@see HttpController.setupErrors).
 */
export class ModelError extends Error {
    /** El estado HTTP de la respuesta. */
    readonly status: number

    /**
     * @param status - El estado HTTP de la respuesta
     * @param message - El mensaje de la respuesta
     */
    constructor(status: number, message: string) {
        super(message)
        this.name = 'ModelError'
        this.status = status
    }
}
