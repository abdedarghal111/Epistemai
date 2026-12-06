/**
 * Modelo autorización del conector de la IA: el acceso que un usuario aprobó para Claude (@see AiAuth), con su
 * caducidad y sus tokens vigentes. Guarda solo el hash SHA-256 de cada token, también el de los tokens de refresco ya
 * usados.
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { User } from "@server/database/models/User.server.mjs"

export class AiGrant extends BaseModel {
    declare id: number
    // el id de la autorización en AiAuth
    declare grantId: string
    declare userId: number
    declare resource: string
    declare expiresAt: Date
    declare accessTokenHash: string
    declare accessExpiresAt: Date
    declare refreshTokenHash: string
    // los hashes de los tokens de refresco ya usados, del más antiguo al más nuevo, en JSON
    declare usedRefreshTokenHashes: string
    declare createdAt: Date

    static override table = 'ai_grants'
    static override label = 'La autorización de la IA'
    static override relations = [
        { field: 'userId', model: () => User, as: 'user', inverse: 'aiGrants', onDelete: 'CASCADE' as const },
    ]

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            grantId: {
                type: DataTypes.STRING(64),
                allowNull: false,
                unique: true
            },
            userId: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            resource: {
                type: DataTypes.STRING(500),
                allowNull: false
            },
            expiresAt: {
                type: DataTypes.DATE,
                allowNull: false
            },
            accessTokenHash: {
                type: DataTypes.STRING(64),
                allowNull: false
            },
            accessExpiresAt: {
                type: DataTypes.DATE,
                allowNull: false
            },
            refreshTokenHash: {
                type: DataTypes.STRING(64),
                allowNull: false
            },
            usedRefreshTokenHashes: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: '[]'
            }
        }
    }
}
