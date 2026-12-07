/**
 * Modelo versión de un documento: los campos de un documento tal como quedaron al guardarlo (@see Document), con su
 * número, quién la hizo y, si recupera una anterior, cuál. Las versiones no se cambian ni se borran; se borran solo con
 * su documento.
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { DOCUMENT_STATES, MAX_DOCUMENT_SUMMARY, MAX_DOCUMENT_TITLE, MAX_DOCUMENT_TYPE, type DocumentState } from "@lib/api/DocumentsApi.mjs"

export class DocumentVersion extends BaseModel {
    declare documentId: number
    declare number: number
    declare title: string
    declare summary: string
    declare tags: string[]
    declare type: string
    declare state: DocumentState
    declare body: string
    declare authorId: number | null
    declare restoredFrom: number | null
    declare createdAt: Date

    static override table = 'document_versions'
    static override label = 'La versión'
    static override relations = [
        { field: 'documentId', model: () => Document, as: 'document', inverse: 'versions', onDelete: 'CASCADE' as const },
        { field: 'authorId', model: () => User, as: 'author', inverse: 'documentVersions', onDelete: 'SET NULL' as const },
    ]

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            documentId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            number: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            title: {
                type: DataTypes.STRING(MAX_DOCUMENT_TITLE),
                allowNull: false
            },
            summary: {
                type: DataTypes.STRING(MAX_DOCUMENT_SUMMARY),
                allowNull: false
            },
            tags: {
                type: DataTypes.JSON,
                allowNull: false
            },
            type: {
                type: DataTypes.STRING(MAX_DOCUMENT_TYPE),
                allowNull: false
            },
            state: {
                type: DataTypes.STRING(20),
                allowNull: false,
                validate: { isIn: [DOCUMENT_STATES] }
            },
            body: {
                type: DataTypes.TEXT,
                allowNull: false
            },
            authorId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            },
            restoredFrom: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            }
        }
    }

    static override tableOptions() {
        return { indexes: [{ unique: true, fields: ['documentId', 'number'] }] }
    }
}
