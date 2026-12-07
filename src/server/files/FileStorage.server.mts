/**
 * Almacén de los archivos subidos: los guarda en UPLOADS_FOLDER_PATH, en una carpeta por mes (AAAA-MM) y con una clave
 * aleatoria por nombre, los registra en la base de datos (@see StoredFile) sin repetir ninguno, decide quién puede verlos
 * y gestionarlos, dice dónde se usan y los envía.
 */
import { createHash, randomBytes } from 'crypto'
import { mkdir, rename, rm, writeFile } from 'fs/promises'
import { resolve } from 'path'
import { UPLOADS_FOLDER_PATH } from '@server/core/paths.server.mjs'
import { StoredFile } from '@server/database/models/StoredFile.server.mjs'
import { FileAccess } from '@server/database/models/FileAccess.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import type { ControllerResponse } from '@server/http/Controller.server.mjs'
import { INLINE_TYPES, type StoredFile as StoredFileJson } from '@lib/api/FilesApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

export class FileStorage {
    /**
     * La carpeta del mes de una fecha
     *
     * @param date - La fecha
     * @returns "AAAA-MM"
     */
    static folderOf(date: Date): string {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    }

    /**
     * Guarda un archivo en el disco (primero como .part y después con su nombre) y lo registra en la base de datos con
     * la huella SHA-256 de su contenido; si ya hay un archivo con esa huella, no guarda nada y devuelve ese
     *
     * @param data - El contenido, ya preparado (@see Uploads)
     * @param name - El nombre con el que se subió (ya limpio)
     * @param type - Su Content-Type
     * @param uploadedById - El id de quien lo sube
     * @returns El archivo registrado, y si ya estaba en la biblioteca
     */
    static async save(data: Buffer, name: string, type: string, uploadedById: number | null): Promise<{ file: StoredFile, repeated: boolean }> {
        let sha256 = createHash('sha256').update(data).digest('hex')
        let existing = await StoredFile.findOne({ where: { sha256 }, order: [['id', 'ASC']] })
        if (existing !== null) {
            return { file: existing, repeated: true }
        }

        let folder = FileStorage.folderOf(new Date())
        let key = randomBytes(16).toString('hex')
        let dir = resolve(UPLOADS_FOLDER_PATH, folder)
        let path = resolve(dir, key)
        let partial = `${path}.part`

        await mkdir(dir, { recursive: true, mode: 0o700 })
        try {
            await writeFile(partial, data, { flag: 'wx', mode: 0o600 })
            await rename(partial, path)
            let file = await StoredFile.create({
                key,
                folder,
                name,
                type,
                bytes: data.length,
                sha256,
                uploadedById,
            })
            return { file, repeated: false }
        } catch (error) {
            await rm(partial, { force: true })
            await rm(path, { force: true })
            throw error
        }
    }

    /**
     * Si un usuario puede ver un archivo: los admin y quien lo subió siempre; el resto, si es de todo el equipo o si
     * está entre sus usuarios
     *
     * @param file - El archivo
     * @param user - El usuario con la sesión iniciada, o null
     */
    static async canRead(file: StoredFile, user: User | null): Promise<boolean> {
        if (user === null) {
            return false
        }
        if (FileStorage.canManage(file, user) || file.visibility === 'team') {
            return true
        }
        return (await FileAccess.count({ where: { fileId: file.id, userId: user.id } })) > 0
    }

    /**
     * Si un usuario puede cambiar los permisos y los enlaces de un archivo: los admin y quien lo subió, si su rol puede
     * cambiar (@see canEdit)
     *
     * @param file - El archivo
     * @param user - El usuario con la sesión iniciada, o null
     */
    static canManage(file: StoredFile, user: User | null): boolean {
        return user !== null && canEdit(user.role) && (user.role === 'admin' || file.uploadedById === user.id)
    }

    /**
     * Busca un archivo que puede ver un usuario
     *
     * @param id - El id del archivo (null: ninguno)
     * @param user - El usuario
     * @returns El archivo, o null si no existe o no lo puede ver
     */
    static async findReadable(id: number | null, user: User | null): Promise<StoredFile | null> {
        let file = id === null ? null : await StoredFile.findByPk(id)
        return file !== null && await FileStorage.canRead(file, user) ? file : null
    }

