/**
 * Las herramientas de la IA de los documentos (@see /src/server/ai/AiTools.server.mts): listarlos, buscarlos, leer uno
 * con sus adjuntos (con el nombre y el id de su archivo), sus enlaces y los documentos que lo enlazan, crear uno
 * (siempre «En pruebas»), adjuntarle un archivo de la biblioteca y enlazarle otro documento al momento, y proponer
 * cambiarlo, borrarlo o quitarle un adjunto o un enlace. Las descripciones llevan las reglas de escritura de los
 * documentos.
 */
import * as z from 'zod'
import { DocumentsController } from '@routes/api/documents/route.server.mjs'
import { DocumentFilesController } from '@routes/api/documents/files/route.server.mjs'
import { DocumentLinksController } from '@routes/api/documents/links/route.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import { DocumentLink } from '@server/database/models/DocumentLink.server.mjs'
import { DocumentVersion } from '@server/database/models/DocumentVersion.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { call, changes, checkName, checkNew, ID, line, lostText, multiline, nameOf, ToolError, type AiTool } from '@server/ai/tools/AiTool.server.mjs'
import { applyQuery, QUERY } from '@server/ai/tools/Query.server.mjs'
import type { User } from '@server/database/models/User.server.mjs'
import {
    ATTACHMENT_SCHEME,
    DOCUMENT_STATE_NAMES,
    DOCUMENT_STATES,
    LINK_SCHEME,
    MAX_DOCUMENT_BODY,
    MAX_DOCUMENT_SUMMARY,
    MAX_DOCUMENT_TAG,
    MAX_DOCUMENT_TAGS,
    MAX_DOCUMENT_TITLE,
    MAX_DOCUMENT_TYPE,
    validateDocument,
    type DocumentFields,
    type FullDocument,
    type GETDocumentsType,
    type GETDocumentType,
    type POSTDocumentFilesType,
    type POSTDocumentLinksType,
    type POSTDocumentsType,
} from '@lib/api/DocumentsApi.mjs'
import { canDelete } from '@lib/api/AccountApi.mjs'

/** Las reglas con las que se escriben los documentos. */
const WRITING_RULES = 'Reglas de escritura: frases claras y afirmativas, en español de España; solo lo comprobado, sin suposiciones ni «quizá», «debería» o «parece»; las medidas con coma decimal y su unidad (0,15 mm); lo que no se ha comprobado no se escribe como un hecho. El texto va en Markdown (títulos con #, listas, tablas, **negrita**, `código` y enlaces); un adjunto se pone con su enlace: ![descripción](adjunto:UUID) para una imagen o [nombre](adjunto:UUID) para otro archivo, con el UUID que da ver_documento o crear_adjunto; y otro documento enlazado se cita con [texto](documento:UUID), con el UUID que da ver_documento o crear_enlace, tantas veces como haga falta.'

/** Los campos de los documentos que da la IA, con su nombre en la API. */
const DOCUMENT_BODY = { titulo: 'title', resumen: 'summary', etiquetas: 'tags', tipo: 'type', estado: 'state', texto: 'body' }

/** El nombre de cada campo en la web. */
const LABELS: Record<keyof DocumentFields, string> = { title: 'Título', summary: 'Resumen', tags: 'Etiquetas', type: 'Tipo', state: 'Estado', body: 'Texto' }

/**
 * Un documento entero que puede ver el usuario
 *
 * @throws ToolError si no existe
 */
async function findDocument(user: User, id: unknown): Promise<FullDocument> {
    return (await call<GETDocumentType.server>(DocumentsController, user, 'GET', { query: { id: String(id) } })).document
}

/**
 * Un documento que da la IA por su id y su título, para comprobar que es el que dice
 *
 * @throws ToolError si no existe o el título no es el suyo
 */
async function namedDocument(user: User, args: Record<string, unknown>): Promise<FullDocument> {
    let document = await findDocument(user, args.id)
    checkName('El documento', args.id, document.title, args.documento)
    return document
}

