/**
 * Las llamadas del navegador a la API del portal: envían y reciben JSON y convierten las respuestas de error en un
 * Error con el mensaje del servidor.
 */

/**
 * Llama a una ruta de la API
 *
 * @param url - La url de la ruta
 * @param method - El método HTTP
 * @param payload - Los datos que se envían, si los hay: un archivo (Blob) tal cual, con su tipo (o
 *  application/octet-stream si no lo tiene), o cualquier otra cosa como JSON
 * @returns Lo que responde el servidor
 * @throws Error con el mensaje del servidor si la respuesta no es correcta, o si no se puede conectar
 */
export async function callApi<Result>(url: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', payload?: unknown): Promise<Result> {
    let headers: Record<string, string> = { 'Accept': 'application/json' }
    let body: BodyInit | undefined
    if (payload instanceof Blob) {
        headers['Content-Type'] = payload.type || 'application/octet-stream'
        body = payload
    } else if (payload !== undefined) {
        headers['Content-Type'] = 'application/json'
        body = JSON.stringify(payload)
    }

    let response: Response
    try {
        response = await fetch(url, { method, headers, body })
    } catch {
        throw new Error('No se ha podido conectar con el servidor')
    }

    let data = await response.json().catch(() => null)
    if (!response.ok) {
        throw new Error(typeof data?.message === 'string' ? data.message : 'Algo ha fallado en el servidor')
    }
    return data as Result
}
