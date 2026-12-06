/**
 * Controlador de LOGIN_API_URL (@see /src/lib/api/LoginApi.mts): inicia la sesión de un usuario (POST), con
 * límite de intentos fallidos.
 */
import bcrypt from 'bcrypt'
import { User } from '@server/database/models/User.server.mjs'
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import { checkPassword } from '@server/auth/passwords.server.mjs'
import type { POSTLoginType } from '@lib/api/LoginApi.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'
import { MAX_USERNAME } from '@lib/api/UsersApi.mjs'
import { text } from '@lib/Fields.mjs'

export class LoginController extends ApiController {
    // intentos fallidos permitidos por IP dentro de la ventana de tiempo
    static readonly MAX_FAILS = 5
    static readonly FAIL_WINDOW_MS = 15 * 60 * 1000

    // hash para comparar cuando el usuario no existe (mismo tiempo de respuesta)
    static readonly DUMMY_HASH = bcrypt.hashSync('contraseña-que-no-es-de-nadie', 10)

    // intentos fallidos por IP, en memoria
    static readonly fails = new Map<string, { count: number, since: number }>()

    /**
     * Indica si una IP ha agotado sus intentos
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
        return entry.count >= LoginController.MAX_FAILS
    }

    /**
     * Apunta un intento fallido de una IP
     *
     * @param key - La IP
     */
    static addFail(key: string) {
        let fails = LoginController.fails
        let entry = fails.get(key)
        if (entry === undefined || Date.now() - entry.since > LoginController.FAIL_WINDOW_MS) {
            fails.set(key, { count: 1, since: Date.now() })
        } else {
            entry.count += 1
        }

        // limpiar las entradas caducadas para limitar la memoria
        if (fails.size > 10000) {
            for (const [oldKey, oldEntry] of fails) {
                if (Date.now() - oldEntry.since > LoginController.FAIL_WINDOW_MS) {
                    fails.delete(oldKey)
                }
            }
        }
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
            return this.message(429, "Demasiados intentos. Vuelve a intentarlo dentro de unos minutos.")
        }

        // buscar el usuario y comprobar la contraseña
        let user = await User.findByUsername(text(body.username, MAX_USERNAME) ?? '')
        let validPassword = await checkPassword(body.password, user?.password ?? LoginController.DUMMY_HASH)

        // el mismo mensaje si no existe el usuario o la contraseña es incorrecta, para no revelar qué usuarios existen
        if (!user || !validPassword) {
            LoginController.addFail(ip)
            return this.message(401, "Credenciales incorrectas")
        }

        await SessionController.start(request, user.id)
        return this.json(200, {
            message: "Sesión iniciada correctamente",
            url: HOME_URL
        } satisfies POSTLoginType.server)
    }
}
