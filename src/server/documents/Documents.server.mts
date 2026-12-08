/**
 * Los documentos: los crea y los cambia guardando cada vez una versión nueva (@see DocumentVersion), los busca entre
 * los que puede ver cada usuario (los escondidos, solo los roles que pueden cambiar: @see canEdit) y los pasa al
 * formato de la API, con los adjuntos que puede ver cada usuario (@see FileStorage.canRead), sus enlaces y los
 * documentos que lo enlazan que puede ver, y sus versiones.
 */
import { Document } from '@server/database/models/Document.server.mjs'
import { DocumentVersion } from '@server/database/models/DocumentVersion.server.mjs'
import { DocumentFile } from '@server/database/models/DocumentFile.server.mjs'
import { DocumentLink } from '@server/database/models/DocumentLink.server.mjs'
import { StoredFile } from '@server/database/models/StoredFile.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { FileStorage } from '@server/files/FileStorage.server.mjs'
import { matches } from '@lib/Search.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'
import type {
    DocumentFields,
    DocumentFile as DocumentFileJson,
    DocumentItem,
    DocumentLink as DocumentLinkJson,
    DocumentVersion as DocumentVersionJson,
    FullDocument,
    LinkingDocument,
} from '@lib/api/DocumentsApi.mjs'

/** Los campos que guarda cada versión. */
const FIELDS = ['title', 'summary', 'tags', 'type', 'state', 'body'] as const

export class Documents {
    /**
     * Los campos de un documento o de una versión
     *
     * @param record - El documento o la versión
     */
    static fieldsOf(record: Document | DocumentVersion): DocumentFields {
        return { title: record.title, summary: record.summary, tags: [...record.tags], type: record.type, state: record.state, body: record.body }
    }

    /**
     * Si unos campos son iguales que los de un documento o una versión
     *
     * @param record - El documento o la versión
     * @param fields - Los campos
     */
    static sameFields(record: Document | DocumentVersion, fields: DocumentFields): boolean {
        let current = Documents.fieldsOf(record)
        return FIELDS.every(field => JSON.stringify(current[field]) === JSON.stringify(fields[field]))
    }

    /**
     * Si un usuario puede ver un documento: los escondidos, solo los roles que pueden cambiar
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static canSee(document: Document, user: User): boolean {
        return !document.hidden || canEdit(user.role)
    }

    /**
     * La condición de los documentos que puede ver un usuario, para las consultas
     *
     * @param user - El usuario
     */
    static visibleTo(user: User): { hidden?: false } {
        return canEdit(user.role) ? {} : { hidden: false }
    }

    /**
     * Crea un documento con su versión 1
     *
     * @param fields - Sus campos, ya validados
     * @param hidden - Si está escondido
     * @param user - Quien lo crea
     */
    static async create(fields: DocumentFields, hidden: boolean, user: User): Promise<Document> {
        return Document.sequelize!.transaction(async transaction => {
            let document = await Document.create({ ...fields, hidden, version: 1, createdById: user.id, updatedById: user.id }, { transaction })
            await DocumentVersion.create({ ...fields, documentId: document.id, number: 1, authorId: user.id, restoredFrom: null }, { transaction })
            return document
        })
    }

    /**
     * Cambia un documento y guarda sus campos como una versión nueva
     *
     * @param document - El documento
     * @param fields - Sus campos nuevos, ya validados
     * @param user - Quien lo cambia
     * @param restoredFrom - La versión que recupera, si es una recuperada (null: no lo es)
     */
    static async update(document: Document, fields: DocumentFields, user: User, restoredFrom: number | null = null): Promise<Document> {
        return Document.sequelize!.transaction(async transaction => {
            let number = document.version + 1
            await document.update({ ...fields, version: number, updatedById: user.id }, { transaction })
            await DocumentVersion.create({ ...fields, documentId: document.id, number, authorId: user.id, restoredFrom }, { transaction })
            return document
        })
    }

    /**
     * Los documentos que puede ver un usuario, del último cambiado al primero; con una búsqueda, solo los que llevan
     * todas sus palabras en sus campos o en su texto (sin tildes ni mayúsculas)
     *
     * @param search - Lo que se busca ('': todos)
     * @param user - El usuario
     */
    static async search(search: string, user: User): Promise<Document[]> {
        let documents = await Document.findAll({ where: Documents.visibleTo(user), order: [['updatedAt', 'DESC'], ['id', 'DESC']] })
        if (search.trim() === '') {
            return documents
        }
        return documents.filter(document => matches(search, [document.title, document.summary, document.type, ...document.tags, document.body]))
    }

    /**
     * Los tipos y las etiquetas que usan los documentos que puede ver un usuario, ordenados
     *
     * @param user - El usuario
     */
    static async vocabulary(user: User): Promise<{ types: string[], tags: string[] }> {
        let documents = await Document.findAll({ attributes: ['type', 'tags'], where: Documents.visibleTo(user) })
        let sort = (list: string[]) => [...new Set(list)].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
        return {
            types: sort(documents.map(document => document.type).filter(type => type !== '')),
            tags: sort(documents.flatMap(document => document.tags)),
        }
    }

    /**
     * Los nombres de unos usuarios, por su id
     *
     * @param ids - Los ids (los null se ignoran)
     */
    static async usernames(ids: (number | null)[]): Promise<Map<number, string>> {
        let users = await User.findAll({ where: { id: ids.filter(id => id !== null) } })
        return new Map(users.map(user => [user.id, user.username]))
    }

