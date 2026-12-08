/**
 * Las rutas y los tipos de los documentos: sus datos, sus estados, sus versiones, sus adjuntos (los archivos de la
 * biblioteca enlazados, que se señalan en el texto con su UUID), sus enlaces a otros documentos (que también se señalan
 * en el texto con su UUID) y la validación de sus datos, la misma en la web y en el servidor (@see
 * /src/web/routes/api/documents/, /src/web/routes/document/ y /src/web/components/Document*.svelte).
 */
import { integer, isObject, text } from '@lib/Fields.mjs'
import type { Role } from '@lib/api/AccountApi.mjs'

/** La página de un documento (?id=…). */
export const DOCUMENT_URL = '/document'

/** La página que crea un documento o cambia uno (?id=…). */
export const DOCUMENT_EDIT_URL = '/document/edit'

/** La API de los documentos: la lista (con la búsqueda), uno, crearlo, cambiarlo y borrarlo. */
export const DOCUMENTS_API_URL = '/api/documents'

/** La API de los adjuntos de un documento: enlazar y desenlazar un archivo. */
export const DOCUMENT_FILES_API_URL = '/api/documents/files'

/** La API que envía un adjunto por su UUID (GET ?id=…). */
export const DOCUMENT_FILE_API_URL = '/api/documents/file'

/** La API de las versiones de un documento: la lista y recuperar una. */
export const DOCUMENT_VERSIONS_API_URL = '/api/documents/versions'

/** La API de los enlaces de un documento a otros: enlazar uno y quitar un enlace. */
export const DOCUMENT_LINKS_API_URL = '/api/documents/links'

/** El esquema de los enlaces del texto a un adjunto: le sigue su UUID (p. ej. «adjunto:…»). */
export const ATTACHMENT_SCHEME = 'adjunto:'

/** El esquema de los enlaces del texto a un documento enlazado: le sigue el UUID del enlace (p. ej. «documento:…»). */
export const LINK_SCHEME = 'documento:'

/** El largo máximo del título. */
export const MAX_DOCUMENT_TITLE = 200

/** El largo máximo del resumen. */
export const MAX_DOCUMENT_SUMMARY = 1000

/** El largo máximo del tipo. */
export const MAX_DOCUMENT_TYPE = 60

/** El largo máximo de una etiqueta. */
export const MAX_DOCUMENT_TAG = 40

/** Las etiquetas que puede llevar un documento como mucho. */
export const MAX_DOCUMENT_TAGS = 20

/** El largo máximo del texto en Markdown. */
export const MAX_DOCUMENT_BODY = 200_000

/** Los estados de un documento: en pruebas o verificado. */
export const DOCUMENT_STATES = ['testing', 'verified'] as const
export type DocumentState = typeof DOCUMENT_STATES[number]

/** El nombre de cada estado en la web. */
export const DOCUMENT_STATE_NAMES: Record<DocumentState, string> = {
    testing: 'En pruebas',
    verified: 'Verificado',
}

/** Los campos de un documento que se escriben y que guarda cada versión. */
export interface DocumentFields {
    title: string
    summary: string
    tags: string[]
    type: string
    state: DocumentState
    // el texto, en Markdown
    body: string
}

/** Un documento de la lista, sin su texto. */
export interface DocumentItem {
    id: number
    title: string
    summary: string
    tags: string[]
    type: string
    state: DocumentState
    // si está escondido: solo lo ven los roles que pueden cambiar (@see canEdit); no se guarda en las versiones
    hidden: boolean
    // la última versión
    version: number
    // cuándo se cambió por última vez, en ISO
    updatedAt: string
    // quien lo cambió por última vez (null: un usuario borrado)
    updatedBy: string | null
}

/** Un adjunto de un documento: un archivo de la biblioteca que el usuario puede ver, señalado por su UUID. */
export interface DocumentFile {
    uuid: string
    name: string
    // su Content-Type
    type: string
    bytes: number
}

