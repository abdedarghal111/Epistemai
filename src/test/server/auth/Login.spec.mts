/**
 * Tests de la entrada al portal ante intentos de colarse: el inicio de sesión (datos que no son texto, inyección,
 * contaminación del prototipo, enumeración de usuarios y límite de intentos), la cookie de sesión, los JWT de las
 * sesiones (firma, cabecera, caducidad y vida máxima), el cierre de sesión, las rutas que se abren sin sesión y los
 * intentos fallidos que se guardan (los de cada día y los bloqueos) con su API.
 */
import { randomBytes } from "crypto"
import { rmSync } from "fs"
import { tmpdir } from "os"
import { resolve } from "path"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { ErrorLog } from "@server/database/models/ErrorLog.server.mjs"
import { LoginBlock } from "@server/database/models/LoginBlock.server.mjs"
import { LoginDay } from "@server/database/models/LoginDay.server.mjs"
import { CookieParser, ReceivedCookie, SendCookie } from "@server/auth/CookieParser.mjs"
import { JWTController, MAX_SESSION_LIFETIME } from "@server/auth/JWTController.server.mjs"
import { SessionController } from "@server/auth/SessionController.server.mjs"
import { hashPassword } from "@server/auth/passwords.server.mjs"
import type { HttpRequest } from "@server/http/HttpRequest.server.mjs"
import type { ControllerResponse } from "@server/http/Controller.server.mjs"
import { LoginController } from "@routes/api/login/route.server.mjs"
import { LogoutController } from "@routes/api/logout/route.server.mjs"
import { LoginAttemptsController } from "@routes/api/errors/logins/route.server.mjs"
import { AccountController } from "@routes/api/account/route.server.mjs"
import { callJson } from "@src/test/server/http/callRoute.server.mjs"
import { CHART_DAYS, type GETLoginAttemptsType, type PATCHLoginAttemptsType } from "@lib/api/LoginAttemptsApi.mjs"
import type { GETAccountType } from "@lib/api/AccountApi.mjs"
import { ROUTES } from "@src/web/routes.server.mjs"
import { LOGIN_API_URL, LOGIN_URL, LOGOUT_API_URL } from "@lib/api/LoginApi.mjs"
import { PUBLIC_FILE_URL } from "@lib/api/FilesApi.mjs"
import {
    AI_AUTHORIZE_API_URL,
    AI_AUTHORIZE_URL,
    AI_MCP_URL,
    AI_PROPOSAL_API_URL,
    AI_PROPOSAL_URL,
    AI_RESOURCE_METADATA_URL,
    AI_SERVER_METADATA_URL,
    AI_TOKEN_URL,
    AI_UPLOAD_API_URL,
} from "@lib/api/AiApi.mjs"

