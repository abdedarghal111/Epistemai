/**
 * Registro de la IA: apunta en un fichero, una línea JSON por evento, cada aprobación o denegación del acceso de la
 * IA, cada herramienta que usa, cada archivo que sube y cada propuesta que el usuario acepta o rechaza, con el usuario
 * en cuyo nombre actúa, los datos con los que la llama (con los textos largos recortados) y si ha funcionado.
 */
import { appendFile } from 'fs/promises'
import { AI_LOG_FILE_PATH } from '@server/core/paths.server.mjs'

/** Un evento del registro, sin su fecha. */
export type AiLogEvent =
    | { event: 'authorized' | 'denied', userId: number, username: string }
    | { event: 'tool' | 'accepted' | 'uploaded', userId: number, username: string, tool: string, args: unknown, ok: boolean }
    | { event: 'rejected', userId: number, username: string, tool: string, args: unknown }

export class AiLog {
    /** El fichero del registro. */
    static filePath = AI_LOG_FILE_PATH

    /** Los caracteres que se apuntan de cada texto de los datos; del resto, solo cuántos son. */
    static readonly MAX_TEXT = 1000

    /**
     * Unos datos con sus textos recortados a MAX_TEXT caracteres enteros, sin partir un emoji (p. ej. «abc… (+1500)»)
     *
     * @param value - Los datos
     */
    static shorten(value: unknown): unknown {
        if (typeof value === 'string') {
            let chars = Array.from(value)
            return chars.length > AiLog.MAX_TEXT ? `${chars.slice(0, AiLog.MAX_TEXT).join('')}… (+${chars.length - AiLog.MAX_TEXT})` : value
        }
        if (Array.isArray(value)) {
            return value.map(item => AiLog.shorten(item))
        }
        if (typeof value === 'object' && value !== null) {
            return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, AiLog.shorten(item)]))
        }
        return value
    }

    /**
     * Apunta un evento al final del registro, con la fecha y la hora, y los textos de sus datos recortados
     *
     * @param entry - El evento
     */
    static async add(entry: AiLogEvent) {
        let line = JSON.stringify({ at: new Date().toISOString(), ...entry, ...('args' in entry ? { args: AiLog.shorten(entry.args) } : {}) })
        await appendFile(AiLog.filePath, `${line}\n`, { encoding: 'utf-8', mode: 0o600 })
    }
}
