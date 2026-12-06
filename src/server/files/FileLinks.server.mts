/**
 * Los enlaces que abren un archivo sin sesión (PUBLIC_FILE_URL/<token>): los permanentes se guardan en la base de
 * datos (@see FileLink) y los temporales, solo en memoria hasta que caducan. De cada token solo se guarda su hash
 * SHA-256; el token se da una sola vez, al crear el enlace.
 */
import { createHash, randomBytes } from 'crypto'
import { StoredFile } from '@server/database/models/StoredFile.server.mjs'
import { FileLink } from '@server/database/models/FileLink.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { PUBLIC_FILE_URL, type FileLink as FileLinkJson } from '@lib/api/FilesApi.mjs'

/** Un enlace temporal. */
interface TemporaryLink {
    fileId: number
    tokenHash: string
    expiresAt: number
    createdAt: number
    createdBy: string | null
}

/** Un token: 32 bytes aleatorios en base64url. */
const TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/

export class FileLinks {
    /** Los enlaces temporales que puede haber a la vez como máximo. */
    static readonly MAX_TEMPORARY = 10000

    /** Los enlaces temporales: su id («t…») con su enlace. */
    static readonly temporary = new Map<string, TemporaryLink>()

    /**
     * El hash de un token
     *
     * @param token - El token
     */
    static hash(token: string): string {
        return createHash('sha256').update(token).digest('hex')
    }

    /**
     * Quita los enlaces temporales caducados
     */
    static cleanExpired() {
        let now = Date.now()
        for (const [id, link] of FileLinks.temporary) {
            if (link.expiresAt <= now) {
                FileLinks.temporary.delete(id)
            }
        }
    }

    /**
     * Crea un enlace de un archivo
     *
     * @param file - El archivo
     * @param minutes - Lo que dura (null: permanente)
     * @param user - Quien lo crea
     * @returns El enlace y su url (la única vez que se da el token), o null si ya hay MAX_TEMPORARY temporales
     */
    static async create(file: StoredFile, minutes: number | null, user: User): Promise<{ link: FileLinkJson, url: string } | null> {
        let token = randomBytes(32).toString('base64url')
        let tokenHash = FileLinks.hash(token)
        let url = `${PUBLIC_FILE_URL}/${token}`

        if (minutes === null) {
            let row = await FileLink.create({ fileId: file.id, tokenHash, createdById: user.id })
            return { link: FileLinks.permanentJson(row, user.username), url }
        }

        FileLinks.cleanExpired()
        if (FileLinks.temporary.size >= FileLinks.MAX_TEMPORARY) {
            return null
        }
        let id = `t${randomBytes(12).toString('hex')}`
        let now = Date.now()
        let link = { fileId: file.id, tokenHash, expiresAt: now + minutes * 60 * 1000, createdAt: now, createdBy: user.username }
        FileLinks.temporary.set(id, link)
        return { link: FileLinks.temporaryJson(id, link), url }
    }

    /**
     * El archivo que abre un token
     *
     * @param token - El token de la url
     * @returns El archivo, o null si el token no es válido, no existe, ha caducado o el archivo se ha borrado
     */
    static async find(token: unknown): Promise<StoredFile | null> {
        if (typeof token !== 'string' || !TOKEN_REGEX.test(token)) {
            return null
        }
        let tokenHash = FileLinks.hash(token)
        FileLinks.cleanExpired()

        let fileId = [...FileLinks.temporary.values()].find(link => link.tokenHash === tokenHash)?.fileId
        if (fileId === undefined) {
            fileId = (await FileLink.findOne({ where: { tokenHash } }))?.fileId
        }
        return fileId === undefined ? null : StoredFile.findByPk(fileId)
    }

    /**
     * Los enlaces de un archivo: primero los permanentes y después los temporales
     *
     * @param fileId - El id del archivo
     */
    static async list(fileId: number): Promise<FileLinkJson[]> {
        FileLinks.cleanExpired()
        let rows = await FileLink.findAll({ where: { fileId }, order: [['id', 'ASC']], include: [{ model: User, as: 'createdBy' }] })
        let permanent = rows.map(row => FileLinks.permanentJson(row, (row as FileLink & { createdBy: User | null }).createdBy?.username ?? null))
        let temporary = [...FileLinks.temporary].filter(([, link]) => link.fileId === fileId).map(([id, link]) => FileLinks.temporaryJson(id, link))
        return [...permanent, ...temporary]
    }

    /**
     * El id del archivo de un enlace
     *
     * @param id - El id del enlace («p…» o «t…»)
     * @returns El id del archivo, o null si el enlace no existe
     */
    static async fileIdOf(id: unknown): Promise<number | null> {
        if (typeof id !== 'string') {
            return null
        }
        if (id.startsWith('t')) {
            return FileLinks.temporary.get(id)?.fileId ?? null
        }
        let rowId = Number(id.slice(1))
        if (!id.startsWith('p') || !Number.isInteger(rowId) || rowId <= 0) {
            return null
        }
        return (await FileLink.findByPk(rowId))?.fileId ?? null
    }

    /**
     * Anula un enlace
     *
     * @param id - El id del enlace («p…» o «t…»)
     */
    static async revoke(id: string) {
        if (id.startsWith('t')) {
            FileLinks.temporary.delete(id)
        } else {
            await FileLink.destroy({ where: { id: Number(id.slice(1)) } })
        }
    }

    /**
     * Un enlace permanente tal como lo envía la API
     */
    static permanentJson(row: FileLink, createdBy: string | null): FileLinkJson {
        return { id: `p${row.id}`, permanent: true, expiresAt: null, createdAt: row.createdAt.toISOString(), createdBy }
    }

    /**
     * Un enlace temporal tal como lo envía la API
     */
    static temporaryJson(id: string, link: TemporaryLink): FileLinkJson {
        return {
            id,
            permanent: false,
            expiresAt: new Date(link.expiresAt).toISOString(),
            createdAt: new Date(link.createdAt).toISOString(),
            createdBy: link.createdBy,
        }
    }
}