    /**
     * Los documentos tal como los envía la lista de la API, sin su texto
     *
     * @param documents - Los documentos
     */
    static async toItems(documents: Document[]): Promise<DocumentItem[]> {
        let names = await Documents.usernames(documents.map(document => document.updatedById))
        return documents.map(document => ({
            id: document.id,
            title: document.title,
            summary: document.summary,
            tags: [...document.tags],
            type: document.type,
            state: document.state,
            hidden: document.hidden,
            version: document.version,
            updatedAt: document.updatedAt.toISOString(),
            updatedBy: document.updatedById === null ? null : names.get(document.updatedById) ?? null,
        }))
    }

    /**
     * Un documento entero tal como lo envía la API, con los adjuntos y los enlaces que puede ver un usuario y los
     * documentos que lo enlazan que puede ver
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static async toFull(document: Document, user: User): Promise<FullDocument> {
        let [[item], files, links, linkedFrom, names] = await Promise.all([
            Documents.toItems([document]),
            Documents.filesOf(document, user),
            Documents.linksOf(document, user),
            Documents.linkedFromOf(document, user),
            Documents.usernames([document.createdById]),
        ])
        return {
            ...item!,
            body: document.body,
            files,
            links,
            linkedFrom,
            createdAt: document.createdAt.toISOString(),
            createdBy: document.createdById === null ? null : names.get(document.createdById) ?? null,
        }
    }

    /**
     * Los adjuntos de un documento que puede ver un usuario, en el orden en que se enlazaron, con su archivo
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static async attachmentsOf(document: Document, user: User): Promise<{ attachment: DocumentFile, file: StoredFile }[]> {
        let attachments = await DocumentFile.findAll({ where: { documentId: document.id }, order: [['id', 'ASC']] })
        let files = await StoredFile.findAll({ where: { id: attachments.map(attachment => attachment.fileId) } })
        let list: { attachment: DocumentFile, file: StoredFile }[] = []
        for (const attachment of attachments) {
            let file = files.find(other => other.id === attachment.fileId)
            if (file !== undefined && await FileStorage.canRead(file, user)) {
                list.push({ attachment, file })
            }
        }
        return list
    }

    /**
     * Los adjuntos de un documento que puede ver un usuario, tal como los envía la API
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static async filesOf(document: Document, user: User): Promise<DocumentFileJson[]> {
        return (await Documents.attachmentsOf(document, user)).map(({ attachment, file }) => Documents.fileToJson(attachment, file))
    }

    /**
     * Un adjunto tal como lo envía la API
     *
     * @param attachment - El enlace
     * @param file - Su archivo
     */
    static fileToJson(attachment: DocumentFile, file: StoredFile): DocumentFileJson {
        return { uuid: attachment.uuid, name: file.name, type: file.type, bytes: file.bytes }
    }

    /**
     * Los enlaces de un documento a otros que puede ver un usuario, en el orden en que se enlazaron, tal como los
     * envía la API
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static async linksOf(document: Document, user: User): Promise<DocumentLinkJson[]> {
        let links = await DocumentLink.findAll({ where: { documentId: document.id }, order: [['id', 'ASC']] })
        let targets = await Document.findAll({ attributes: ['id', 'title'], where: { id: links.map(link => link.targetId), ...Documents.visibleTo(user) } })
        let list: DocumentLinkJson[] = []
        for (const link of links) {
            let target = targets.find(other => other.id === link.targetId)
            if (target !== undefined) {
                list.push(Documents.linkToJson(link, target))
            }
        }
        return list
    }

    /**
     * Un enlace tal como lo envía la API
     *
     * @param link - El enlace
     * @param target - El documento enlazado
     */
    static linkToJson(link: DocumentLink, target: Document): DocumentLinkJson {
        return { uuid: link.uuid, id: target.id, title: target.title }
    }

    /**
     * Los documentos que enlazan a uno y que puede ver un usuario, por su título
     *
     * @param document - El documento
     * @param user - El usuario
     */
    static async linkedFromOf(document: Document, user: User): Promise<LinkingDocument[]> {
        let links = await DocumentLink.findAll({ attributes: ['documentId'], where: { targetId: document.id } })
        let sources = await Document.findAll({ attributes: ['id', 'title'], where: { id: links.map(link => link.documentId), ...Documents.visibleTo(user) } })
        return sources
            .map(source => ({ id: source.id, title: source.title }))
            .sort((a, b) => a.title.localeCompare(b.title, 'es', { sensitivity: 'base' }))
    }

    /**
     * Las versiones de un documento tal como las envía la API, de la última a la primera
     *
     * @param document - El documento
     */
    static async versionsOf(document: Document): Promise<DocumentVersionJson[]> {
        let versions = await DocumentVersion.findAll({ where: { documentId: document.id }, order: [['number', 'DESC']] })
        let names = await Documents.usernames(versions.map(version => version.authorId))
        return versions.map(version => ({
            ...Documents.fieldsOf(version),
            number: version.number,
            createdAt: version.createdAt.toISOString(),
            author: version.authorId === null ? null : names.get(version.authorId) ?? null,
            restoredFrom: version.restoredFrom,
        }))
    }
}
