/**
 * Modelo enlace de un documento: un documento enlazado desde otro (@see Document), con un UUID aleatorio que lo señala
 * en el texto del documento que enlaza. Un documento se enlaza una sola vez desde cada documento, y el texto puede
 * señalar ese enlace tantas veces como quiera.
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"

export class DocumentLink extends BaseModel {
    // el documento que enlaza
    declare documentId: number
    // el documento enlazado
    declare targetId: number
    declare uuid: string

    static override table = 'document_links'
    static override label = 'El enlace'
    static override relations = [
        { field: 'documentId', model: () => Document, as: 'document', inverse: 'links', onDelete: 'CASCADE' as const },
        { field: 'targetId', model: () => Document, as: 'target', inverse: 'linkedFrom', onDelete: 'CASCADE' as const },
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
            targetId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            uuid: {
                type: DataTypes.STRING(36),
                allowNull: false,
                unique: true,
                defaultValue: DataTypes.UUIDV4
            }
        }
    }

    static override tableOptions() {
        return { indexes: [{ unique: true, fields: ['documentId', 'targetId'] }, { fields: ['targetId'] }] }
    }
}
