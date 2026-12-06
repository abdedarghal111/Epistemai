/**
 * Los tipos de ERRORS_API_URL: el registro de los errores del servidor, que solo ven los admins, y si cada uno está
 * visto (@see /src/web/routes/api/errors/route.server.mts y /src/web/components/Errors.svelte).
 */

/** La página del registro de errores. */
export const ERRORS_URL = '/errors'

/** La url de la API del registro de errores. */
export const ERRORS_API_URL = '/api/errors'

/** Los errores que se envían como mucho a la página: primero los que no están vistos y después los más nuevos. */
export const MAX_SHOWN_ERRORS = 200

/** Un error del registro, tal como lo envía el servidor. */
export interface ErrorEntry {
    id: number
    // cuándo pasó, en ISO
    createdAt: string
    // dónde pasó (p. ej. «SERVER ERROR» o «IA»)
    source: string
    name: string
    message: string
    // la traza ('' si no la tiene)
    stack: string
    // la causa y los datos propios del error, en JSON ('' si no tiene)
    details: string
    // la petición en la que pasó (p. ej. «GET /files · ana»; '' si no pasó en una)
    context: string
    // cuándo lo marcó como visto un admin, en ISO (null: sin ver)
    seenAt: string | null
}

/** GET ERRORS_API_URL: los errores (como mucho MAX_SHOWN_ERRORS), cuántos hay en total y cuántos sin ver. */
export namespace GETErrorsType {
    export interface server {
        errors: ErrorEntry[]
        total: number
        unseen: number
    }
}

/** PATCH ERRORS_API_URL: marca un error como visto o sin ver; lo devuelve con cuántos quedan sin ver. */
export namespace PATCHErrorsType {
    export interface client {
        id: number
        seen: boolean
    }
    export interface server {
        error: ErrorEntry
        unseen: number
    }
}
