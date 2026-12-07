/**
 * Controlador de LOGIN_API_URL (@see /src/lib/api/LoginApi.mts): inicia la sesión de un usuario (POST), con
 * límite de intentos fallidos. Los intentos fallidos de cada IP se guardan en memoria; los de cada día, en LoginDay; y
 * cada bloqueo de una IP, en LoginBlock con los usuarios que probó, hasta MAX_REPORTS por hora.
 */
import bcrypt from 'bcrypt'
import { User } from '@server/database/models/User.server.mjs'
import { LoginBlock } from '@server/database/models/LoginBlock.server.mjs'
import { LoginDay } from '@server/database/models/LoginDay.server.mjs'
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import { checkPassword } from '@server/auth/passwords.server.mjs'
import type { POSTLoginType } from '@lib/api/LoginApi.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'
import { MAX_USERNAME } from '@lib/api/UsersApi.mjs'
import { text } from '@lib/Fields.mjs'

/** Los intentos fallidos de una IP en su ventana de tiempo. */
export interface LoginFails {
    // los intentos fallidos
    count: number
    // cuándo empezó la ventana
    since: number
    // los intentos rechazados por estar bloqueada
    blocked: number
    // los nombres probados (hasta MAX_USERNAMES), con si existe un usuario con ese nombre
    usernames: Map<string, boolean>
}

export class LoginController extends ApiController {
    // intentos fallidos permitidos por IP dentro de la ventana de tiempo
    static readonly MAX_FAILS = 5
    static readonly FAIL_WINDOW_MS = 15 * 60 * 1000

    // hash para comparar cuando el usuario no existe (mismo tiempo de respuesta)
    static readonly DUMMY_HASH = bcrypt.hashSync('contraseña-que-no-es-de-nadie', 10)

    // nombres probados que se guardan de cada IP
    static readonly MAX_USERNAMES = 20

    // bloqueos que se guardan en la base de datos por hora
    static readonly MAX_REPORTS = 50
    static readonly REPORT_WINDOW_MS = 60 * 60 * 1000

    // intentos fallidos por IP, en memoria
    static readonly fails = new Map<string, LoginFails>()

    // los bloqueos guardados en la hora en curso
    static reports = { count: 0, since: 0 }

    /**
     * Indica si una IP ha agotado sus intentos, y si es así le cuenta el intento rechazado
     *
     * @param key - La IP
     * @returns true si no puede intentarlo más por ahora
     */
    static isBlocked(key: string): boolean {
        let entry = LoginController.fails.get(key)
        if (entry === undefined) {
            return false
        }
        if (Date.now() - entry.since > LoginController.FAIL_WINDOW_MS) {
            LoginController.fails.delete(key)
            return false
        }
        if (entry.count < LoginController.MAX_FAILS) {
            return false
        }
        entry.blocked += 1
        return true
    }

    /**
     * Apunta un intento fallido de una IP, con el nombre que probó, en su día y, al llegar a MAX_FAILS, su bloqueo
     *
     * @param key - La IP
     * @param username - El nombre que probó
     * @param exists - Si existe un usuario con ese nombre
     */
    static async addFail(key: string, username: string, exists: boolean) {
        let fails = LoginController.fails
        let entry = fails.get(key)
        if (entry === undefined || Date.now() - entry.since > LoginController.FAIL_WINDOW_MS) {
            entry = { count: 0, since: Date.now(), blocked: 0, usernames: new Map() }
            fails.set(key, entry)
        }
        entry.count += 1
        if (entry.usernames.has(username) || entry.usernames.size < LoginController.MAX_USERNAMES) {
            entry.usernames.set(username, exists)
        }
        // limpiar las entradas caducadas para limitar la memoria
        if (fails.size > 10000) {
            for (const [oldKey, oldEntry] of fails) {
                if (Date.now() - oldEntry.since > LoginController.FAIL_WINDOW_MS) {
                    fails.delete(oldKey)
                }
            }
        }

        await LoginDay.add('fails')
        if (entry.count === LoginController.MAX_FAILS) {
            await LoginController.report(key, entry)
        }
    }

    /**
     * Guarda el bloqueo de una IP, con los nombres que probó y cuáles existen, salvo si ya se han guardado
     * MAX_REPORTS en la hora en curso
     *
     * @param key - La IP
     * @param entry - Sus intentos fallidos
     */
    static async report(key: string, entry: LoginFails) {
        let reports = LoginController.reports
        if (Date.now() - reports.since > LoginController.REPORT_WINDOW_MS) {
            reports.count = 0
            reports.since = Date.now()
        }
        if (reports.count >= LoginController.MAX_REPORTS) {
            return
        }
        reports.count += 1

        let usernames = [...entry.usernames].map(([username, exists]) => ({ username, exists }))
        await LoginBlock.create({ ip: key, fails: entry.count, usernames: JSON.stringify(usernames) })
    }

    /**
     * Inicia sesión con usuario y contraseña
     */
    override async POST(): Promise<ControllerResponse> {
        let request = this.request
        let body = request.body as Partial<POSTLoginType.client> | undefined

        // parsear todos los datos
        if (typeof body?.username !== "string" || typeof body.password !== "string") {
            return this.message(400, "Los datos introducidos son incorrectos")
        }

        let ip = request.ip
        if (LoginController.isBlocked(ip)) {
            await LoginDay.add('rejected')
            return this.message(429, "Demasiados intentos. Vuelve a intentarlo dentro de unos minutos.")
        }

        // buscar el usuario y comprobar la contraseña
        let username = text(body.username, MAX_USERNAME) ?? ''
        let user = await User.findByUsername(username)
        let validPassword = await checkPassword(body.password, user?.password ?? LoginController.DUMMY_HASH)

        // el mismo mensaje si no existe el usuario o la contraseña es incorrecta, para no revelar qué usuarios existen
        if (!user || !validPassword) {
            await LoginController.addFail(ip, user?.username ?? (username || body.username.slice(0, MAX_USERNAME)), user !== null)
            return this.message(401, "Credenciales incorrectas")
        }

        await SessionController.start(request, user.id)
        return this.json(200, {
            message: "Sesión iniciada correctamente",
            url: HOME_URL
        } satisfies POSTLoginType.server)
    }
}
