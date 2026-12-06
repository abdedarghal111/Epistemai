/**
 * Modelo error: un error del servidor apuntado en el registro de errores (@see Logger.logError), con dónde y cuándo
 * pasó, su mensaje, su traza, su causa y sus datos, la petición en la que pasó y cuándo lo marcó como visto un admin.
 * Los errores se guardan siempre, sin caducar.
 */
import { DataTypes, literal } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { Logger } from "@server/core/Logger.server.mjs"
import type { ErrorEntry } from "@lib/api/ErrorsApi.mjs"

export class ErrorLog extends BaseModel {
    declare source: string
    declare name: string
    declare message: string
    declare stack: string
    declare details: string
    declare context: string
    declare seenAt: Date | null
    declare createdAt: Date

    static override table = 'error_logs'
    static override label = 'El error'

    /** Las escrituras en el registro, en orden: termina cuando se han guardado todos los errores apuntados. */
    static writing: Promise<unknown> = Promise.resolve()

    /** Lo más que se espera a las escrituras pendientes antes de cerrar el servidor. */
    static readonly FLUSH_MS = 3000

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            // dónde pasó (p. ej. «SERVER ERROR»)
            source: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            name: {
                type: DataTypes.TEXT,
                allowNull: false
            },
            message: {
                type: DataTypes.TEXT,
                allowNull: false
            },
            stack: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: ''
            },
            // la causa y los datos propios del error, en JSON (p. ej. «code» o «sql»; '' si no tiene)
            details: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: ''
            },
            // la petición en la que pasó (p. ej. «GET /files · ana»)
            context: {
                type: DataTypes.TEXT,
                allowNull: false,
                defaultValue: ''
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
     * Guarda cada error de Logger.logError en el registro, uno detrás de otro. Si no se puede guardar, lo dice por la
     * terminal.
     */
    static listen() {
        Logger.onError = (error, source, context) => {
            ErrorLog.writing = ErrorLog.writing
                .then(() => ErrorLog.record(error, source, context))
                .catch((failure: Error) => Logger.error(`No se ha podido guardar el error en el registro: ${failure?.message}`))
        }
    }

    /**
     * Espera a que se guarden los errores pendientes, como mucho FLUSH_MS
     */
    static async flush() {
        await Promise.race([ErrorLog.writing, new Promise(resolve => setTimeout(resolve, ErrorLog.FLUSH_MS))])
    }

    /**
     * Guarda un error en el registro
     *
     * @param error - El error (o lo que se lanzó)
     * @param source - Dónde pasó
     * @param context - La petición en la que pasó ('' si no pasó en una)
     */
    static async record(error: unknown, source: string, context = ''): Promise<ErrorLog> {
        let fields = error instanceof Error
            ? { name: error.name, message: error.message, stack: error.stack ?? '', details: ErrorLog.details(error) }
            : { name: 'Error', message: String(error), stack: '', details: '' }
        return ErrorLog.create({ ...fields, source, context })
    }

    /**
     * La causa y los datos propios de un error (p. ej. «code», «path» o «sql»), en JSON con sangría. Los errores que
     * lleva dentro se guardan enteros, con su nombre, su mensaje, su traza y sus datos; los objetos repetidos, como
     * «[repetido]»; y no se guardan las claves de SKIPPED_DETAILS.
     *
     * @param error - El error
     * @returns El JSON, o '' si no tiene causa ni datos propios
     */
    static details(error: Error): string {
        let extra: Record<string, unknown> = ErrorLog.ownData(error)
        delete extra.name
        delete extra.message
        if (Object.keys(extra).length === 0) {
            return ''
        }
        let seen = new WeakSet<object>([error])
        return JSON.stringify(extra, (key, value: unknown) => {
            if (ErrorLog.SKIPPED_DETAILS.includes(key)) {
                return undefined
            }
            if (typeof value === 'bigint') {
                return value.toString()
            }
            if (typeof value === 'object' && value !== null) {
                if (seen.has(value)) {
                    return '[repetido]'
                }
                seen.add(value)
                if (value instanceof Error) {
                    return { name: value.name, message: value.message, stack: value.stack, ...ErrorLog.ownData(value) }
                }
            }
            return value
        }, 2)
    }

    /** Las claves de los datos de un error que no se guardan: los valores de una consulta y el registro entero. */
    static readonly SKIPPED_DETAILS = ['parameters', 'instance']

    /**
     * Los datos propios de un error, sin su traza, y su causa
     *
     * @param error - El error
     */
    static ownData(error: Error): Record<string, unknown> {
        let data: Record<string, unknown> = { ...error }
        delete data.stack
        if (error.cause !== undefined) {
            data.cause = error.cause
        }
        return data
    }

    /**
     * Cuántos errores hay sin ver
     */
    static async unseenCount(): Promise<number> {
        return ErrorLog.count({ where: { seenAt: null } })
    }

    /**
     * Los errores para la página: primero los que no están vistos y después los más nuevos
     *
     * @param limit - Cuántos como mucho
     */
    static async latest(limit: number): Promise<ErrorLog[]> {
        return ErrorLog.findAll({ order: [[literal('seenAt IS NULL'), 'DESC'], ['createdAt', 'DESC'], ['id', 'DESC']], limit })
    }

    /**
     * El error tal como lo envía la API
     */
    toJson(): ErrorEntry {
        return {
            id: this.id,
            createdAt: this.createdAt.toISOString(),
            source: this.source,
            name: this.name,
            message: this.message,
            stack: this.stack,
            details: this.details,
            context: this.context,
            seenAt: this.seenAt === null ? null : this.seenAt.toISOString(),
        }
    }
}
