/**
 * Las herramientas de la IA de la biblioteca de archivos (@see /src/server/ai/AiTools.server.mts): verlos, ver lo que
 * hay dentro de uno (las imágenes reducidas a AI_IMAGE_SIDE y los textos hasta AI_MAX_TEXT) y crear el enlace de un solo
 * uso con el que la IA sube un archivo desde su propio entorno (@see AiUploads).
 */
import * as z from 'zod'
import { readFile } from 'fs/promises'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AiUploads } from '@server/ai/AiUploads.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { extensionOf, imagePreview } from '@server/files/Uploads.server.mjs'
import { FilesController } from '@routes/api/files/route.server.mjs'
import { call, ID, ToolError, type AiTool } from '@server/ai/tools/AiTool.server.mjs'
import { applyQuery, QUERY } from '@server/ai/tools/Query.server.mjs'
import { ATTACHMENT_EXTENSIONS, cleanAttachmentName, MAX_ATTACHMENT_BYTES, type GETFilesType } from '@lib/api/FilesApi.mjs'
import { AI_UPLOAD_API_URL } from '@lib/api/AiApi.mjs'

/** El lado más largo, en píxeles, de las imágenes que ve la IA. */
export const AI_IMAGE_SIDE = 1568

/** Los caracteres que lee la IA de un archivo de texto. */
export const AI_MAX_TEXT = 100_000

/** Las herramientas de la biblioteca de archivos. */
export const FILE_TOOLS: AiTool[] = [
    {
        name: 'listar_archivos',
        title: 'Listar los archivos',
        description: 'Los archivos de la biblioteca que puede ver el usuario (files), con su nombre, su tipo, su tamaño y dónde se usan (usedIn, p. ej. «Documento: Tolerancias del PLA»). Se pueden buscar, filtrar, ordenar y recortar. Para ver lo que hay dentro de uno, usa ver_archivo.',
        input: QUERY,
        kind: 'read',
        run: async (user, args) => applyQuery({ files: (await call<GETFilesType.server>(FilesController, user)).files }, args),
    },
    {
        name: 'ver_archivo',
        title: 'Ver un archivo',
        description: `Lo que hay dentro de un archivo que puede ver el usuario: las imágenes se ven (reducidas a ${AI_IMAGE_SIDE} px por el lado más largo) y los textos se leen (hasta ${AI_MAX_TEXT} caracteres). Sirve, p. ej., para saber qué muestra una imagen antes de describirla en un documento. De los demás tipos solo da sus datos.`,
        input: z.object({ id: ID.describe('El id del archivo (en listar_archivos)') }),
        kind: 'read',
        content: true,
        run: async (user, args) => {
            let file = await FileStorage.findReadable(Number(args.id), user)
            if (file === null) {
                throw new ToolError('El archivo no existe')
            }
            let info = { id: file.id, name: file.name, type: file.type, bytes: file.bytes }
            let data = await readFile(file.path)
            if (file.type.startsWith('image/')) {
                let preview = await imagePreview(data, AI_IMAGE_SIDE)
                if (preview !== null) {
                    return [{ type: 'text', text: JSON.stringify(info) }, { type: 'image', data: preview.toString('base64'), mimeType: 'image/webp' }]
                }
            }
            if (file.type.startsWith('text/') || file.type === 'application/json') {
                let text = data.toString('utf-8')
                let cut = text.length > AI_MAX_TEXT ? { recortado: `${text.length - AI_MAX_TEXT} caracteres más` } : {}
                return [{ type: 'text', text: JSON.stringify({ ...info, ...cut }) }, { type: 'text', text: text.slice(0, AI_MAX_TEXT) }]
            }
            return [{ type: 'text', text: JSON.stringify({ ...info, mensaje: 'Este tipo de archivo no se puede ver ni leer' }) }]
        },
    },
    {
        name: 'crear_subida',
        title: 'Subir un archivo',
        description: `Crea un enlace de un solo uso, que caduca a los ${AiUploads.UPLOAD_MS / 60_000} minutos, para subir a la biblioteca un archivo desde tu propio entorno (p. ej. una imagen que el usuario ha adjuntado al chat): envía el archivo con una petición POST al enlace, con el archivo como cuerpo y Content-Type: application/octet-stream (hasta ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB). La respuesta es el archivo guardado, con su id, para usarlo después (p. ej. en poner_fotos_variante); las imágenes se guardan en WebP. Si ya estaba en la biblioteca, responde el que había.`,
        input: z.object({
            nombre: z.string().trim().min(1).max(200).describe(`El nombre del archivo, con su extensión (${ATTACHMENT_EXTENSIONS.join(', ')})`),
        }),
        kind: 'write',
        check: async (user, args) => {
            let name = cleanAttachmentName(args.nombre)
            if (name === null || !(ATTACHMENT_EXTENSIONS as readonly string[]).includes(extensionOf(name))) {
                throw new ToolError(`El nombre tiene que llevar una de estas extensiones: ${ATTACHMENT_EXTENSIONS.join(', ')}`)
            }
        },
        run: async (user, args) => {
            let id = AiUploads.create(user.id, cleanAttachmentName(args.nombre)!)
            if (id === null) {
                throw new ToolError(`Ya hay ${AiUploads.MAX_PER_USER} enlaces de subida sin usar: usa esos o espera a que caduquen`)
            }
            let url = `${AiAuth.origin()}${AI_UPLOAD_API_URL}?id=${id}`
            return {
                enlace: url,
                caduca: new Date(Date.now() + AiUploads.UPLOAD_MS).toISOString(),
                ejemplo: `curl -sS -X POST -H 'Content-Type: application/octet-stream' --data-binary @archivo '${url}'`,
            }
        },
    },
]
