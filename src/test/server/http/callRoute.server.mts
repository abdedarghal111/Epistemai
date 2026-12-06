/**
 * Ayuda de los tests de las rutas: atiende una petición con un controlador sin servidor HTTP, con el método, el
 * cuerpo, la query y el usuario dados, y devuelve su respuesta.
 */
import type { Controller, ControllerResponse } from '@server/http/Controller.server.mjs'
import { callController, type ControllerCall } from '@server/http/callController.server.mjs'

/** La petición que se atiende. */
export type RouteCall = ControllerCall

/** Una respuesta JSON, con sus datos ya tipados. */
export interface JsonResponse<T> {
    status: number
    data: T
}

/**
 * Atiende una petición con un controlador
 *
 * @param route - El controlador de la ruta
 * @param call - La petición
 * @returns Lo que responde el controlador
 */
export async function callRoute(route: typeof Controller, call: RouteCall): Promise<ControllerResponse> {
    return callController(route, call)
}

/**
 * Atiende una petición con un controlador que responde JSON
 *
 * @param route - El controlador de la ruta
 * @param call - La petición
 * @returns El estado y los datos de la respuesta
 * @throws Error si la respuesta no es JSON
 */
export async function callJson<T = { message: string }>(route: typeof Controller, call: RouteCall): Promise<JsonResponse<T>> {
    let response = await callRoute(route, call)
    if (response.kind !== 'json') {
        throw new Error(`La respuesta no es JSON: ${response.kind}`)
    }
    return { status: response.status, data: response.data as T }
}
