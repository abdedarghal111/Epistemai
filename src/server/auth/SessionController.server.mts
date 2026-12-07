/**
 * Controlador de las sesiones: inicia, cierra y comprueba la sesión de cada petición.
 *
 * La sesión es una cookie con un JWT firmado (@see JWTController) que lleva el id de la sesión. Las sesiones válidas
 * se guardan en memoria: una sesión cerrada se quita y su JWT deja de valer aunque no haya caducado. Al reiniciar el
 * servidor la memoria empieza vacía y hay que volver a iniciar sesión.
 */
import { randomBytes } from 'crypto'
import { User } from '@server/database/models/User.server.mjs'
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import { SendCookie } from '@server/auth/CookieParser.mjs'
import { JWTController, MAX_SESSION_LIFETIME } from '@server/auth/JWTController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AiProposals } from '@server/ai/AiProposals.server.mjs'
import { AiUploads } from '@server/ai/AiUploads.server.mjs'

// la cookie de sesión y los días que dura en el navegador
// (con el prefijo __Host-: Secure, Path=/ y sin Domain)
const COOKIE_NAME = '__Host-passport'
const COOKIE_DAYS = 14

export class SessionController {
    /** El controlador de los JWT de las sesiones, con sus claves. */
    static jwt = new JWTController()

    /** Si ya se han cargado las claves (init). */
    static initialized = false

    /** Las sesiones válidas: su id, con el usuario y cuándo empezó. */
    static readonly sessions = new Map<string, { userId: number, issuedAt: number }>()

    /**
     * Carga las claves del JWT; se llama una vez al arrancar el servidor
     */
    static async init() {
        await SessionController.jwt.init()
        SessionController.initialized = true
    }

    /**
     * Inicia la sesión de un usuario: la apunta como válida y le envía la cookie de sesión
     *
     * @param request - La petición
     * @param userId - El id del usuario
     * @param issuedAt - Cuándo empezó la sesión (al renovarla se conserva la original)
     * @param sessionId - El id de la sesión (al renovarla se conserva el original)
     */
    static async start(request: HttpRequest, userId: number, issuedAt = Date.now(), sessionId = randomBytes(16).toString('base64url')) {
        // quita las sesiones que han superado su vida máxima
        for (const [id, session] of SessionController.sessions) {
            if (Date.now() - session.issuedAt > MAX_SESSION_LIFETIME) {
                SessionController.sessions.delete(id)
            }
        }
        SessionController.sessions.set(sessionId, { userId, issuedAt })

        let cookie = new SendCookie(COOKIE_NAME, '')
        await SessionController.jwt.newSessionToCookie(userId, cookie, issuedAt, sessionId)
        cookie.setAsSecure()
        cookie.setMaxAge('D', COOKIE_DAYS)
        request.setCookie(cookie)
    }

    /**
     * Cierra la sesión: la quita de las válidas y borra la cookie de sesión
     *
     * @param request - La petición
     */
    static end(request: HttpRequest) {
        if (request.sessionId !== null) {
            SessionController.sessions.delete(request.sessionId)
        }

        let cookie = new SendCookie(COOKIE_NAME, '')
        cookie.setAsSecure()
        cookie.setAsDeleted()
        request.setCookie(cookie)
    }

    /**
     * Cierra todas las sesiones de un usuario, salvo una si se indica, y los accesos de la IA que aprobó con las
     * propuestas que tiene sin responder
     *
     * @param userId - El id del usuario
     * @param exceptSessionId - El id de la sesión que se conserva
     */
    static endUserSessions(userId: number, exceptSessionId: string | null = null) {
        for (const [id, session] of SessionController.sessions) {
            if (session.userId === userId && id !== exceptSessionId) {
                SessionController.sessions.delete(id)
            }
        }
        AiAuth.endUserGrants(userId)
        AiProposals.endUserProposals(userId)
        AiUploads.endUserUploads(userId)
    }

    /**
     * Carga la sesión de la petición, si la hay: valida la cookie, comprueba que la sesión sigue siendo válida, la
     * renueva si está cerca de caducar y deja el usuario en request.user (si no hay sesión válida, se queda en null y
     * cada controlador decide)
     *
     * @param request - La petición
     */
    static async load(request: HttpRequest) {
        let cookie = request.cookies.get(COOKIE_NAME)
        if (!cookie) {
            return
        }

        let session = await SessionController.jwt.isValidSession(cookie)
        if (!session.isValid) {
            return
        }
        request.sessionId = session.sessionId

        // cerrada (o de antes de reiniciar el servidor), caducada o de un usuario que ya no existe: se borra la cookie
        let open = SessionController.sessions.get(session.sessionId)?.userId === session.userId
        let user = open && !session.outdated ? await User.findByPk(session.userId) : null
        if (!user) {
            SessionController.end(request)
            return
        }

        // cerca de caducar: se renueva con la misma fecha de inicio y el mismo id
        if (session.needRenew) {
            await SessionController.start(request, user.id, session.issuedAt, session.sessionId)
        }

        request.user = user
    }
}
