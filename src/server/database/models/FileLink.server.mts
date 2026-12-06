/**
 * Modelo enlace permanente: un enlace que abre un archivo sin sesión (@see StoredFile y FileLinks). Guarda solo el
 * hash SHA-256 de su token.
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { User } from "@server/database/models/User.server.mjs"

export class FileLink extends BaseModel {
    declare fileId: number
    declare tokenHash: string
    declare createdById: number | null
    declare createdAt: Date

    static override table = 'file_links'
    static override label = 'El enlace'
    static override relations = [
        { field: 'fileId', model: () => StoredFile, as: 'file', inverse: 'links', onDelete: 'CASCADE' as const },
        { field: 'createdById', model: () => User, as: 'createdBy', inverse: 'fileLinks', onDelete: 'SET NULL' as const },
    ]

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            fileId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            tokenHash: {
                type: DataTypes.STRING(64),
                allowNull: false,
                unique: true
            },
            createdById: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            }
        }
    }
}
