/**
 * Modelo adjunto de un documento: un archivo de la biblioteca enlazado a un documento (@see Document y StoredFile), con
 * un UUID aleatorio que lo señala en el texto y en su url en lugar del id y el nombre del archivo. Un archivo se enlaza
 * una sola vez a cada documento.
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"

export class DocumentFile extends BaseModel {
    declare documentId: number
    declare fileId: number
    declare uuid: string

    static override table = 'document_files'
    static override label = 'El adjunto'
    static override relations = [
        { field: 'documentId', model: () => Document, as: 'document', inverse: 'attachments', onDelete: 'CASCADE' as const },
        { field: 'fileId', model: () => StoredFile, as: 'file', inverse: 'attachments', onDelete: 'CASCADE' as const },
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
            fileId: {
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
        return { indexes: [{ unique: true, fields: ['documentId', 'fileId'] }] }
    }
}
