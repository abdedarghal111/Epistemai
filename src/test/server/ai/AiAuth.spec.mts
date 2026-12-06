/**
 * Tests de la autorización del conector de la IA (AiAuth) y de sus rutas (la API de la página de aprobar y el punto de
 * los tokens), atendidas sin servidor HTTP y con una base de datos en memoria: el flujo completo con PKCE, el refresco
 * que cambia los tokens, la autorización que termina al reutilizar un código o un token de refresco, las caducidades,
 * los cierres de sesión, las peticiones mal formadas o malintencionadas (también con símbolos y valores repetidos), la
 * cabecera Origin, los topes de lo que se guarda en memoria y las autorizaciones guardadas en la base de datos.
 */
import { createHash } from "crypto"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { AiGrant } from "@server/database/models/AiGrant.server.mjs"
import { existsSync, readFileSync, rmSync } from "fs"
import { tmpdir } from "os"
import { resolve } from "path"
import { AiLog } from "@server/ai/AiLog.server.mjs"
import { AiAuth, type TokenResponse } from "@server/ai/AiAuth.server.mjs"
import { SessionController } from "@server/auth/SessionController.server.mjs"
import { AiAuthorizeController } from "@routes/api/oauth/route.server.mjs"
import { AiTokenController } from "@routes/oauth/token/route.server.mjs"
import { callJson, callRoute } from "@src/test/server/http/callRoute.server.mjs"
import { AI_MCP_URL, type GETAiAuthorizeType, type POSTAiAuthorizeType } from "@lib/api/AiApi.mjs"

