/**
 * Llamada interna a un controlador: atiende una petición con un controlador del registro de rutas sin pasar por el
 * servidor HTTP, con el método, el cuerpo, la query y el usuario dados, y devuelve su respuesta (@see Controller).
 */
import type { Controller, ControllerResponse } from '@server/http/Controller.server.mjs'
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import type { User } from '@server/database/models/User.server.mjs'

/** La petición que se atiende. */
export interface ControllerCall {
    method: string
    body?: unknown
    query?: Record<string, string>
    // las cabeceras, en minúsculas
    headers?: Record<string, string>
    // el usuario de la sesión (null: sin sesión)
    user?: User | null
}

/**
 * Atiende una petición con un controlador
 *
 * @param route - El controlador de la ruta
 * @param call - La petición
 * @returns Lo que responde el controlador
 */
export async function callController(route: typeof Controller, call: ControllerCall): Promise<ControllerResponse> {
    let request = {
        method: call.method,
        body: call.body,
        user: call.user ?? null,
        ip: '',
        req: { query: call.query ?? {}, headers: call.headers ?? {} },
        res: { set: () => undefined },
    } as unknown as HttpRequest
    return new route(request).run()
}
