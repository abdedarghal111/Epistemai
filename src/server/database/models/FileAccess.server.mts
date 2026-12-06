/**
 * Modelo acceso a un archivo: un usuario que puede ver un archivo de visibilidad restricted (@see StoredFile).
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { User } from "@server/database/models/User.server.mjs"

export class FileAccess extends BaseModel {
    declare fileId: number
    declare userId: number

    static override table = 'file_accesses'
    static override label = 'El acceso'
    static override relations = [
        { field: 'fileId', model: () => StoredFile, as: 'file', inverse: 'accesses', onDelete: 'CASCADE' as const },
        { field: 'userId', model: () => User, as: 'user', inverse: 'fileAccesses', onDelete: 'CASCADE' as const },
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
            userId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            }
        }
    }

    static override tableOptions() {
        return { indexes: [{ unique: true, fields: ['fileId', 'userId'] }] }
    }
}
