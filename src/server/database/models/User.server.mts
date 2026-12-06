/**
 * Modelo usuario: quien entra en el portal, con su nombre, su contraseña (hash de bcrypt) y su rol (@see ROLES).
 */
import { col, DataTypes, fn, where } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { ROLES, type Role } from "@lib/api/AccountApi.mjs"
import type { User as UserJson } from "@lib/api/UsersApi.mjs"

export class User extends BaseModel {
    declare username: string
    declare password: string
    declare role: Role
    declare createdAt: Date

    static override table = 'users'
    static override label = 'El usuario'

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            username: {
                type: DataTypes.STRING(50)
            },
            password: {
                type: DataTypes.STRING(255)
            },
            role: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: 'visitor',
                validate: { isIn: [ROLES] }
            }
        }
    }

    /**
     * Si un nombre de usuario ya lo tiene otro usuario
     *
     * @param username - El nombre
     * @param exceptId - El id del usuario que se cambia (no cuenta)
     */
    static async usernameTaken(username: string, exceptId: number | null = null): Promise<boolean> {
        let others = await User.withUsername(username)
        return others.some(other => other.id !== exceptId)
    }

    /**
     * Los usuarios con un nombre, sin distinguir mayúsculas de minúsculas
     *
     * @param username - El nombre
     */
    static withUsername(username: string): Promise<User[]> {
        return User.findAll({ where: where(fn('lower', col('username')), username.toLowerCase()) })
    }

    /**
     * El usuario de un nombre: el que lo tiene tal cual o, si no, el único que lo tiene sin distinguir mayúsculas de
     * minúsculas
     *
     * @param username - El nombre
     * @returns El usuario, o null si no hay ninguno o hay varios
     */
    static async findByUsername(username: string): Promise<User | null> {
        let users = await User.withUsername(username)
        return users.find(user => user.username === username) ?? (users.length === 1 ? users[0]! : null)
    }

    /**
     * El usuario tal como lo envía la API
     */
    toJson(): UserJson {
        return {
            id: this.id,
            username: this.username,
            role: this.role,
            createdAt: this.createdAt.toISOString(),
        }
    }
}
