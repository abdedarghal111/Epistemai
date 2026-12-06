/**
 * Ayudantes de los tests del conector de la IA: envían mensajes JSON-RPC al manejador MCP (@see AI_MCP_HANDLER) en
 * nombre de un usuario, sin servidor HTTP, y devuelven su respuesta ya leída.
 */
import type { User } from '@server/database/models/User.server.mjs'
import { AI_MCP_HANDLER } from '@server/ai/AiTools.server.mjs'

let nextId = 1

/**
 * Envía un mensaje JSON-RPC al manejador MCP con el usuario dado
 *
 * @param user - El usuario del token
 * @param method - El método JSON-RPC
 * @param params - Sus parámetros
 * @returns El estado y el cuerpo de la respuesta
 */
export async function rpc(user: User, method: string, params: Record<string, unknown> = {}) {
    let request = new Request('https://www.epistemai.test/hash/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'accept': 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
        body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
    })
    let authInfo = { token: 't', clientId: 'claude', scopes: ['portal'], expiresAt: Date.now() / 1000 + 60, extra: { user } }
    let response = await AI_MCP_HANDLER.fetch(request, { authInfo })
    // la respuesta llega como JSON o como un evento SSE con el JSON en su línea data:
    let text = await response.text()
    let data = text.split('\n').find(line => line.startsWith('data: '))?.slice(6) ?? text
    return { status: response.status, body: JSON.parse(data) }
}

/**
 * Usa una herramienta con el usuario dado
 *
 * @param user - El usuario del token
 * @param name - El nombre de la herramienta
 * @param args - Sus datos de entrada
 * @returns El texto de su resultado y si es un error
 */
export async function callTool(user: User, name: string, args: Record<string, unknown> = {}) {
    let { body } = await rpc(user, 'tools/call', { name, arguments: args })
    return { text: body.result.content[0].text as string, isError: body.result.isError === true }
}
