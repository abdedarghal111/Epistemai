/**
 * Modelo documento: un texto en Markdown con su título, su resumen, sus etiquetas, su tipo y su estado (@see
 * DOCUMENT_STATES), si está escondido, quién lo creó y quién lo cambió por última vez y su última versión. Cada vez que
 * se guardan sus campos queda una versión (@see DocumentVersion), y sus adjuntos son archivos de la biblioteca
 * enlazados (@see DocumentFile).
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { DOCUMENT_STATES, MAX_DOCUMENT_SUMMARY, MAX_DOCUMENT_TITLE, MAX_DOCUMENT_TYPE, type DocumentState } from "@lib/api/DocumentsApi.mjs"

export class Document extends BaseModel {
    declare title: string
    declare summary: string
    declare tags: string[]
    declare type: string
    declare state: DocumentState
    declare body: string
    declare hidden: boolean
    declare version: number
    declare createdById: number | null
    declare updatedById: number | null
    declare createdAt: Date
    declare updatedAt: Date

    static override table = 'documents'
    static override label = 'El documento'
    static override relations = [
        { field: 'createdById', model: () => User, as: 'createdBy', inverse: 'createdDocuments', onDelete: 'SET NULL' as const },
        { field: 'updatedById', model: () => User, as: 'updatedBy', inverse: 'updatedDocuments', onDelete: 'SET NULL' as const },
    ]

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            title: {
                type: DataTypes.STRING(MAX_DOCUMENT_TITLE),
                allowNull: false
            },
            summary: {
                type: DataTypes.STRING(MAX_DOCUMENT_SUMMARY),
                allowNull: false,
                defaultValue: ''
            },
            tags: {
                type: DataTypes.JSON,
                allowNull: false,
                defaultValue: []
            },
            type: {
                type: DataTypes.STRING(MAX_DOCUMENT_TYPE),
                allowNull: false,
                defaultValue: ''
            },
            state: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: 'testing',
                validate: { isIn: [DOCUMENT_STATES] }
            },
            body: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: ''
            },
            hidden: {
                type: DataTypes.BOOLEAN,
                allowNull: false,
                defaultValue: false
            },
            version: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
                defaultValue: 1
            },
            createdById: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            },
            updatedById: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            }
        }
    }
}