/**
 * Los campos de un documento con los cambios que da la IA, ya validados
 *
 * @throws ToolError si no son válidos
 */
function changedFields(document: FullDocument, args: Record<string, unknown>): DocumentFields {
    let current: DocumentFields = { title: document.title, summary: document.summary, tags: document.tags, type: document.type, state: document.state, body: document.body }
    let fields: Record<string, unknown> = { ...current }
    for (const [name, field] of Object.entries(DOCUMENT_BODY)) {
        if (args[name] !== undefined) {
            fields[field] = args[name]
        }
    }
    let result = validateDocument(fields)
    if ('error' in result) {
        throw new ToolError(result.error)
    }
    return result.fields
}

/**
 * Un valor de un campo de un documento como texto, para enseñar los cambios
 */
function show(field: string, value: unknown): string {
    if (field === 'state') {
        return DOCUMENT_STATE_NAMES[value as keyof typeof DOCUMENT_STATE_NAMES]
    }
    if (field === 'tags') {
        return (value as string[]).length === 0 ? 'Sin etiquetas' : (value as string[]).join(', ')
    }
    return String(value) === '' ? '(vacío)' : String(value)
}

/** Los campos que se escriben de un documento, para crearlo o cambiarlo. */
const FIELDS_INPUT = {
    resumen: multiline(MAX_DOCUMENT_SUMMARY).optional().describe('Lo esencial del documento, en una o dos frases'),
    etiquetas: z.array(line(MAX_DOCUMENT_TAG).min(1)).max(MAX_DOCUMENT_TAGS).optional().describe('Las etiquetas completas, que sustituyen a las de ahora; usa las que ya existen (en listar_documentos) antes de crear otras'),
    tipo: line(MAX_DOCUMENT_TYPE).optional().describe('El tipo, p. ej. «Prueba», «Guía» o «Ficha»; usa uno de los que ya existen (en listar_documentos) si encaja'),
    texto: multiline(MAX_DOCUMENT_BODY).optional().describe('El texto completo en Markdown, que sustituye al de ahora'),
}

