/**
 * Las herramientas del conector de la IA: el registro explícito de lo que Claude puede hacer en el portal y el
 * manejador MCP que las sirve (@see /src/web/routes/mcp/route.server.mts). Solo existen las herramientas de
 * TOOLS, que vienen de cada tema (@see /src/server/ai/tools/) más la cola de propuestas. Cada una llama al controlador
 * de la API que hace lo mismo en la web, con el usuario que aprobó el acceso, y su uso queda en el registro de la IA
 * (@see AiLog). Las que leen admiten buscar, filtrar, ordenar y recortar sus listas (@see QUERY). Las que leen y las que
 * crean actúan al momento; las que cambian o borran solo crean una propuesta en la cola (@see AiProposals), con el
 * enlace en el que el usuario la acepta o la rechaza; con un rol que solo consulta, solo las que leen (@see canEdit).
 * Cada usuario puede usar como mucho MAX_CALLS_PER_MINUTE
 * herramientas por minuto, y a la IA solo le llegan los mensajes de error previstos (@see ToolError).
 */
import * as z from 'zod'
import { createMcpHandler, McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import type { User } from '@server/database/models/User.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AiLog } from '@server/ai/AiLog.server.mjs'
import { AiProposals, type AiProposal } from '@server/ai/AiProposals.server.mjs'
import { errorMessage, ToolError, type AiTool } from '@server/ai/tools/AiTool.server.mjs'
import { FILE_TOOLS } from '@server/ai/tools/FileTools.server.mjs'
import { DOCUMENT_TOOLS } from '@server/ai/tools/DocumentTools.server.mjs'
import { LINK_TOOLS } from '@server/ai/tools/LinkTools.server.mjs'
import { AI_PROPOSAL_URL } from '@lib/api/AiApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

/** Las herramientas que puede usar cada usuario por minuto. */
export const MAX_CALLS_PER_MINUTE = 60

/** Cuándo usó cada usuario sus últimas herramientas (en ms), por su id. */
export const RECENT_CALLS = new Map<number, number[]>()

/** Las herramientas, en el orden en que se ofrecen. */
export const TOOLS: AiTool[] = [
    ...DOCUMENT_TOOLS,
    ...FILE_TOOLS,
    ...LINK_TOOLS,
    {
        name: 'ver_cola',
        title: 'Ver la cola de propuestas',
        description: 'La cola de las propuestas sin responder de todos los usuarios (pendientes), en orden, con quién la ha propuesto (de) y si es tuya, y cómo han acabado las de la última hora (acabadas: aceptada, rechazada, fallida o caducada, con quién la respondió y el motivo si falló). No se puede proponer un cambio sobre algo que tiene una propuesta sin responder de otro usuario.',
        input: z.object({}),
        kind: 'read',
        run: async (user) => {
            let since = Date.now() - AiProposals.ANSWERED_MS
            return {
                enlace: `${AiAuth.origin()}${AI_PROPOSAL_URL}`,
                pendientes: AiProposals.pending().map(([, proposal], index) => ({
                    puesto: index + 1,
                    propuesta: proposal.title,
                    herramienta: proposal.tool,
                    de: proposal.username,
                    tuya: proposal.userId === user.id,
                    caduca: new Date(proposal.expiresAt).toISOString(),
                })),
                acabadas: AiProposals.ended.filter(proposal => proposal.at > since).map(proposal => ({
                    propuesta: proposal.title,
                    herramienta: proposal.tool,
                    de: proposal.username,
                    tuya: proposal.userId === user.id,
                    como: proposal.end,
                    por: proposal.by,
                    motivo: proposal.message,
                    cuando: new Date(proposal.at).toISOString(),
                })),
            }
        },
    },
]

/**
 * Una herramienta por su nombre
 *
 * @param name - El nombre
 */
export function findTool(name: string): AiTool | undefined {
    return TOOLS.find(tool => tool.name === name)
}

/**
 * Crea la propuesta de una herramienta que borra o sobrescribe, después de comprobar que se puede hacer (con su
 * describe)
 *
 * @param tool - La herramienta
 * @param user - El usuario que aprobó el acceso
 * @param args - Sus datos de entrada
 * @returns Lo que se dice a la IA: el enlace de la cola, su puesto en ella y cuándo caduca
 * @throws ToolError si no se puede hacer, si otro usuario tiene una propuesta sin responder sobre lo mismo o si el
 * usuario tiene demasiadas propuestas sin responder
 */
async function propose(tool: AiTool, user: User, args: Record<string, unknown>): Promise<unknown> {
    let summary = await tool.describe!(user, args)
    let target = proposalTarget(tool.name, args)
    let other = AiProposals.blocking(target, user.id)
    if (other !== null) {
        throw new ToolError(`${other.username} tiene sin responder una propuesta sobre lo mismo («${other.title}», caduca ${new Date(other.expiresAt).toISOString()}): espera a que se responda o caduque antes de proponer otro cambio aquí (mira la cola con ver_cola)`)
    }
    let id = AiProposals.create({ userId: user.id, username: user.username, tool: tool.name, args, title: summary.title, target })
    if (id === null) {
        throw new ToolError('Hay demasiadas propuestas sin responder: pide al usuario que responda las que tiene')
    }
    let queue = AiProposals.pending()
    return {
        hecho: false,
        propuesta: summary.title,
        enlace: `${AiAuth.origin()}${AI_PROPOSAL_URL}?id=${id}`,
        puesto: queue.findIndex(([other]) => other === id) + 1,
        en_cola: queue.length,
        caduca: new Date(AiProposals.proposals.get(id)!.expiresAt).toISOString(),
        mensaje: 'El cambio no se ha hecho: está en la cola de propuestas. El enlace abre la cola, donde el usuario ve todas las pendientes y las acepta o las rechaza (una a una o todas a la vez, en orden); basta con pasárselo una vez, porque puede dejarlo abierto. Caduca en 15 minutos. Mira cómo van con ver_cola.',
    }
}

/**
 * El objeto que cambia una propuesta: su tipo, del nombre de la herramienta, y su id (p. ej. «documento:5» para
 * editar_documento o borrar_documento con el id 5)
 *
 * @param name - El nombre de la herramienta
 * @param args - Sus datos de entrada
 */
export function proposalTarget(name: string, args: Record<string, unknown>): string {
    return `${name.split('_').at(-1)!}:${String(args.id)}`
}

/**
 * Hace el cambio de una propuesta aceptada y apunta si ha funcionado
 *
 * @param proposal - La propuesta
 * @param user - El usuario que la acepta (el suyo)
 * @throws Error con su mensaje si no se ha podido hacer
 */
export async function applyProposal(proposal: AiProposal, user: User): Promise<void> {
    let ok = false
    try {
        await findTool(proposal.tool)!.run(user, proposal.args)
        ok = true
    } finally {
        await AiLog.add({ event: 'accepted', userId: user.id, username: user.username, tool: proposal.tool, args: proposal.args, ok })
    }
}

/**
 * Apunta una llamada de un usuario, si no ha pasado de MAX_CALLS_PER_MINUTE en el último minuto
 *
 * @param userId - El id del usuario
 * @returns Si puede hacerla
 */
function allowCall(userId: number): boolean {
    let now = Date.now()
    let recent = (RECENT_CALLS.get(userId) ?? []).filter(at => at > now - 60 * 1000)
    if (recent.length >= MAX_CALLS_PER_MINUTE) {
        RECENT_CALLS.set(userId, recent)
        return false
    }
    recent.push(now)
    RECENT_CALLS.set(userId, recent)
    return true
}

/**
 * Usa una herramienta (o crea su propuesta) y apunta su uso; si el usuario ha pasado del límite de llamadas por
 * minuto, no hace ni apunta nada
 *
 * @param tool - La herramienta
 * @param user - El usuario que aprobó el acceso
 * @param args - Sus datos de entrada
 * @returns El resultado para la IA: los datos en JSON, o el mensaje del error
 */
async function runTool(tool: AiTool, user: User, args: Record<string, unknown>): Promise<CallToolResult> {
    if (!allowCall(user.id)) {
        return { content: [{ type: 'text', text: `Demasiadas llamadas seguidas (como mucho ${MAX_CALLS_PER_MINUTE} por minuto): espera un poco` }], isError: true }
    }
    let result: CallToolResult
    try {
        if (tool.kind !== 'read' && !canEdit(user.role)) {
            throw new ToolError('El rol del usuario solo permite consultar')
        }
        await tool.check?.(user, args)
        let data = tool.kind === 'proposal' ? await propose(tool, user, args) : await tool.run(user, args)
        result = { content: tool.content === true ? data as CallToolResult['content'] : [{ type: 'text', text: JSON.stringify(data) }] }
    } catch (error) {
        result = { content: [{ type: 'text', text: errorMessage(error) }], isError: true }
    }
    await AiLog.add({ event: 'tool', userId: user.id, username: user.username, tool: tool.name, args, ok: result.isError !== true })
    return result
}

/**
 * Un servidor MCP con todas las herramientas, para un usuario
 *
 * @param user - El usuario que aprobó el acceso
 */
export function createAiServer(user: User): McpServer {
    let server = new McpServer({ name: 'epistemai', title: 'Epistemai', version: __VERSION__ })
    for (const tool of TOOLS) {
        server.registerTool(tool.name, {
            title: tool.title,
            description: tool.description,
            inputSchema: tool.input,
            annotations: {
                title: tool.title,
                readOnlyHint: tool.kind === 'read',
                destructiveHint: tool.kind === 'proposal',
                openWorldHint: false,
            },
        }, (args) => runTool(tool, user, args as Record<string, unknown>))
    }
    return server
}

/** El manejador MCP: un servidor nuevo en cada petición, con el usuario de su token (en authInfo.extra.user). */
export const AI_MCP_HANDLER = createMcpHandler(({ authInfo }) => createAiServer(authInfo!.extra!.user as User))