/** Un enlace de un documento a otro que el usuario puede ver, señalado por su UUID. */
export interface DocumentLink {
    uuid: string
    // el documento enlazado
    id: number
    title: string
}

/** Un documento que enlaza a otro y que el usuario puede ver. */
export interface LinkingDocument {
    id: number
    title: string
}

/**
 * Un documento entero, con su texto, los adjuntos y los enlaces que el usuario puede ver y los documentos que lo
 * enlazan.
 */
export interface FullDocument extends DocumentItem {
    body: string
    files: DocumentFile[]
    // los documentos a los que enlaza, en el orden en que se enlazaron
    links: DocumentLink[]
    // los documentos que lo enlazan, por su título
    linkedFrom: LinkingDocument[]
    createdAt: string
    createdBy: string | null
}

/** Una versión de un documento, tal como lo guardó quien la hizo. */
export interface DocumentVersion extends DocumentFields {
    number: number
    // cuándo se hizo, en ISO
    createdAt: string
    // quien la hizo (null: un usuario borrado)
    author: string | null
    // la versión que recupera, si es una recuperada (null: no lo es)
    restoredFrom: number | null
}

/**
 * GET DOCUMENTS_API_URL: los documentos que puede ver el usuario de la sesión, del último cambiado al primero (con
 * ?q=…, solo los que llevan todas las palabras buscadas en sus campos o en su texto), los tipos y las etiquetas que ya
 * se usan en ellos y su rol.
 */
export namespace GETDocumentsType {
    export interface server {
        documents: DocumentItem[]
        types: string[]
        tags: string[]
        role: Role
    }
}

/** GET DOCUMENTS_API_URL?id=…: un documento entero, los tipos y las etiquetas que ya se usan y el rol del usuario. */
export namespace GETDocumentType {
    export interface server {
        document: FullDocument
        types: string[]
        tags: string[]
        role: Role
    }
}

/** POST DOCUMENTS_API_URL: crea un documento (su versión 1) y lo devuelve; sin hidden, visible. */
export namespace POSTDocumentsType {
    export interface client extends DocumentFields {
        hidden?: boolean
    }
    export type server = FullDocument
}

/**
 * PATCH DOCUMENTS_API_URL: cambia un documento (una versión nueva si cambian sus campos) y lo devuelve. version es la
 * versión que se ha editado: si ya no es la última, no se cambia. hidden lo esconde o lo muestra sin crear una versión
 * (sin hidden, se queda como está).
 */
export namespace PATCHDocumentsType {
    export interface client extends DocumentFields {
        id: number
        version: number
        hidden?: boolean
    }
    export type server = FullDocument
}

/** DELETE DOCUMENTS_API_URL: borra un documento con sus versiones, sus adjuntos y sus enlaces (no los archivos). */
export namespace DELETEDocumentsType {
    export interface client {
        id: number
    }
    export interface server {
        message: string
    }
}

/** POST DOCUMENT_FILES_API_URL: enlaza un archivo de la biblioteca a un documento y devuelve el adjunto. */
export namespace POSTDocumentFilesType {
    export interface client {
        documentId: number
        fileId: number
    }
    export type server = DocumentFile
}

/** DELETE DOCUMENT_FILES_API_URL: desenlaza un adjunto de su documento (el archivo sigue en la biblioteca). */
export namespace DELETEDocumentFilesType {
    export interface client {
        documentId: number
        uuid: string
    }
    export interface server {
        message: string
    }
}

/** POST DOCUMENT_LINKS_API_URL: enlaza un documento a otro y devuelve el enlace. */
export namespace POSTDocumentLinksType {
    export interface client {
        documentId: number
        targetId: number
    }
    export type server = DocumentLink
}

/** DELETE DOCUMENT_LINKS_API_URL: quita un enlace de su documento (el documento enlazado no cambia). */
export namespace DELETEDocumentLinksType {
    export interface client {
        documentId: number
        uuid: string
    }
    export interface server {
        message: string
    }
}