/** Las herramientas de los documentos. */
export const DOCUMENT_TOOLS: AiTool[] = [
    {
        name: 'listar_documentos',
        title: 'Listar los documentos',
        description: 'Los documentos (documents), del último cambiado al primero, con su título, su resumen, sus etiquetas, su tipo, su estado (testing: en pruebas; verified: verificado), si está escondido (hidden: solo lo ven los editores y la administración; lo cambia una persona desde la web) y su versión, sin su texto; y los tipos y las etiquetas que ya se usan (types y tags). Se pueden buscar, filtrar, ordenar y recortar. Para buscar también en el texto, usa buscar_documentos; para leer uno, ver_documento.',
        input: QUERY,
        kind: 'read',
        run: async (user, args) => {
            let { documents, types, tags } = await call<GETDocumentsType.server>(DocumentsController, user)
            return applyQuery({ documents, types, tags }, args)
        },
    },
    {
        name: 'buscar_documentos',
        title: 'Buscar documentos',
        description: 'Los documentos que llevan todas las palabras buscadas en su título, su resumen, sus etiquetas, su tipo o su texto (sin tildes ni mayúsculas), del último cambiado al primero, sin su texto. Para leer uno, usa ver_documento.',
        input: z.object({
            texto: z.string().trim().min(1).max(200).describe('Las palabras que se buscan'),
            limite: z.number().int().min(1).max(500).optional().describe('Cuántos documentos como mucho'),
        }),
        kind: 'read',
        run: async (user, args) => {
            let { documents } = await call<GETDocumentsType.server>(DocumentsController, user, 'GET', { query: { q: String(args.texto) } })
            return applyQuery({ documents }, { limite: args.limite })
        },
    },
    {
        name: 'ver_documento',
        title: 'Leer un documento',
        description: 'Un documento entero: sus campos, su texto en Markdown, su versión, sus adjuntos (files) que puede ver el usuario, cada uno con su UUID (el que se usa en el texto, adjunto:UUID), el id y el nombre de su archivo en la biblioteca, su tipo y su tamaño; los documentos a los que enlaza (links), cada uno con el UUID del enlace (el que se usa en el texto, documento:UUID), su id y su título; y los documentos que lo enlazan (linkedFrom). Para ver lo que hay dentro de un adjunto, usa ver_archivo con su archivo_id; para leer un documento enlazado, ver_documento con su id.',
        input: z.object({ id: ID.describe('El id del documento (en listar_documentos)') }),
        kind: 'read',
        run: async (user, args) => {
            let document = await findDocument(user, args.id)
            let attachments = await DocumentFile.findAll({ where: { uuid: document.files.map(file => file.uuid) } })
            return {
                ...document,
                files: document.files.map(file => ({
                    ...file,
                    archivo_id: attachments.find(attachment => attachment.uuid === file.uuid)?.fileId ?? null,
                    enlace: `${ATTACHMENT_SCHEME}${file.uuid}`,
                })),
                links: document.links.map(link => ({ ...link, enlace: `${LINK_SCHEME}${link.uuid}` })),
            }
        },
    },
    {
        name: 'crear_documento',
        title: 'Crear un documento',
        description: `Crea un documento al momento, siempre «En pruebas»: solo una persona lo marca como verificado. Devuelve el documento con su id. Antes, busca con buscar_documentos que no exista ya uno sobre lo mismo. ${WRITING_RULES}`,
        input: z.object({
            titulo: line(MAX_DOCUMENT_TITLE).min(1).describe('El título: qué es, en pocas palabras'),
            ...FIELDS_INPUT,
        }),
        kind: 'write',
        check: async (user, args) => {
            let { documents } = await call<GETDocumentsType.server>(DocumentsController, user)
            checkNew('el documento', args.titulo, documents.map(document => ({ id: document.id, name: document.title })))
        },
        run: async (user, args) => {
            let fields = { title: args.titulo, summary: args.resumen ?? '', tags: args.etiquetas ?? [], type: args.tipo ?? '', state: 'testing', body: args.texto ?? '' }
            return call<POSTDocumentsType.server>(DocumentsController, user, 'POST', { body: fields })
        },
    },
    {
        name: 'crear_adjunto',
        title: 'Adjuntar un archivo a un documento',
        description: 'Adjunta al momento a un documento un archivo de la biblioteca (en listar_archivos; si no está, súbelo antes con crear_subida). Devuelve el UUID del adjunto y el enlace que se pone en el texto, que después se añade con editar_documento. Si el archivo ya estaba adjunto, da su UUID.',
        input: z.object({
            id: ID.describe('El id del documento'),
            documento: nameOf('del documento'),
            archivo_id: ID.describe('El id del archivo en la biblioteca'),
            archivo: nameOf('del archivo'),
        }),
        kind: 'write',
        check: async (user, args) => {
            await namedDocument(user, args)
            let file = await FileStorage.findReadable(Number(args.archivo_id), user)
            if (file === null) {
                throw new ToolError('El archivo no existe')
            }
            checkName('El archivo', args.archivo_id, file.name, args.archivo)
        },
        run: async (user, args) => {
            const existing = await DocumentFile.findOne({ where: { documentId: Number(args.id), fileId: Number(args.archivo_id) } })
            let file = existing === null
                ? await call<POSTDocumentFilesType.server>(DocumentFilesController, user, 'POST', { body: { documentId: args.id, fileId: args.archivo_id } })
                : (await findDocument(user, args.id)).files.find(other => other.uuid === existing.uuid)!
            let image = file.type.startsWith('image/')
            return { ...file, enlace: `${ATTACHMENT_SCHEME}${file.uuid}`, ejemplo: `${image ? '!' : ''}[${file.name}](${ATTACHMENT_SCHEME}${file.uuid})`, ya_estaba: existing !== null }
        },
    },
    {
        name: 'crear_enlace',
        title: 'Enlazar un documento a otro',
        description: 'Enlaza al momento un documento a otro relacionado (en listar_documentos o buscar_documentos): el enlace sale en los dos documentos, en el que enlaza como «Enlaza a» y en el enlazado como «Lo enlazan». Devuelve el UUID del enlace y el enlace que se pone en el texto para citarlo, tantas veces como haga falta, que después se añade con editar_documento. Si ya estaba enlazado, da su UUID.',
        input: z.object({
            id: ID.describe('El id del documento que enlaza'),
            documento: nameOf('del documento que enlaza'),
            destino_id: ID.describe('El id del documento enlazado'),
            destino: nameOf('del documento enlazado'),
        }),
        kind: 'write',
        check: async (user, args) => {
            await namedDocument(user, args)
            let target = await findDocument(user, args.destino_id)
            checkName('El documento enlazado', args.destino_id, target.title, args.destino)
            if (Number(args.destino_id) === Number(args.id)) {
                throw new ToolError('Un documento no se puede enlazar a sí mismo')
            }
        },
        run: async (user, args) => {
            const existing = await DocumentLink.findOne({ where: { documentId: Number(args.id), targetId: Number(args.destino_id) } })
            let link = existing === null
                ? await call<POSTDocumentLinksType.server>(DocumentLinksController, user, 'POST', { body: { documentId: args.id, targetId: args.destino_id } })
                : (await findDocument(user, args.id)).links.find(other => other.uuid === existing.uuid)!
            return { ...link, enlace: `${LINK_SCHEME}${link.uuid}`, ejemplo: `[${link.title}](${LINK_SCHEME}${link.uuid})`, ya_estaba: existing !== null }
        },
    },
    {
        name: 'editar_documento',
        title: 'Cambiar un documento',
        description: `Propone cambiar el título, el resumen, las etiquetas, el tipo, el estado o el texto de un documento (lo que no se envía no cambia); al aceptarse se guarda como una versión nueva. No lo cambia: devuelve un enlace para que el usuario lo acepte o lo rechace. Lee antes el documento con ver_documento para no perder nada del texto. ${WRITING_RULES}`,
        input: z.object({
            id: ID.describe('El id del documento'),
            documento: nameOf('del documento'),
            titulo: line(MAX_DOCUMENT_TITLE).min(1).optional().describe('El título nuevo'),
            estado: z.enum(DOCUMENT_STATES).optional().describe('testing: en pruebas; verified: verificado (solo si el usuario lo ha comprobado y lo pide)'),
            ...FIELDS_INPUT,
        }),
        kind: 'proposal',
        check: async (user, args) => {
            await namedDocument(user, args)
        },
        run: async (user, args) => {
            let document = await findDocument(user, args.id)
            return call(DocumentsController, user, 'PATCH', { body: { ...changedFields(document, args), id: document.id, version: document.version } })
        },
        describe: async (user, args) => {
            let document = await namedDocument(user, args)
            let fields = changedFields(document, args)
            let current = { ...document, tags: document.tags.join('\n') }
            return {
                title: `Cambiar el documento «${document.title}»`,
                changes: changes(current, { ...fields, tags: fields.tags.join('\n') }, LABELS, (field, value) => show(field, field === 'tags' ? String(value).split('\n').filter(Boolean) : value)),
                note: `Se guarda como la versión ${document.version + 1}; las anteriores no cambian.`,
                danger: false,
                ...lostText({ ...document }, { ...fields }, { summary: 'Resumen', body: 'Texto' }),
            }
        },
    },
    {
        name: 'quitar_adjunto_documento',
        title: 'Quitar un adjunto de un documento',
        description: 'Propone quitar un adjunto de un documento: el archivo sigue en la biblioteca, y donde el texto lo usa se ve «Adjunto no disponible» (quita también su enlace del texto con editar_documento). No lo quita: devuelve un enlace para que el usuario lo acepte o lo rechace.',
        input: z.object({
            id: ID.describe('El id del documento'),
            documento: nameOf('del documento'),
            adjunto: z.string().trim().max(36).describe('El UUID del adjunto (en ver_documento)'),
        }),
        kind: 'proposal',
        check: async (user, args) => {
            let document = await namedDocument(user, args)
            if (!document.files.some(file => file.uuid === args.adjunto)) {
                throw new ToolError('Ese adjunto no está en el documento')
            }
        },
        run: (user, args) => call(DocumentFilesController, user, 'DELETE', { body: { documentId: args.id, uuid: args.adjunto } }),
        describe: async (user, args) => {
            let document = await namedDocument(user, args)
            let file = document.files.find(other => other.uuid === args.adjunto)
            if (file === undefined) {
                throw new ToolError('Ese adjunto no está en el documento')
            }
            let used = document.body.includes(`${ATTACHMENT_SCHEME}${file.uuid}`)
            return {
                title: `Quitar «${file.name}» del documento «${document.title}»`,
                changes: [],
                note: `El archivo sigue en la biblioteca.${used ? ' El texto lo usa: donde aparece se verá «Adjunto no disponible».' : ''}`,
                danger: true,
            }
        },
    },
    {
        name: 'quitar_enlace_documento',
        title: 'Quitar un enlace de un documento',
        description: 'Propone quitar un enlace de un documento a otro: el documento enlazado no cambia, y donde el texto lo cita se ve «Documento no disponible» (quita también sus citas del texto con editar_documento). No lo quita: devuelve un enlace para que el usuario lo acepte o lo rechace.',
        input: z.object({
            id: ID.describe('El id del documento que enlaza'),
            documento: nameOf('del documento que enlaza'),
            enlace: z.string().trim().max(36).describe('El UUID del enlace (en ver_documento)'),
        }),
        kind: 'proposal',
        check: async (user, args) => {
            let document = await namedDocument(user, args)
            if (!document.links.some(link => link.uuid === args.enlace)) {
                throw new ToolError('Ese enlace no está en el documento')
            }
        },
        run: (user, args) => call(DocumentLinksController, user, 'DELETE', { body: { documentId: args.id, uuid: args.enlace } }),
        describe: async (user, args) => {
            let document = await namedDocument(user, args)
            let link = document.links.find(other => other.uuid === args.enlace)
            if (link === undefined) {
                throw new ToolError('Ese enlace no está en el documento')
            }
            let used = document.body.includes(`${LINK_SCHEME}${link.uuid}`)
            return {
                title: `Quitar el enlace a «${link.title}» del documento «${document.title}»`,
                changes: [],
                note: `El documento enlazado no cambia.${used ? ' El texto lo cita: donde aparece se verá «Documento no disponible».' : ''}`,
                danger: true,
            }
        },
    },
    {
        name: 'borrar_documento',
        title: 'Borrar un documento',
        description: 'Propone borrar un documento con todas sus versiones y sus enlaces; sus adjuntos siguen en la biblioteca. Solo con el rol de administración. No lo borra: devuelve un enlace para que el usuario lo acepte o lo rechace.',
        input: z.object({
            id: ID.describe('El id del documento'),
            documento: nameOf('del documento'),
        }),
        kind: 'proposal',
        check: async (user, args) => {
            if (!canDelete(user.role)) {
                throw new ToolError('Solo la administración puede borrar documentos')
            }
            await namedDocument(user, args)
        },
        run: (user, args) => call(DocumentsController, user, 'DELETE', { body: { id: args.id } }),
        describe: async (user, args) => {
            let document = await namedDocument(user, args)
            let versions = await DocumentVersion.count({ where: { documentId: document.id } })
            return {
                title: `Borrar el documento «${document.title}»`,
                changes: [],
                note: `Se borra con ${versions === 1 ? 'su única versión' : `sus ${versions} versiones`} y sus enlaces; donde otros documentos lo citan se verá «Documento no disponible». Sus adjuntos (${document.files.length}) siguen en la biblioteca.`,
                danger: true,
            }
        },
    },
]
