/**
 * Modelo bloqueo de entrada: una IP que ha fallado demasiadas veces al entrar (@see LoginController), con cuántos
 * intentos fallidos llevaba, los nombres que probó (y si existen) y cuándo lo marcó como visto un admin.
 */
import { DataTypes, literal } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import type { LoginBlockEntry, TriedUsername } from "@lib/api/LoginAttemptsApi.mjs"

export class LoginBlock extends BaseModel {
    declare ip: string
    declare fails: number
    // los nombres probados, en JSON (@see TriedUsername)
    declare usernames: string
    declare seenAt: Date | null
    declare createdAt: Date

    static override table = 'login_blocks'
    static override label = 'El bloqueo de entrada'

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            ip: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            fails: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            usernames: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: '[]'
            },
            // cuándo lo marcó como visto un admin (null: sin ver)
            seenAt: {
                type: DataTypes.DATE,
                allowNull: true
            }
        }
    }

    static override tableOptions() {
        return {
            updatedAt: false,
            indexes: [
                { fields: ['seenAt'] }
            ]
        }
    }

    /**
     * Cuántos bloqueos hay sin ver
     */
    static async unseenCount(): Promise<number> {
        return LoginBlock.count({ where: { seenAt: null } })
    }

    /**
     * Los bloqueos para la página: primero los que no están vistos y después los más nuevos
     *
     * @param limit - Cuántos como mucho
     */
    static async latest(limit: number): Promise<LoginBlock[]> {
        return LoginBlock.findAll({ order: [[literal('seenAt IS NULL'), 'DESC'], ['createdAt', 'DESC'], ['id', 'DESC']], limit })
    }

    /**
     * Los nombres probados (vacío si no se pueden leer)
     */
    triedUsernames(): TriedUsername[] {
        try {
            let usernames: unknown = JSON.parse(this.usernames)
            return Array.isArray(usernames) ? usernames : []
        } catch {
            return []
        }
    }

    /**
     * El bloqueo tal como lo envía la API
     */
    toJson(): LoginBlockEntry {
        return {
            id: this.id,
            createdAt: this.createdAt.toISOString(),
            ip: this.ip,
            fails: this.fails,
            usernames: this.triedUsernames(),
            seenAt: this.seenAt === null ? null : this.seenAt.toISOString(),
        }
    }
}