describe("AI authorization tests", () => {
    const MCP_URL = 'https://www.epistemai.test/hash/mcp'
    const REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback'
    const VERIFIER = 'v'.repeat(43) + '-verificador._~'
    const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url')

    let user: User
    let otherUser: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await AiAuth.saving
        await DatabaseController.sequelize.sync({ force: true })
        user = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        otherUser = await User.create({ username: 'luis', password: 'x', role: 'editor' })
        AiAuth.settings = { clientId: 'claude', clientSecret: 'secreto', origin: 'https://www.epistemai.test' }
        AiAuth.codes.clear()
        AiAuth.grants.clear()
        AiAuth.accessTokens.clear()
        AiAuth.refreshTokens.clear()
        AiAuth.usedCodes.clear()
        AiAuth.usedRefreshTokens.clear()
        AiLog.filePath = resolve(tmpdir(), `epistemai-ai-log-${process.pid}-auth.jsonl`)
        rmSync(AiLog.filePath, { force: true })
    })

    afterAll(async () => {
        await AiAuth.saving
        AiAuth.settings = null
        rmSync(AiLog.filePath, { force: true })
        await DatabaseController.sequelize.close()
    })

    /**
     * Los eventos apuntados en el registro de la IA
     */
    function readLog(): Record<string, unknown>[] {
        if (!existsSync(AiLog.filePath)) {
            return []
        }
        return readFileSync(AiLog.filePath, 'utf-8').trim().split('\n').map(line => JSON.parse(line))
    }

    /**
     * Los parámetros de una petición de autorización válida, con los cambios dados
     */
    function authorizeQuery(changes: Record<string, string | undefined> = {}): Record<string, string> {
        let query: Record<string, string | undefined> = {
            response_type: 'code',
            client_id: 'claude',
            redirect_uri: REDIRECT_URI,
            code_challenge: CHALLENGE,
            code_challenge_method: 'S256',
            state: 'estado-1',
            resource: MCP_URL,
            ...changes,
        }
        return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined)) as Record<string, string>
    }

    /**
     * Aprueba una petición y devuelve el código de la url de vuelta
     */
    function approve(): string {
        let request = AiAuth.checkAuthorize(authorizeQuery(), MCP_URL)
        expect(request).not.toBeNull()
        let url = new URL(AiAuth.approve(request!, user.id))
        expect(url.searchParams.get('state')).toBe('estado-1')
        return url.searchParams.get('code')!
    }

    /**
     * Pide tokens al punto de los tokens con un formulario
     */
    async function token(body: Record<string, string>, headers: Record<string, string> = {}) {
        return callJson<TokenResponse & { error: string }>(AiTokenController, { method: 'POST', body, headers })
    }

    it("Accepts only a valid authorization request", () => {
        expect(AiAuth.checkAuthorize(authorizeQuery(), MCP_URL)).toEqual({ redirectUri: REDIRECT_URI, codeChallenge: CHALLENGE, state: 'estado-1', resource: MCP_URL })
        expect(AiAuth.checkAuthorize(authorizeQuery({ resource: undefined, state: undefined }), MCP_URL)?.resource).toBe(MCP_URL)
        expect(AiAuth.checkAuthorize(authorizeQuery({ resource: `${MCP_URL}/` }), MCP_URL)).not.toBeNull()
        expect(AiAuth.checkAuthorize(authorizeQuery({ redirect_uri: 'https://claude.com/api/mcp/auth_callback' }), MCP_URL)).not.toBeNull()

        let wrong: Record<string, string | undefined>[] = [
            { response_type: 'token' },
            { client_id: 'otro' },
            { client_id: undefined },
            { redirect_uri: 'https://malo.com/api/mcp/auth_callback' },
            { redirect_uri: `${REDIRECT_URI}?x=1` },
            { code_challenge_method: 'plain' },
            { code_challenge: undefined },
            { code_challenge: 'corto' },
            { code_challenge: 'x'.repeat(129) },
            { state: 'x'.repeat(1001) },
            { resource: 'https://otro.com/mcp' },
        ]
        for (const changes of wrong) {
            expect(AiAuth.checkAuthorize(authorizeQuery(changes), MCP_URL)).withContext(JSON.stringify(changes)).toBeNull()
        }
        expect(AiAuth.checkAuthorize({ ...authorizeQuery(), client_id: ['claude'] }, MCP_URL)).toBeNull()

        AiAuth.settings = null
        expect(AiAuth.checkAuthorize(authorizeQuery(), MCP_URL)).toBeNull()
    })

    it("Exchanges a code once, only with its verifier, and gives tokens that work", () => {
        let code = approve()
        expect(AiAuth.exchangeCode(code, REDIRECT_URI, 'w'.repeat(43), null)).toBeNull()
        // el código no vale después de un intento
        expect(AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, null)).toBeNull()

        code = approve()
        expect(AiAuth.exchangeCode(code, 'https://claude.com/api/mcp/auth_callback', VERIFIER, null)).toBeNull()
        code = approve()
        expect(AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, 'https://otro.com/mcp')).toBeNull()

        code = approve()
        let tokens = AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, MCP_URL)!
        expect(tokens.token_type).toBe('Bearer')
        expect(tokens.expires_in).toBe(AiAuth.ACCESS_MS / 1000)
        expect(tokens.scope).toBe(AiAuth.SCOPE)
        expect(AiAuth.verify(tokens.access_token)).toEqual(jasmine.objectContaining({ userId: user.id, resource: MCP_URL }))
        expect(AiAuth.verify(tokens.refresh_token)).toBeNull()
        expect(AiAuth.verify('inventado')).toBeNull()

        // volver a usar el código termina la autorización que dio
        expect(AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, null)).toBeNull()
        expect(AiAuth.verify(tokens.access_token)).toBeNull()
        expect(AiAuth.refresh(tokens.refresh_token, null)).toBeNull()
        expect(AiAuth.grants.size).toBe(0)
    })

    it("Rejects expired codes and access tokens", () => {
        let code = approve()
        AiAuth.codes.get(code)!.expiresAt = Date.now() - 1
        expect(AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, null)).toBeNull()

        let tokens = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        let [grant] = [...AiAuth.grants.values()]
        grant!.accessExpiresAt = Date.now() - 1
        expect(AiAuth.verify(tokens.access_token)).toBeNull()
    })

    it("Refreshes the tokens, which invalidates the old ones, until the authorization expires", () => {
        let first = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        let second = AiAuth.refresh(first.refresh_token, MCP_URL)!
        expect(second.access_token).not.toBe(first.access_token)
        expect(second.refresh_token).not.toBe(first.refresh_token)
        expect(AiAuth.verify(first.access_token)).toBeNull()
        expect(AiAuth.verify(second.access_token)).not.toBeNull()
        expect(AiAuth.refresh(second.refresh_token, 'https://otro.com/mcp')).toBeNull()

        // el token de acceso no dura más que la autorización
        let [grant] = [...AiAuth.grants.values()]
        grant!.expiresAt = Date.now() + 10 * 1000
        let third = AiAuth.refresh(second.refresh_token, null)!
        expect(third.expires_in).toBeLessThanOrEqual(10)

        grant!.expiresAt = Date.now() - 1
        expect(AiAuth.refresh(third.refresh_token, null)).toBeNull()
        expect(AiAuth.grants.size).toBe(0)
        expect(AiAuth.verify(third.access_token)).toBeNull()
    })

    it("Ends the authorization when a used refresh token comes back", () => {
        let first = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        let second = AiAuth.refresh(first.refresh_token, null)!
        let other = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!

        expect(AiAuth.refresh(first.refresh_token, null)).toBeNull()
        expect(AiAuth.verify(second.access_token)).toBeNull()
        expect(AiAuth.refresh(second.refresh_token, null)).toBeNull()
        expect(AiAuth.usedRefreshTokens.has(AiAuth.hash(first.refresh_token))).toBeFalse()
        expect(AiAuth.verify(other.access_token)).not.toBeNull()
        expect(AiAuth.grants.size).toBe(1)
    })

    it("Keeps the authorizations in the database, with only the hashes of the tokens, after a restart", async () => {
        let first = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, MCP_URL)!
        let second = AiAuth.refresh(first.refresh_token, null)!
        let ended = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        let expired = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        let expiredId = AiAuth.accessTokens.get(AiAuth.hash(expired.access_token))!
        let expiredGrant = AiAuth.grants.get(expiredId)!
        expiredGrant.expiresAt = Date.now() - 1
        AiAuth.saveGrant(expiredId, expiredGrant)
        AiAuth.endGrant(AiAuth.accessTokens.get(AiAuth.hash(ended.access_token))!)
        await AiAuth.saving

        let rows = await AiGrant.findAll()
        expect(rows.length).toBe(2)
        let stored = JSON.stringify(rows.map(row => row.toJSON()))
        for (const token of [first.access_token, first.refresh_token, second.access_token, second.refresh_token]) {
            expect(stored).not.toContain(token)
        }

        await AiAuth.load()
        expect(AiAuth.grants.size).toBe(1)
        expect(await AiGrant.count()).toBe(1)
        expect(AiAuth.verify(second.access_token)).toEqual(jasmine.objectContaining({ userId: user.id, resource: MCP_URL }))
        expect(AiAuth.verify(first.access_token)).toBeNull()
        // el token de refresco ya usado sigue terminando la autorización
        expect(AiAuth.refresh(first.refresh_token, null)).toBeNull()
        expect(AiAuth.verify(second.access_token)).toBeNull()
        await AiAuth.saving
        expect(await AiGrant.count()).toBe(0)
    })

    it("Accepts only requests without Origin or with the origin of the web", async () => {
        let request = (origin?: string) => ({ req: { headers: origin === undefined ? {} : { origin } } }) as unknown as Parameters<typeof AiAuth.sameOrigin>[0]
        expect(AiAuth.sameOrigin(request())).toBeTrue()
        expect(AiAuth.sameOrigin(request('https://www.epistemai.test'))).toBeTrue()
        expect(AiAuth.sameOrigin(request('https://malo.com'))).toBeFalse()
        expect(AiAuth.sameOrigin(request('https://epistemai.test'))).toBeFalse()
        expect(AiAuth.sameOrigin(request('null'))).toBeFalse()
    })

    it("Keeps in memory only the newest codes, authorizations and used refresh tokens of each user", () => {
        let codes = Array.from({ length: AiAuth.MAX_CODES_PER_USER + 5 }, () => approve())
        let otherUrl = new URL(AiAuth.approve(AiAuth.checkAuthorize(authorizeQuery(), MCP_URL)!, otherUser.id))
        expect(AiAuth.codes.size).toBe(AiAuth.MAX_CODES_PER_USER + 1)
        expect(AiAuth.exchangeCode(codes[0]!, REDIRECT_URI, VERIFIER, null)).toBeNull()
        expect(AiAuth.codes.has(otherUrl.searchParams.get('code')!)).toBeTrue()

        let tokens = codes.slice(5).map(code => AiAuth.exchangeCode(code, REDIRECT_URI, VERIFIER, null)!)
        let other = AiAuth.exchangeCode(otherUrl.searchParams.get('code')!, REDIRECT_URI, VERIFIER, null)!
        expect(AiAuth.grants.size).toBe(AiAuth.MAX_GRANTS_PER_USER + 1)
        let newest = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        expect(AiAuth.grants.size).toBe(AiAuth.MAX_GRANTS_PER_USER + 1)
        expect(AiAuth.verify(tokens[0]!.access_token)).toBeNull()
        expect(AiAuth.refresh(tokens[0]!.refresh_token, null)).toBeNull()
        expect(AiAuth.verify(tokens[1]!.access_token)).not.toBeNull()
        expect(AiAuth.verify(newest.access_token)).not.toBeNull()
        expect(AiAuth.verify(other.access_token)).not.toBeNull()

        let current = newest
        let used: string[] = []
        for (let i = 0; i < AiAuth.MAX_USED_REFRESH_TOKENS + 10; i++) {
            used.push(current.refresh_token)
            current = AiAuth.refresh(current.refresh_token, null)!
        }
        let grantId = AiAuth.accessTokens.get(AiAuth.hash(current.access_token))
        expect([...AiAuth.usedRefreshTokens.values()].filter(id => id === grantId).length).toBe(AiAuth.MAX_USED_REFRESH_TOKENS)
        expect(AiAuth.usedRefreshTokens.has(AiAuth.hash(used[0]!))).toBeFalse()
        // el más antiguo ya no termina la autorización, pero tampoco da tokens
        expect(AiAuth.refresh(used[0]!, null)).toBeNull()
        expect(AiAuth.verify(current.access_token)).not.toBeNull()
        // uno reciente sí la termina
        expect(AiAuth.refresh(used.at(-1)!, null)).toBeNull()
        expect(AiAuth.verify(current.access_token)).toBeNull()
    })

    it("Ends the authorizations of a user when their sessions end", () => {
        let otherUrl = new URL(AiAuth.approve(AiAuth.checkAuthorize(authorizeQuery(), MCP_URL)!, otherUser.id))
        let other = AiAuth.exchangeCode(otherUrl.searchParams.get('code')!, REDIRECT_URI, VERIFIER, null)!
        let tokens = AiAuth.exchangeCode(approve(), REDIRECT_URI, VERIFIER, null)!
        SessionController.endUserSessions(user.id)
        expect(AiAuth.verify(tokens.access_token)).toBeNull()
        expect(AiAuth.refresh(tokens.refresh_token, null)).toBeNull()
        expect(AiAuth.verify(other.access_token)).not.toBeNull()
    })

    it("Sends back the state as it came, even with symbols, without adding parameters", () => {
        let state = '&code=falso&error=x#fragmento ñ 🎄 %20 "\'<>'
        let request = AiAuth.checkAuthorize(authorizeQuery({ state }), MCP_URL)!
        let approved = new URL(AiAuth.approve(request, user.id))
        expect(approved.searchParams.get('state')).toBe(state)
        expect(approved.searchParams.getAll('code').length).toBe(1)
        expect(approved.searchParams.get('code')).not.toBe('falso')
        expect(approved.searchParams.has('error')).toBeFalse()
        expect(approved.hash).toBe('')

        let denied = new URL(AiAuth.deny(request))
        expect(denied.searchParams.get('state')).toBe(state)
        expect(denied.searchParams.getAll('error')).toEqual(['access_denied'])
        expect(denied.searchParams.has('code')).toBeFalse()
    })

    it("Rejects odd values in the token endpoint without breaking", async () => {
        let basic = (credentials: string) => ({ authorization: `Basic ${Buffer.from(credentials).toString('base64')}` })
        let client = basic('claude:secreto')
        let code = approve()

        for (const header of ['Basic ', 'Basic %%%', 'Bearer secreto', basic('claude'), basic('claude:secreto:'), basic('%E0%A4%A:secreto'), basic('claude:%')]) {
            let headers = typeof header === 'string' ? { authorization: header } : header
            expect((await token({ grant_type: 'authorization_code', code }, headers)).status).withContext(JSON.stringify(header)).toBe(401)
        }
        expect((await token({ grant_type: 'refresh_token', refresh_token: 'x', client_id: ['claude'], client_secret: ['secreto'] } as unknown as Record<string, string>)).status).toBe(401)

        let odd: [Record<string, unknown>, string][] = [
            [{ grant_type: ['authorization_code'] }, 'unsupported_grant_type'],
            [{ grant_type: 'AUTHORIZATION_CODE' }, 'unsupported_grant_type'],
            [{ grant_type: 'authorization_code', code: [code], redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }, 'invalid_request'],
            [{ grant_type: 'refresh_token', refresh_token: ['a', 'b'] }, 'invalid_request'],
            [{ grant_type: 'authorization_code', code: '__proto__', redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }, 'invalid_grant'],
            [{ grant_type: 'authorization_code', code: '', redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }, 'invalid_grant'],
            [{ grant_type: 'authorization_code', code: 'x'.repeat(10000), redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }, 'invalid_grant'],
            [{ grant_type: 'refresh_token', refresh_token: 'constructor' }, 'invalid_grant'],
            [{ grant_type: 'refresh_token', refresh_token: "' OR 1=1 --" }, 'invalid_grant'],
        ]
        for (const [body, error] of odd) {
            let response = await token(body as Record<string, string>, client)
            expect(response.data.error).withContext(JSON.stringify(body).slice(0, 200)).toBe(error)
        }

        // el código sigue valiendo después de todo lo anterior
        let response = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }, client)
        expect(response.status).toBe(200)
    })

    it("Approves or denies through the page api, only with a session, and logs it", async () => {
        let query = authorizeQuery({ resource: `https://www.epistemai.test${AI_MCP_URL}` })

        let check = await callJson<GETAiAuthorizeType.server>(AiAuthorizeController, { method: 'GET', query })
        expect(check).toEqual({ status: 200, data: { username: null } })
        check = await callJson<GETAiAuthorizeType.server>(AiAuthorizeController, { method: 'GET', query, user })
        expect(check.data.username).toBe('ana')
        expect((await callJson(AiAuthorizeController, { method: 'GET', query: { ...query, client_id: 'otro' }, user })).status).toBe(400)

        expect((await callJson(AiAuthorizeController, { method: 'POST', query, body: { allow: true } })).status).toBe(401)
        expect((await callJson(AiAuthorizeController, { method: 'POST', query, body: { allow: 'sí' }, user })).status).toBe(400)
        expect((await callJson(AiAuthorizeController, { method: 'POST', query: { ...query, redirect_uri: 'https://malo.com' }, body: { allow: true }, user })).status).toBe(400)

        let denied = await callJson<POSTAiAuthorizeType.server>(AiAuthorizeController, { method: 'POST', query, body: { allow: false }, user })
        expect(new URL(denied.data.url).searchParams.get('error')).toBe('access_denied')
        let allowed = await callJson<POSTAiAuthorizeType.server>(AiAuthorizeController, { method: 'POST', query, body: { allow: true }, user })
        let url = new URL(allowed.data.url)
        expect(`${url.origin}${url.pathname}`).toBe(REDIRECT_URI)
        expect(url.searchParams.get('code')).toBeTruthy()

        let log = readLog()
        expect(log.map(entry => [entry.userId, entry.username, entry.event])).toEqual([[user.id, 'ana', 'denied'], [user.id, 'ana', 'authorized']])
        expect(Number.isNaN(Date.parse(String(log[0]!.at)))).toBeFalse()

        AiAuth.settings = null
        expect((await callRoute(AiAuthorizeController, { method: 'GET', query, user })).kind).toBe('notFound')
    })

    it("Gives tokens only to the client, with its id and secret in the header or in the body", async () => {
        let basic = (id: string, secret: string) => ({ authorization: `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64')}` })
        let code = approve()
        let form = { grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI, code_verifier: VERIFIER }

        expect(await token(form)).toEqual({ status: 401, data: jasmine.objectContaining({ error: 'invalid_client' }) })
        expect((await token(form, basic('claude', 'otro'))).status).toBe(401)
        expect((await token({ ...form, client_id: 'claude', client_secret: 'malo' })).status).toBe(401)
        expect((await token(form, { authorization: 'Basic ???' })).status).toBe(401)

        let response = await token({ ...form, client_id: 'claude', client_secret: 'secreto' })
        expect(response.status).toBe(200)
        expect(AiAuth.verify(response.data.access_token)).not.toBeNull()

        let refreshed = await token({ grant_type: 'refresh_token', refresh_token: response.data.refresh_token }, basic('claude', 'secreto'))
        expect(refreshed.status).toBe(200)
        expect(AiAuth.verify(response.data.access_token)).toBeNull()
        expect(AiAuth.verify(refreshed.data.access_token)).not.toBeNull()

        let again = await token(form, basic('claude', 'secreto'))
        expect(again).toEqual({ status: 400, data: jasmine.objectContaining({ error: 'invalid_grant' }) })
        expect(AiAuth.verify(refreshed.data.access_token)).toBeNull()

        expect((await token({ grant_type: 'password' }, basic('claude', 'secreto'))).data.error).toBe('unsupported_grant_type')
        expect((await token({ grant_type: 'authorization_code' }, basic('claude', 'secreto'))).data.error).toBe('invalid_request')
        expect((await token({ grant_type: 'refresh_token' }, basic('claude', 'secreto'))).data.error).toBe('invalid_request')

        AiAuth.settings = null
        expect((await callRoute(AiTokenController, { method: 'POST', body: form })).kind).toBe('notFound')
    })
})
