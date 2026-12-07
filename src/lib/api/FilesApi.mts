/**
 * Las rutas y los tipos de la biblioteca de archivos: quién puede verlos, dónde se usan, sus enlaces (permanentes o
 * temporales) y la validación de sus datos, la misma en la web y en el servidor (@see /src/web/routes/api/files/,
 * /src/web/routes/f/, /src/web/components/Files.svelte y /src/web/components/FileLibrary.svelte).
 */
import { id, integer, isObject, text } from '@lib/Fields.mjs'
import type { Role } from '@lib/api/AccountApi.mjs'

/** El largo máximo del nombre de un archivo. */
export const MAX_ATTACHMENT_NAME = 200

/** El tamaño máximo de un archivo, en bytes (50 MB). */
export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024

/** Las extensiones de los archivos que se pueden subir, en minúsculas. */
export const ATTACHMENT_EXTENSIONS = [
    // documentos y comprimidos
    'pdf', 'txt', 'md', 'zip',
    // imágenes
    'jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'tif', 'tiff', 'svg',
    // vídeos
    'mp4', 'mov', 'webm',
] as const

/**
 * Limpia el nombre de un archivo subido: sin carpetas, sin los caracteres que no admiten los nombres de archivo
 * (< > : " / \ | ? *) y con la limpieza de text()
 *
 * @returns El nombre, o null si queda vacío o es más largo que el máximo
 */
export function cleanAttachmentName(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null
    }
    return text(value.replace(/^.*[\\/]/, '').replace(/[<>:"|?*]/g, ''), MAX_ATTACHMENT_NAME, 1)
}

/** La página de la biblioteca de archivos. */
export const FILES_URL = '/files'

/** La API de la biblioteca: la lista, la subida, sus permisos y su borrado definitivo. */
export const FILES_API_URL = '/api/files'

/** La API que envía un archivo (GET ?id=…). */
export const FILE_DOWNLOAD_API_URL = '/api/files/download'

/** La API de los enlaces de los archivos. */
export const FILE_LINKS_API_URL = '/api/files/links'

/** El comienzo de la url de un enlace: le sigue su token. */
export const PUBLIC_FILE_URL = '/f'

/** Los tipos de imagen que se muestran en la página en vez de descargarse. */
export const INLINE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'] as const

/**
 * Quién puede ver un archivo, además de los admin y de quien lo subió: todo el equipo o solo los usuarios elegidos.
 */
export const VISIBILITIES = ['team', 'restricted'] as const
export type Visibility = typeof VISIBILITIES[number]

/** El nombre de cada visibilidad en la web. */
export const VISIBILITY_NAMES: Record<Visibility, string> = {
    team: 'Todo el equipo',
    restricted: 'Solo algunos',
}

/** Lo que duran los enlaces temporales que se pueden crear, en minutos. */
export const LINK_MINUTES = [60, 24 * 60, 7 * 24 * 60] as const

/** El nombre de cada duración en la web. */
export const LINK_MINUTES_NAMES: Record<typeof LINK_MINUTES[number], string> = {
    60: '1 hora',
    1440: '1 día',
    10080: '7 días',
}

/** Un archivo subido, tal como lo envía el servidor. */
export interface StoredFile {
    id: number
    name: string
    // su Content-Type
    type: string
    // el tamaño en bytes
    bytes: number
    // cuándo se subió, en ISO
    uploadedAt: string
    // quien lo subió (null: nadie o un usuario borrado)
    uploadedBy: string | null
    visibility: Visibility
    // los usuarios que lo pueden ver si es restricted
    userIds: number[]
    // dónde se usa (p. ej. «Proyecto: Lámpara»); vacío si no se usa en ningún sitio
    usedIn: string[]
    // si el usuario de la sesión puede cambiar sus permisos, sus enlaces y borrarlo
    canManage: boolean
}

/** Un enlace de un archivo (el token solo se envía al crearlo). */
export interface FileLink {
    // «p…» si es permanente; «t…» si es temporal
    id: string
    permanent: boolean
    // cuándo caduca, en ISO (null: nunca)
    expiresAt: string | null
    createdAt: string
    createdBy: string | null
}

/** GET FILES_API_URL: los archivos que puede ver el usuario de la sesión y los usuarios, para elegirlos. */
export namespace GETFilesType {
    export interface server {
        files: StoredFile[]
        users: { id: number, username: string }[]
        // el rol del usuario de la sesión
        role: Role
    }
}

/**
 * POST FILES_API_URL?name=…: sube un archivo (el cuerpo, como application/octet-stream) a la biblioteca y lo devuelve.
 */
export namespace POSTFilesType {
    export type server = StoredFile
}

/** PATCH FILES_API_URL: cambia quién puede ver un archivo y lo devuelve. */
export namespace PATCHFilesType {
    export interface client {
        id: number
        visibility: Visibility
        userIds: number[]
    }
    export type server = StoredFile
}

/** DELETE FILES_API_URL: borra un archivo definitivamente, del disco y de todos los sitios donde se usa. */
export namespace DELETEFilesType {
    export interface client {
        id: number
    }
    export interface server {
        message: string
    }
}

/** GET FILE_LINKS_API_URL?fileId=…: los enlaces de un archivo. */
export namespace GETFileLinksType {
    export interface server {
        links: FileLink[]
    }
}

/** POST FILE_LINKS_API_URL: crea un enlace (minutes null: permanente) y devuelve su url, que no se vuelve a enviar. */
export namespace POSTFileLinksType {
    export interface client {
        fileId: number
        minutes: typeof LINK_MINUTES[number] | null
    }
    export interface server {
        link: FileLink
        url: string
    }
}

/** DELETE FILE_LINKS_API_URL: anula un enlace. */
export namespace DELETEFileLinksType {
    export interface client {
        id: string
    }
    export interface server {
        message: string
    }
}

/** El formato de los megabytes, con un decimal. */
const DECIMAL = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })

/**
 * El tamaño de un archivo, como "12 KB" o "3,4 MB"
 *
 * @param bytes - El tamaño en bytes
 */
export function fileSize(bytes: number): string {
    let kilobytes = Math.max(1, Math.round(bytes / 1024))
    if (kilobytes < 1024) {
        return `${kilobytes} KB`
    }
    return `${DECIMAL.format(bytes / 1024 / 1024)} MB`
}

/**
 * Comprueba los permisos que llegan en un PATCH
 *
 * @returns Los permisos, o el mensaje de error
 */
export function validateAccess(data: unknown): { fields: { visibility: Visibility, userIds: number[] } } | { error: string } {
    if (!isObject(data) || !VISIBILITIES.includes(data.visibility as Visibility)) {
        return { error: 'La visibilidad no es válida' }
    }
    if (!Array.isArray(data.userIds) || data.userIds.length > 1000 || !data.userIds.every(userId => id(userId))) {
        return { error: 'Los usuarios no son válidos' }
    }
    let visibility = data.visibility as Visibility
    let userIds = visibility === 'restricted' ? [...new Set(data.userIds as number[])] : []
    return { fields: { visibility, userIds } }
}

/**
 * Comprueba la duración de un enlace nuevo
 *
 * @returns Los minutos (null: permanente), o undefined si no es válida
 */
export function linkMinutes(value: unknown): typeof LINK_MINUTES[number] | null | undefined {
    if (value === null) {
        return null
    }
    return integer(value, 1, Number.MAX_SAFE_INTEGER) && LINK_MINUTES.includes(value as typeof LINK_MINUTES[number])
        ? value as typeof LINK_MINUTES[number]
        : undefined
}