    /**
     * Los archivos que puede ver un usuario, del más nuevo al más antiguo
     *
     * @param user - El usuario
     */
    static async readableBy(user: User): Promise<StoredFile[]> {
        let files = await StoredFile.findAll({ order: [['id', 'DESC']] })
        if (user.role === 'admin') {
            return files
        }
        let allowed = new Set((await FileAccess.findAll({ where: { userId: user.id } })).map(access => access.fileId))
        return files.filter(file => file.visibility === 'team' || file.uploadedById === user.id || allowed.has(file.id))
    }

    /**
     * Cambia quién puede ver un archivo
     *
     * @param file - El archivo
     * @param visibility - Su visibilidad
     * @param userIds - Los usuarios que lo pueden ver si es restricted
     */
    static async setAccess(file: StoredFile, visibility: StoredFile['visibility'], userIds: number[]) {
        await StoredFile.sequelize!.transaction(async transaction => {
            await file.update({ visibility }, { transaction })
            await FileAccess.destroy({ where: { fileId: file.id }, transaction })
            for (const userId of userIds) {
                await FileAccess.create({ fileId: file.id, userId }, { transaction })
            }
        })
    }

    /**
     * Los archivos tal como los envía la API, con quién los subió, sus usuarios, dónde se usan y si el usuario los
     * puede gestionar
     *
     * @param files - Los archivos
     * @param user - El usuario con la sesión iniciada
     */
    static async toJson(files: StoredFile[], user: User): Promise<StoredFileJson[]> {
        let [users, accesses, usage] = await Promise.all([
            User.findAll({ where: { id: files.map(file => file.uploadedById).filter(id => id !== null) } }),
            FileAccess.findAll({ where: { fileId: files.map(file => file.id) } }),
            FileStorage.usage(files.map(file => file.id), user),
        ])

        return files.map(file => ({
            id: file.id,
            name: file.name,
            type: file.type,
            bytes: file.bytes,
            uploadedAt: file.createdAt.toISOString(),
            uploadedBy: users.find(other => other.id === file.uploadedById)?.username ?? null,
            visibility: file.visibility,
            userIds: accesses.filter(access => access.fileId === file.id).map(access => access.userId),
            usedIn: usage.get(file.id) ?? [],
            canManage: FileStorage.canManage(file, user),
        }))
    }

    /**
     * Dónde se usa cada archivo: «Documento: …» por cada documento que lo tiene adjunto (@see DocumentFile) y que puede
     * ver el usuario (los escondidos, solo los roles que pueden cambiar: @see canEdit), por el id del archivo
     *
     * @param fileIds - Los ids de los archivos
     * @param user - El usuario
     */
    static async usage(fileIds: number[], user: User): Promise<Map<number, string[]>> {
        let attachments = await DocumentFile.findAll({ where: { fileId: fileIds }, order: [['id', 'ASC']] })
        let where = { id: attachments.map(attachment => attachment.documentId), ...(canEdit(user.role) ? {} : { hidden: false }) }
        let documents = await Document.findAll({ attributes: ['id', 'title'], where })
        let usage = new Map<number, string[]>()
        for (const attachment of attachments) {
            let document = documents.find(other => other.id === attachment.documentId)
            if (document !== undefined) {
                usage.set(attachment.fileId, [...(usage.get(attachment.fileId) ?? []), `Documento: ${document.title}`])
            }
        }
        return usage
    }

    /**
     * La respuesta que envía un archivo: las imágenes de INLINE_TYPES se muestran en la página y el resto se descarga
     *
     * @param file - El archivo
     */
    static response(file: StoredFile): ControllerResponse {
        if (INLINE_TYPES.includes(file.type as typeof INLINE_TYPES[number])) {
            return { kind: 'file', path: file.path, name: file.name, type: file.type }
        }
        return { kind: 'file', path: file.path, name: file.name }
    }
}
