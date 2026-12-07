/**
 * Los tipos de LOGIN_ATTEMPTS_API_URL: los intentos fallidos de entrar al portal, que solo ven los admins: los fallos
 * de cada día y los bloqueos de las IP que fallan demasiadas veces, con si cada bloqueo está visto (@see
 * /src/web/routes/api/errors/logins/route.server.mts y /src/web/components/LoginAttempts.svelte).
 */

/** La url de la API de los intentos de entrada. */
export const LOGIN_ATTEMPTS_API_URL = '/api/errors/logins'

/** Los días de la gráfica de los intentos fallidos, hasta hoy. */
export const CHART_DAYS = 14

/** Los bloqueos que se envían como mucho a la página: primero los que no están vistos y después los más nuevos. */
export const MAX_SHOWN_BLOCKS = 100

/** Un nombre que probó una IP, con si existe un usuario con ese nombre. */
export interface TriedUsername {
    username: string
    exists: boolean
}

/** Los intentos de entrada de un día. */
export interface LoginDayEntry {
    // el día, como «2026-12-07»
    day: string
    // los intentos fallidos
    fails: number
    // los intentos rechazados por venir de una IP bloqueada
    rejected: number
}

/** El bloqueo de una IP, tal como lo envía el servidor. */
export interface LoginBlockEntry {
    id: number
    // cuándo se bloqueó, en ISO
    createdAt: string
    ip: string
    // los intentos fallidos que llevaron al bloqueo
    fails: number
    usernames: TriedUsername[]
    // cuándo lo marcó como visto un admin, en ISO (null: sin ver)
    seenAt: string | null
}

/** GET LOGIN_ATTEMPTS_API_URL: los días de la gráfica, los bloqueos (como mucho MAX_SHOWN_BLOCKS), cuántos hay y cuántos sin ver. */
export namespace GETLoginAttemptsType {
    export interface server {
        days: LoginDayEntry[]
        blocks: LoginBlockEntry[]
        total: number
        unseen: number
    }
}

/** PATCH LOGIN_ATTEMPTS_API_URL: marca un bloqueo como visto o sin ver; lo devuelve con cuántos quedan sin ver. */
export namespace PATCHLoginAttemptsType {
    export interface client {
        id: number
        seen: boolean
    }
    export interface server {
        block: LoginBlockEntry
        unseen: number
    }
}