describe("Login and session attack tests", () => {
    const COOKIE_NAME = '__Host-passport'
    const PASSWORD = 'contraseña-de-prueba-muy-larga-1234'
    const KEYS = resolve(tmpdir(), `epistemai-keys-${process.pid}`)

    let user: User
    let originalJwt: JWTController

    /** Una petición falsa, con sus cookies, su IP y su cuerpo, que guarda las cookies que se le envían. */
    interface FakeRequest {
        request: HttpRequest
        sent: SendCookie[]
    }

    /**
     * Crea una petición falsa
     *
     * @param options - El cuerpo, la cabecera Cookie, la IP y el método
     */
    function fakeRequest(options: { body?: unknown, cookie?: string, ip?: string, method?: string } = {}): FakeRequest {
        let sent: SendCookie[] = []
        let request = {
            method: options.method ?? 'POST',
            body: options.body,
            ip: options.ip ?? '10.0.0.1',
            user: null,
            sessionId: null,
            cookies: new CookieParser(options.cookie),
            req: { query: {}, headers: {} },
            res: { set: () => undefined },
            setCookie: (cookie: SendCookie) => sent.push(cookie),
        } as unknown as HttpRequest
        return { request, sent }
    }

    /**
     * Intenta iniciar sesión
     *
     * @param body - El cuerpo de la petición
     * @param ip - La IP desde la que se intenta
     */
    async function login(body: unknown, ip = '10.0.0.1'): Promise<{ response: ControllerResponse, sent: SendCookie[] }> {
        let { request, sent } = fakeRequest({ body, ip })
        let response = await new LoginController(request).run()
        return { response, sent }
    }

    /**
     * El estado de una respuesta JSON
     *
     * @param response - La respuesta
     */
    function status(response: ControllerResponse): number {
        return response.kind === 'json' ? response.status : -1
    }

    /**
     * Inicia una sesión y devuelve el valor de su cookie
     *
     * @param userId - El id del usuario
     * @param issuedAt - Cuándo empezó la sesión
     */
    async function sessionToken(userId = user.id, issuedAt = Date.now()): Promise<string> {
        let { request, sent } = fakeRequest()
        await SessionController.start(request, userId, issuedAt)
        return sent[0]!.value
    }

    /**
     * Carga la sesión de una cookie y devuelve el usuario que queda en la petición
     *
     * @param token - El valor de la cookie
     */
    async function loadSession(token: string): Promise<{ user: User | null, sent: SendCookie[] }> {
        let { request, sent } = fakeRequest({ cookie: `${COOKIE_NAME}=${token}`, method: 'GET' })
        await SessionController.load(request)
        return { user: request.user, sent }
    }

    /**
     * Cambia una parte de un JWT
     *
     * @param token - El JWT
     * @param index - La parte (0 cabecera, 1 contenido, 2 firma)
     * @param value - El nuevo valor, como objeto (se pasa a base64url) o como texto
     */
    function withPart(token: string, index: number, value: object | string): string {
        let parts = decodeURIComponent(token).split('.')
        parts[index] = typeof value === 'string' ? value : Buffer.from(JSON.stringify(value)).toString('base64url')
        return parts.join('.')
    }

    /**
     * El contenido de un JWT
     *
     * @param token - El JWT
     */
    function payloadOf(token: string): Record<string, unknown> {
        return JSON.parse(Buffer.from(decodeURIComponent(token).split('.')[1]!, 'base64url').toString('utf-8'))
    }

    beforeAll(async () => {
        DatabaseController.init(':memory:')
        originalJwt = SessionController.jwt
        rmSync(KEYS, { recursive: true, force: true })
        SessionController.jwt = new JWTController(resolve(KEYS, 'public.key'), resolve(KEYS, 'private.key'))
        await SessionController.init()
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        user = await User.create({ username: 'ana', password: hashPassword(PASSWORD), role: 'editor' })
        await User.create({ username: 'luis', password: hashPassword('otra-contraseña-larga-5678'), role: 'admin' })
        LoginController.fails.clear()
        LoginController.reports = { count: 0, since: 0 }
        SessionController.sessions.clear()
    })

    afterAll(async () => {
        SessionController.jwt = originalJwt
        SessionController.sessions.clear()
        LoginController.fails.clear()
        rmSync(KEYS, { recursive: true, force: true })
        await DatabaseController.sequelize.close()
    })

    it("Logs in only with the right username and password", async () => {
        let { response, sent } = await login({ username: 'ana', password: PASSWORD })
        expect(status(response)).toBe(200)
        expect(sent.length).toBe(1)
        expect((await loadSession(sent[0]!.value)).user?.id).toBe(user.id)

        expect(status((await login({ username: 'ana', password: PASSWORD + 'x' }, '10.0.0.2')).response)).toBe(401)
        expect(status((await login({ username: 'ana', password: '' }, '10.0.0.3')).response)).toBe(401)
    })

    it("Rejects bodies whose username or password are not text, without starting a session", async () => {
        let bodies: unknown[] = [
            undefined,
            null,
            'ana',
            [],
            ['ana', PASSWORD],
            {},
            { username: 'ana' },
            { password: PASSWORD },
            { username: { $ne: null }, password: { $ne: null } },
            { username: { [Symbol.for('ne')]: null }, password: PASSWORD },
            { username: 'ana', password: { $gt: '' } },
            { username: ['ana'], password: [PASSWORD] },
            { username: 'ana', password: true },
            { username: 'ana', password: 1 },
            { username: { toString: () => 'ana' }, password: PASSWORD },
            JSON.parse(`{"__proto__": {"username": "ana", "password": ${JSON.stringify(PASSWORD)}}}`),
            JSON.parse(`{"constructor": {"prototype": {"username": "ana", "password": ${JSON.stringify(PASSWORD)}}}}`),
        ]
        for (const body of bodies) {
            let { response, sent } = await login(body, `10.1.0.${bodies.indexOf(body)}`)
            expect(status(response)).withContext(String(bodies.indexOf(body))).toBe(400)
            expect(sent.length).toBe(0)
        }
        expect(({} as Record<string, unknown>)['username']).toBeUndefined()
        expect(({} as Record<string, unknown>)['password']).toBeUndefined()
        expect(SessionController.sessions.size).toBe(0)
    })

    it("Treats SQL and wildcards in the username as plain text", async () => {
        let usernames = [
            "' OR '1'='1",
            "' OR 1=1 --",
            "ana' --",
            "ana'/*",
            "\" OR \"\"=\"",
            "%",
            "_na",
            "a%",
            "*",
            "an%",
            "admin'); DROP TABLE users; --",
            "x".repeat(5000),
        ]
        for (const username of usernames) {
            let { response, sent } = await login({ username, password: PASSWORD }, `10.2.0.${usernames.indexOf(username)}`)
            expect(status(response)).withContext(username.slice(0, 40)).toBe(401)
            expect(sent.length).toBe(0)
        }
        expect(await User.count()).toBe(2)
        expect(status((await login({ username: 'ana', password: "' OR '1'='1" }, '10.2.1.0')).response)).toBe(401)
    })

    it("Answers the same to a missing user and to a wrong password", async () => {
        let missing = await login({ username: 'nadie', password: PASSWORD }, '10.3.0.1')
        let wrong = await login({ username: 'ana', password: 'mala' }, '10.3.0.2')
        expect(missing.response).toEqual(wrong.response)
        expect(status(missing.response)).toBe(401)
    })

    it("Compares a missing user with a bcrypt hash of the same cost as the real ones", () => {
        let cost = (hash: string) => hash.split('$')[2]
        expect(LoginController.DUMMY_HASH).toMatch(/^\$2[aby]\$\d\d\$/)
        expect(cost(LoginController.DUMMY_HASH)).toBe(cost(user.password))
    })

    it("Blocks an IP after five failures, even with the right password, and not the others", async () => {
        for (let attempt = 0; attempt < LoginController.MAX_FAILS; attempt++) {
            expect(status((await login({ username: 'ana', password: `mala-${attempt}` }, '10.4.0.1')).response)).toBe(401)
        }
        let blocked = await login({ username: 'ana', password: PASSWORD }, '10.4.0.1')
        expect(status(blocked.response)).toBe(429)
        expect(blocked.sent.length).toBe(0)

        expect(status((await login({ username: 'nadie', password: 'x' }, '10.4.0.1')).response)).toBe(429)
        expect(status((await login({ username: 'ana', password: PASSWORD }, '10.4.0.2')).response)).toBe(200)
    })

    it("Counts the failures of missing users and of other usernames against the same IP", async () => {
        let usernames = ['ana', 'luis', 'nadie', 'admin', 'root']
        for (const username of usernames) {
            await login({ username, password: 'mala' }, '10.5.0.1')
        }
        expect(status((await login({ username: 'luis', password: 'otra-contraseña-larga-5678' }, '10.5.0.1')).response)).toBe(429)
    })

    it("Keeps the failures of each IP and of each day, and saves each block once, with the usernames tried and which exist", async () => {
        let tried = ['ana', 'nadie', 'ANA', 'root', 'admin']
        for (const username of tried) {
            await login({ username, password: 'mala' }, '10.7.0.1')
        }
        await login({ username: 'ana', password: PASSWORD }, '10.7.0.1')
        await login({ username: 'luis', password: 'mala' }, '10.7.0.1')

        let entry = LoginController.fails.get('10.7.0.1')!
        expect(entry.count).toBe(LoginController.MAX_FAILS)
        expect(entry.blocked).toBe(2)
        expect([...entry.usernames]).toEqual([['ana', true], ['nadie', false], ['root', false], ['admin', false]])

        let blocks = await LoginBlock.findAll()
        expect(blocks.length).toBe(1)
        expect(blocks[0]!.toJson()).toEqual(jasmine.objectContaining({
            ip: '10.7.0.1',
            fails: LoginController.MAX_FAILS,
            seenAt: null,
            usernames: [
                { username: 'ana', exists: true },
                { username: 'nadie', exists: false },
                { username: 'root', exists: false },
                { username: 'admin', exists: false },
            ],
        }))
        expect(blocks[0]!.usernames).not.toContain(PASSWORD)
        expect(await LoginDay.lastDays(2)).toEqual([
            { day: LoginDay.dayOf(new Date(Date.now() - 24 * 60 * 60 * 1000)), fails: 0, rejected: 0 },
            { day: LoginDay.dayOf(new Date()), fails: LoginController.MAX_FAILS, rejected: 2 },
        ])
        expect(await ErrorLog.count()).toBe(0)
    })

    it("Keeps a limited number of usernames per IP and of saved blocks per hour, and counts every failure", async () => {
        for (let attempt = 0; attempt < LoginController.MAX_USERNAMES + 10; attempt++) {
            await LoginController.addFail('10.8.0.1', `usuario-${attempt}`, false)
        }
        expect(LoginController.fails.get('10.8.0.1')!.usernames.size).toBe(LoginController.MAX_USERNAMES)
        expect(await LoginBlock.count()).toBe(1)

        for (let ip = 0; ip < LoginController.MAX_REPORTS + 10; ip++) {
            for (let attempt = 0; attempt < LoginController.MAX_FAILS; attempt++) {
                await LoginController.addFail(`10.9.${ip}.1`, 'nadie', false)
            }
        }
        expect(await LoginBlock.count()).toBe(LoginController.MAX_REPORTS)

        LoginController.reports.since -= LoginController.REPORT_WINDOW_MS + 1
        for (let attempt = 0; attempt < LoginController.MAX_FAILS; attempt++) {
            await LoginController.addFail('10.10.0.1', 'nadie', false)
        }
        expect(await LoginBlock.count()).toBe(LoginController.MAX_REPORTS + 1)
        let fails = LoginController.MAX_USERNAMES + 10 + (LoginController.MAX_REPORTS + 11) * LoginController.MAX_FAILS
        expect((await LoginDay.lastDays(1))[0]!.fails).toBe(fails)
    })

    it("Shows the failures of each day and the blocks only to admins, and marks a block as seen", async () => {
        let admin = (await User.findOne({ where: { username: 'luis' } }))!
        for (let attempt = 0; attempt < LoginController.MAX_FAILS; attempt++) {
            await login({ username: 'ana', password: 'mala' }, '10.11.0.1')
        }
        expect(LoginAttemptsController.admits(user)).toBeFalse()
        expect(LoginAttemptsController.admits(admin)).toBeTrue()

        let { data } = await callJson<GETLoginAttemptsType.server>(LoginAttemptsController, { method: 'GET', user: admin })
        expect(data.days.length).toBe(CHART_DAYS)
        expect(data.days.at(-1)).toEqual({ day: LoginDay.dayOf(new Date()), fails: LoginController.MAX_FAILS, rejected: 0 })
        expect([data.total, data.unseen, data.blocks[0]!.ip]).toEqual([1, 1, '10.11.0.1'])

        let account = await callJson<GETAccountType.server>(AccountController, { method: 'GET', user: admin })
        expect(account.data.unseenErrors).toBe(1)

        let marked = await callJson<PATCHLoginAttemptsType.server>(LoginAttemptsController, { method: 'PATCH', user: admin, body: { id: data.blocks[0]!.id, seen: true } })
        expect(marked.data.unseen).toBe(0)
        expect(marked.data.block.seenAt).not.toBeNull()
        expect((await callJson(LoginAttemptsController, { method: 'PATCH', user: admin, body: { id: data.blocks[0]!.id, seen: 'sí' } })).status).toBe(400)
        expect((await callJson(LoginAttemptsController, { method: 'PATCH', user: admin, body: { id: 999, seen: true } })).status).toBe(404)
    })

    it("Lets an IP try again when the window has passed", async () => {
        for (let attempt = 0; attempt < LoginController.MAX_FAILS; attempt++) {
            await login({ username: 'ana', password: 'mala' }, '10.6.0.1')
        }
        LoginController.fails.get('10.6.0.1')!.since -= LoginController.FAIL_WINDOW_MS + 1
        expect(status((await login({ username: 'ana', password: PASSWORD }, '10.6.0.1')).response)).toBe(200)
    })

    it("Sends the session cookie only to this host, over HTTPS, hidden from scripts and not from other sites", async () => {
        let { sent } = await login({ username: 'ana', password: PASSWORD })
        let header = sent[0]!.toString()
        expect(header.startsWith(`${COOKIE_NAME}=`)).toBeTrue()
        expect(header).toContain('; Path=/')
        expect(header).toContain('; Secure')
        expect(header).toContain('; HttpOnly')
        expect(header).toContain('; SameSite=Strict')
        expect(header).not.toContain('Domain=')
    })

    it("Gives every session a different random id", async () => {
        let ids = new Set<string>()
        for (let index = 0; index < 50; index++) {
            let id = payloadOf(await sessionToken()).sessionId as string
            expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/)
            ids.add(id)
        }
        expect(ids.size).toBe(50)
    })

    it("Rejects tokens with another header: none, HMAC, RSA, key ids or key urls", async () => {
        let token = await sessionToken()
        let headers: object[] = [
            { alg: 'none', typ: 'JWT' },
            { alg: 'None', typ: 'JWT' },
            { alg: 'HS256', typ: 'JWT' },
            { alg: 'RS256', typ: 'JWT' },
            { alg: 'EdDSA' },
            { typ: 'JWT', alg: 'EdDSA' },
            { alg: 'EdDSA', typ: 'JWT', kid: '../../../../dev/null' },
            { alg: 'EdDSA', typ: 'JWT', jku: 'https://atacante.ejemplo/jwks.json' },
            { alg: 'EdDSA', typ: 'JWT', jwk: { kty: 'OKP', crv: 'Ed25519', x: 'A'.repeat(43) } },
        ]
        for (const header of headers) {
            expect((await loadSession(withPart(token, 0, header))).user).withContext(JSON.stringify(header)).toBeNull()
        }
        expect((await loadSession(withPart(withPart(token, 0, { alg: 'none', typ: 'JWT' }), 2, ''))).user).toBeNull()
    })

    it("Rejects tokens whose content was changed: another user, more time or a session of another user", async () => {
        let token = await sessionToken()
        let payload = payloadOf(token)
        let admin = (await User.findOne({ where: { username: 'luis' } }))!
        let changes: Record<string, unknown>[] = [
            { ...payload, userId: admin.id },
            { ...payload, userId: String(admin.id) },
            { ...payload, expiration: Date.now() + MAX_SESSION_LIFETIME * 10 },
            { ...payload, issuedAt: Date.now() + MAX_SESSION_LIFETIME },
            { ...payload, role: 'admin' },
            { ...payload, sessionId: payloadOf(await sessionToken(admin.id)).sessionId },
        ]
        for (const change of changes) {
            expect((await loadSession(withPart(token, 1, change))).user).withContext(JSON.stringify(change)).toBeNull()
        }
        expect((await loadSession(token)).user?.id).toBe(user.id)
    })

    it("Rejects signatures that are missing, changed, from another key or written another way", async () => {
        let token = await sessionToken()
        let signature = decodeURIComponent(token).split('.')[2]!
        let lastChar = signature.at(-1)!
        let otherLast = lastChar === 'A' ? 'B' : 'A'
        let signatures = [
            '',
            'A'.repeat(86),
            signature.slice(0, -1),
            signature + 'A',
            signature + '=',
            signature.slice(0, -1) + otherLast,
            signature.replace(/-/g, '+').replace(/_/g, '/'),
            Buffer.from(signature, 'base64url').toString('base64'),
        ].filter(candidate => candidate !== signature)
        for (const candidate of signatures) {
            expect((await loadSession(withPart(token, 2, candidate))).user).withContext(candidate).toBeNull()
        }

        // la firma de otra clave Ed25519
        let otherJwt = new JWTController(resolve(KEYS, 'otra-public.key'), resolve(KEYS, 'otra-private.key'))
        await otherJwt.init()
        let forged = new SendCookie(COOKIE_NAME, '')
        await otherJwt.newSessionToCookie(user.id, forged, Date.now(), payloadOf(token).sessionId as string)
        expect((await loadSession(forged.value)).user).toBeNull()

        expect((await loadSession(decodeURIComponent(token).split('.').slice(0, 2).join('.'))).user).toBeNull()
        expect((await loadSession(decodeURIComponent(token) + '.extra')).user).toBeNull()
    })

    it("Rejects garbage in the cookie without breaking", async () => {
        let values = [
            '',
            '...',
            'a.b.c',
            '%E0%A4%A',
            randomBytes(300).toString('base64url'),
            'x'.repeat(100000),
            `${COOKIE_NAME}=otra`,
        ]
        for (const value of values) {
            expect((await loadSession(value)).user).toBeNull()
        }
        let { request } = fakeRequest({ cookie: `__proto__=x; constructor=y; ${COOKIE_NAME}=`, method: 'GET' })
        await SessionController.load(request)
        expect(request.user).toBeNull()
    })

    it("Ignores a second session cookie and cookies without the __Host- prefix", async () => {
        let token = await sessionToken()
        let { request } = fakeRequest({ cookie: `${COOKIE_NAME}=basura; ${COOKIE_NAME}=${token}`, method: 'GET' })
        await SessionController.load(request)
        expect(request.user).toBeNull()

        let unprefixed = fakeRequest({ cookie: `passport=${token}`, method: 'GET' })
        await SessionController.load(unprefixed.request)
        expect(unprefixed.request.user).toBeNull()
        expect(new CookieParser(`${COOKIE_NAME}=${token}`).get(COOKIE_NAME)).toEqual(new ReceivedCookie(COOKIE_NAME, decodeURIComponent(token)))
    })

    it("Ends the session on logout: the same token no longer works", async () => {
        let token = await sessionToken()
        let { request, sent } = fakeRequest({ cookie: `${COOKIE_NAME}=${token}`, method: 'DELETE' })
        await SessionController.load(request)
        expect(request.user?.id).toBe(user.id)

        expect(status(await new LogoutController(request).run())).toBe(200)
        expect(sent.at(-1)!.toString()).toMatch(/^__Host-passport=; .*Max-Age=-\d+/)
        expect((await loadSession(token)).user).toBeNull()
    })

    it("Ends the sessions of a user, except the one kept, and does not touch the others", async () => {
        let admin = (await User.findOne({ where: { username: 'luis' } }))!
        let first = await sessionToken()
        let second = await sessionToken()
        let other = await sessionToken(admin.id)

        SessionController.endUserSessions(user.id, payloadOf(second).sessionId as string)
        expect((await loadSession(first)).user).toBeNull()
        expect((await loadSession(second)).user?.id).toBe(user.id)
        expect((await loadSession(other)).user?.id).toBe(admin.id)
    })

    it("Rejects the sessions that were not started on this run of the server", async () => {
        let token = await sessionToken()
        SessionController.sessions.clear()
        let { user: loaded, sent } = await loadSession(token)
        expect(loaded).toBeNull()
        expect(sent.at(-1)!.toString()).toMatch(/^__Host-passport=; .*Max-Age=-\d+/)
    })

    it("Rejects the sessions of a deleted user", async () => {
        let token = await sessionToken()
        await user.destroy()
        expect((await loadSession(token)).user).toBeNull()
    })

    it("Rejects expired tokens and sessions older than their maximum life, even when renewed", async () => {
        let old = await sessionToken(user.id, Date.now() - MAX_SESSION_LIFETIME - 1000)
        expect((await loadSession(old)).user).toBeNull()

        let jwt = SessionController.jwt
        let expired = new SendCookie(COOKIE_NAME, '')
        let realNow = Date.now
        let sessionId = randomBytes(16).toString('base64url')
        SessionController.sessions.set(sessionId, { userId: user.id, issuedAt: realNow() })
        try {
            Date.now = () => realNow() - 15 * 24 * 60 * 60 * 1000
            await jwt.newSessionToCookie(user.id, expired, realNow(), sessionId)
        } finally {
            Date.now = realNow
        }
        expect((await loadSession(expired.value)).user).toBeNull()
    })

    it("Renews a session near its expiry with the same id and start, and only while it is open", async () => {
        let realNow = Date.now
        let token: string
        try {
            Date.now = () => realNow() - 8 * 24 * 60 * 60 * 1000
            token = await sessionToken()
        } finally {
            Date.now = realNow
        }
        let { user: loaded, sent } = await loadSession(token)
        expect(loaded?.id).toBe(user.id)
        expect(sent.length).toBe(1)
        let renewed = payloadOf(sent[0]!.value)
        expect(renewed.sessionId).toBe(payloadOf(token).sessionId)
        expect(renewed.issuedAt).toBe(payloadOf(token).issuedAt)
    })

    it("Opens without a session only the login, the public file links and the connector of the AI", () => {
        let open = Object.entries(ROUTES).filter(([, route]) => route.admits(null)).map(([url]) => url).sort()
        expect(open).toEqual([
            LOGIN_URL,
            LOGIN_API_URL,
            LOGOUT_API_URL,
            `${PUBLIC_FILE_URL}/:token`,
            AI_AUTHORIZE_URL,
            AI_AUTHORIZE_API_URL,
            AI_TOKEN_URL,
            AI_MCP_URL,
            AI_PROPOSAL_URL,
            AI_PROPOSAL_API_URL,
            AI_UPLOAD_API_URL,
            AI_RESOURCE_METADATA_URL,
            AI_SERVER_METADATA_URL,
        ].sort())
    })
})
