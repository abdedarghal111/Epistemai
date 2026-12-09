/**
 * La herramienta de la IA de los enlaces (@see /src/server/ai/AiTools.server.mts): la dirección del portal en la que se
 * ve cada documento o archivo, por su tipo y su id.
 */
import * as z from 'zod'
import type { User } from '@server/database/models/User.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { ID, type AiTool } from '@server/ai/tools/AiTool.server.mjs'
import { DOCUMENT_URL } from '@lib/api/DocumentsApi.mjs'
import { FILE_DOWNLOAD_API_URL } from '@lib/api/FilesApi.mjs'

/** Los tipos que se pueden enlazar. */
const KINDS = ['documento', 'archivo'] as const

/**
 * La ruta de la página de un documento o de un archivo
 *
 * @param user - El usuario que la pide
 * @param kind - Su tipo
 * @param id - Su id
 * @returns La ruta, o null si no existe o el usuario no puede ver el archivo
 */
async function pathOf(user: User, kind: typeof KINDS[number], id: number): Promise<string | null> {
    if (kind === 'archivo') {
        return await FileStorage.findReadable(id, user) === null ? null : `${FILE_DOWNLOAD_API_URL}?id=${id}`
    }
    return await Document.findByPk(id) === null ? null : `${DOCUMENT_URL}?id=${id}`
}

/** La herramienta de los enlaces. */
export const LINK_TOOLS: AiTool[] = [
    {
        name: 'ver_enlaces',
        title: 'Ver los enlaces del portal',
        description: 'La dirección del portal en la que se ve cada documento o archivo de la biblioteca, por su tipo y su id, para pasársela al usuario. Un archivo se abre o se descarga en su enlace. Lo que no existe o el usuario no puede ver sale con enlace null.',
        input: z.object({
            elementos: z.array(z.object({
                tipo: z.enum(KINDS).describe('Qué es'),
                id: ID.describe('Su id'),
            })).min(1).max(50).describe('Las cosas de las que se quiere el enlace'),
        }),
        kind: 'read',
        run: async (user, args) => {
            let items = args.elementos as { tipo: typeof KINDS[number], id: number }[]
            return Promise.all(items.map(async ({ tipo, id }) => {
                let path = await pathOf(user, tipo, id)
                return { tipo, id, enlace: path === null ? null : `${AiAuth.origin()}${path}` }
            }))
        },
    },
]