/** GET DOCUMENT_VERSIONS_API_URL?documentId=…: las versiones de un documento, de la última a la primera. */
export namespace GETDocumentVersionsType {
    export interface server {
        versions: DocumentVersion[]
    }
}

/**
 * POST DOCUMENT_VERSIONS_API_URL: recupera una versión de un documento como una versión nueva, con sus campos (no sus
 * adjuntos ni sus enlaces), y devuelve el documento.
 */
export namespace POSTDocumentVersionsType {
    export interface client {
        documentId: number
        number: number
    }
    export type server = FullDocument
}

/**
 * Si un texto es un UUID (en minúsculas)
 */
export function isUuid(value: unknown): value is string {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
}

/**
 * Las etiquetas de un texto separado por comas: limpias, sin vacías y sin repetir (sin distinguir mayúsculas)
 *
 * @param value - El texto
 */
export function splitTags(value: string): string[] {
    let tags: string[] = []
    for (const part of value.split(',')) {
        let tag = part.trim().replace(/\s+/g, ' ')
        if (tag !== '' && !tags.some(other => other.toLowerCase() === tag.toLowerCase())) {
            tags.push(tag)
        }
    }
    return tags
}

/**
 * Comprueba los campos de un documento que llegan en un POST o un PATCH
 *
 * @returns Los campos, limpios, o el mensaje de error
 */
export function validateDocument(data: unknown): { fields: DocumentFields } | { error: string } {
    if (!isObject(data)) {
        return { error: 'Faltan los datos del documento' }
    }
    let title = text(data.title, MAX_DOCUMENT_TITLE, 1)
    if (title === null) {
        return { error: `El título es obligatorio y tiene como mucho ${MAX_DOCUMENT_TITLE} caracteres` }
    }
    let summary = text(data.summary, MAX_DOCUMENT_SUMMARY, 0, true)
    if (summary === null) {
        return { error: `El resumen tiene como mucho ${MAX_DOCUMENT_SUMMARY} caracteres` }
    }
    let type = text(data.type, MAX_DOCUMENT_TYPE)
    if (type === null) {
        return { error: `El tipo tiene como mucho ${MAX_DOCUMENT_TYPE} caracteres` }
    }
    if (!DOCUMENT_STATES.includes(data.state as DocumentState)) {
        return { error: 'El estado no es válido' }
    }
    if (!Array.isArray(data.tags) || data.tags.length > MAX_DOCUMENT_TAGS) {
        return { error: `Las etiquetas son una lista de como mucho ${MAX_DOCUMENT_TAGS}` }
    }
    let tags: string[] = []
    for (const value of data.tags) {
        let tag = text(value, MAX_DOCUMENT_TAG, 1)
        if (tag === null) {
            let shown = typeof value === 'string' && value.trim() !== '' ? `La etiqueta «${value.trim().slice(0, 60)}»` : 'Cada etiqueta'
            return { error: `${shown} tiene que tener entre 1 y ${MAX_DOCUMENT_TAG} caracteres` }
        }
        if (!tags.some(other => other.toLowerCase() === tag.toLowerCase())) {
            tags.push(tag)
        }
    }
    let body = text(data.body, MAX_DOCUMENT_BODY, 0, true)
    if (body === null) {
        return { error: `El texto tiene como mucho ${MAX_DOCUMENT_BODY} caracteres` }
    }
    return { fields: { title, summary, tags, type, state: data.state as DocumentState, body } }
}

/**
 * Si un valor es un número de versión: un entero positivo
 */
export function isVersionNumber(value: unknown): value is number {
    return integer(value, 1, Number.MAX_SAFE_INTEGER)
}

/**
 * Si un documento queda escondido con el hidden que llega en un POST o un PATCH
 *
 * @param value - El hidden que llega
 * @param current - Si lo está ahora (sin hidden, se queda así)
 * @returns Si queda escondido, o null si el valor no es válido
 */
export function hiddenOf(value: unknown, current: boolean): boolean | null {
    if (value === undefined) {
        return current
    }
    return typeof value === 'boolean' ? value : null
}
