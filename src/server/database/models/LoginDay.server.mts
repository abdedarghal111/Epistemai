/**
 * Modelo día de entradas: cuántos intentos fallidos de entrar al portal hubo un día (en la hora del servidor) y cuántos
 * se rechazaron por venir de una IP bloqueada (@see LoginController).
 */
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import type { LoginDayEntry } from "@lib/api/LoginAttemptsApi.mjs"

/** Lo que se cuenta de cada día. */
export type LoginDayCount = 'fails' | 'rejected'

export class LoginDay extends BaseModel {
    // el día, como «2026-12-07»
    declare day: string
    declare fails: number
    declare rejected: number

    static override table = 'login_days'
    static override label = 'El día de entradas'

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            day: {
                type: DataTypes.STRING(10),
                allowNull: false,
                unique: true
            },
            fails: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
                defaultValue: 0
            },
            rejected: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false,
                defaultValue: 0
            }
        }
    }

    static override tableOptions() {
        return {
            timestamps: false
        }
    }

    /**
     * El día de una fecha, en la hora del servidor, como «2026-12-07»
     *
     * @param date - La fecha
     */
    static dayOf(date: Date): string {
        let pad = (value: number) => String(value).padStart(2, '0')
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    /**
     * Suma uno a lo que se cuenta del día de hoy
     *
     * @param count - Lo que se cuenta
     */
    static async add(count: LoginDayCount) {
        let [today] = await LoginDay.findOrCreate({ where: { day: LoginDay.dayOf(new Date()) } })
        await today.increment(count)
    }

    /**
     * Los últimos días hasta hoy, del más antiguo al más nuevo, con 0 los que no tienen intentos
     *
     * @param days - Cuántos días
     */
    static async lastDays(days: number): Promise<LoginDayEntry[]> {
        let wanted: string[] = []
        let date = new Date()
        for (let index = 0; index < days; index++) {
            wanted.unshift(LoginDay.dayOf(date))
            date.setDate(date.getDate() - 1)
        }
        let found = new Map((await LoginDay.findAll({ where: { day: wanted } })).map(row => [row.day, row]))
        return wanted.map(day => ({ day, fails: found.get(day)?.fails ?? 0, rejected: found.get(day)?.rejected ?? 0 }))
    }
}
