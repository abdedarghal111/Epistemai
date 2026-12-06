/**
 * Autorización del conector de la IA con OAuth 2.1 y PKCE: el servidor de autorización del servidor MCP
 * (@see /src/lib/api/AiApi.mts).
 *
 * El usuario aprueba el acceso en la página de AI_AUTHORIZE_URL, que crea un código de un solo uso (dura CODE_MS). Con
 * él, el cliente pide en AI_TOKEN_URL un token de acceso (dura ACCESS_MS) y uno de refresco, que da tokens nuevos y
 * deja de valer al usarse. Cada autorización dura como mucho GRANT_MS desde que se aprueba, y termina si se vuelve a
 * usar su código o uno de sus tokens de refresco ya usados.
 *
 * Hay un solo cliente, con el id y el secreto de AI_CLIENT_ID y AI_CLIENT_SECRET del .env (sin ellos, el conector
 * está desactivado), que vuelve a REDIRECT_URIS. Los códigos, las autorizaciones y los tokens se guardan en memoria,
 * con un tope por usuario y por autorización. Las autorizaciones se guardan también en la base de datos (@see AiGrant),
 * con el hash de sus tokens, y se cargan al arrancar el servidor; los códigos empiezan vacíos.
 */
import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import type { OAuthMetadata, OAuthProtectedResourceMetadata } from '@modelcontextprotocol/server'
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import { Logger } from '@server/core/Logger.server.mjs'
import { getGlobalDotEnvInstance } from '@server/utils/DotEnvManager.server.mjs'
import { AiGrant } from '@server/database/models/AiGrant.server.mjs'
import { AI_AUTHORIZE_URL, AI_GRANT_DAYS, AI_MCP_URL, AI_TOKEN_URL } from '@lib/api/AiApi.mjs'

/** La configuración del cliente, del .env. */
export interface AiSettings {
    clientId: string
    clientSecret: string
    // el origen público de la web (p. ej. https://www.example.com)
    origin: string
}

/** Una petición de autorización ya comprobada. */
export interface AuthorizeRequest {
    redirectUri: string
    codeChallenge: string
    // el estado que se devuelve al cliente (null: sin estado)
    state: string | null
    // el servidor MCP para el que se pide
    resource: string
}

/** Un código de autorización. */
interface AuthCode extends AuthorizeRequest {
    userId: number
    expiresAt: number
}

/** Una autorización aprobada, con el hash de sus tokens vigentes. */
interface Grant {
    userId: number
    resource: string
    expiresAt: number
    accessTokenHash: string
    accessExpiresAt: number
    refreshTokenHash: string
}

/** La respuesta del punto de los tokens. */
export interface TokenResponse {
    access_token: string
    token_type: 'Bearer'
    expires_in: number
    refresh_token: string
    scope: string
}

/** Un token de acceso válido. */
export interface AccessToken {
    userId: number
    resource: string
    expiresAt: number
}

export class AiAuth {
    /** Las urls a las que vuelve el cliente (Claude). */
    static readonly REDIRECT_URIS = ['https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback']

    /** El único permiso: usar el portal como el usuario que lo aprueba. */
    static readonly SCOPE = 'portal'

    /** Lo que dura un código de autorización. */
    static readonly CODE_MS = 5 * 60 * 1000

    /** Lo que dura un token de acceso. */
    static readonly ACCESS_MS = 60 * 60 * 1000

    /** Lo que dura como mucho una autorización. */
    static readonly GRANT_MS = AI_GRANT_DAYS * 24 * 60 * 60 * 1000

    /** La configuración del cliente (null: el conector está desactivado). */
    static settings: AiSettings | null = null

    /** Los códigos de autorización sin usar. */
    static readonly codes = new Map<string, AuthCode>()

    /** Las autorizaciones aprobadas, por su id. */
    static readonly grants = new Map<string, Grant>()

    /** El id de la autorización de cada token de acceso, por el hash del token. */
    static readonly accessTokens = new Map<string, string>()

    /** El id de la autorización de cada token de refresco, por el hash del token. */
    static readonly refreshTokens = new Map<string, string>()

    /** Los tokens de refresco ya usados, por su hash, con el id de su autorización. */
    static readonly usedRefreshTokens = new Map<string, string>()

    /** Las escrituras de las autorizaciones en la base de datos, una detrás de otra. */
    static saving: Promise<void> = Promise.resolve()

    /** Los códigos ya cambiados por tokens, con el id de su autorización, hasta que caducan. */
    static readonly usedCodes = new Map<string, { grantId: string, expiresAt: number }>()

    /** La longitud mínima del secreto del cliente. */
    static readonly MIN_SECRET_LENGTH = 32

    /** Los códigos sin usar que guarda como mucho cada usuario; al pasarse, se quitan los más antiguos. */
    static readonly MAX_CODES_PER_USER = 10

    /** Las autorizaciones que tiene como mucho cada usuario; al pasarse, se terminan las más antiguas. */
    static readonly MAX_GRANTS_PER_USER = 10

    /** Los tokens de refresco usados que se guardan de cada autorización; al pasarse, se quitan los más antiguos. */
    static readonly MAX_USED_REFRESH_TOKENS = 50

    /**
     * Carga la configuración del cliente del .env y las autorizaciones de la base de datos; se llama una vez al
     * arrancar el servidor. Sin id o con un secreto de menos de MIN_SECRET_LENGTH caracteres, el conector queda
     * desactivado. El origen público es el de la web (www. + SERVER_HOSTNAME, por HTTPS).
     */
    static async init() {
        await AiAuth.load()
        let dotenv = await getGlobalDotEnvInstance()
        let clientId = await dotenv.getVar('AI_CLIENT_ID') ?? ''
        let clientSecret = await dotenv.getVar('AI_CLIENT_SECRET') ?? ''
        AiAuth.settings = null
        if (clientId === '' || clientSecret === '') {
            Logger.info('Conector de la IA desactivado: faltan AI_CLIENT_ID y AI_CLIENT_SECRET')
            return
        }
        if (clientSecret.length < AiAuth.MIN_SECRET_LENGTH) {
            Logger.warn(`Conector de la IA desactivado: AI_CLIENT_SECRET tiene menos de ${AiAuth.MIN_SECRET_LENGTH} caracteres`)
            return
        }

        let hostname = `www.${(await dotenv.getString('SERVER_HOSTNAME')).toLowerCase()}`
        let httpsPort = await dotenv.getInt('HTTPS_SERVER_PORT')
        let origin = `https://${hostname}${httpsPort === 443 ? '' : `:${httpsPort}`}`
        AiAuth.settings = { clientId, clientSecret, origin }
        Logger.info(`Conector de la IA activado en ${origin}${AI_MCP_URL}`)
    }

    /**
     * Carga en memoria las autorizaciones vigentes de la base de datos, de la más antigua a la más nueva, y borra las
     * caducadas
     */
    static async load() {
        AiAuth.grants.clear()
        AiAuth.accessTokens.clear()
        AiAuth.refreshTokens.clear()
        AiAuth.usedRefreshTokens.clear()
        let now = Date.now()
        for (const row of await AiGrant.findAll({ order: [['createdAt', 'ASC']] })) {
            if (row.expiresAt.getTime() <= now) {
                await row.destroy()
                continue
            }
            AiAuth.grants.set(row.grantId, {
                userId: row.userId,
                resource: row.resource,
                expiresAt: row.expiresAt.getTime(),
                accessTokenHash: row.accessTokenHash,
                accessExpiresAt: row.accessExpiresAt.getTime(),
                refreshTokenHash: row.refreshTokenHash,
            })
            AiAuth.accessTokens.set(row.accessTokenHash, row.grantId)
            AiAuth.refreshTokens.set(row.refreshTokenHash, row.grantId)
            for (const hash of JSON.parse(row.usedRefreshTokenHashes) as string[]) {
                AiAuth.usedRefreshTokens.set(hash, row.grantId)
            }
        }
    }

    /**
     * Añade una escritura de las autorizaciones a la cola de la base de datos; si falla, queda en el registro de
     * errores
     *
     * @param task - La escritura
     */
    static persist(task: () => Promise<unknown>) {
        AiAuth.saving = AiAuth.saving.then(async () => {
            try {
                await task()
            } catch (error) {
                Logger.logError(error instanceof Error ? error : new Error(String(error)))
            }
        })
    }

    /**
     * Guarda una autorización en la base de datos, con los hashes de sus tokens de refresco ya usados
     *
     * @param id - El id de la autorización
     * @param grant - La autorización
     */
    static saveGrant(id: string, grant: Grant) {
        let used = [...AiAuth.usedRefreshTokens].filter(([, grantId]) => grantId === id).map(([hash]) => hash)
        let row = {
            grantId: id,
            userId: grant.userId,
            resource: grant.resource,
            expiresAt: new Date(grant.expiresAt),
            accessTokenHash: grant.accessTokenHash,
            accessExpiresAt: new Date(grant.accessExpiresAt),
            refreshTokenHash: grant.refreshTokenHash,
            usedRefreshTokenHashes: JSON.stringify(used),
        }
        AiAuth.persist(async () => {
            let [updated] = await AiGrant.update(row, { where: { grantId: id } })
            if (updated === 0) {
                await AiGrant.create(row)
            }
        })
    }

    /**
     * El hash SHA-256 de un token, en hexadecimal
     *
     * @param token - El token
     */
    static hash(token: string): string {
        return createHash('sha256').update(token).digest('hex')
    }

    /**
     * El origen público de la web (p. ej. https://www.example.com)
     */
    static origin(): string {
        return AiAuth.settings?.origin ?? ''
    }

    /**
     * Si la cabecera Origin de una petición, cuando la lleva, es la de la web
     *
     * @param request - La petición
     */
    static sameOrigin(request: HttpRequest): boolean {
        let origin = request.req.headers.origin
        return origin === undefined || origin === AiAuth.origin()
    }

    /**
     * Si el conector está activado
     */
    static enabled(): boolean {
        return AiAuth.settings !== null
    }

    /**
     * Los metadatos del servidor de autorización (RFC 8414)
     *
     * @param origin - El origen público de la web
     */
    static serverMetadata(origin: string): OAuthMetadata {
        return {
            issuer: origin,
            authorization_endpoint: `${origin}${AI_AUTHORIZE_URL}`,
            token_endpoint: `${origin}${AI_TOKEN_URL}`,
            response_types_supported: ['code'],
            grant_types_supported: ['authorization_code', 'refresh_token'],
            code_challenge_methods_supported: ['S256'],
            token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
            scopes_supported: [AiAuth.SCOPE],
        }
    }

    /**
     * Los metadatos del servidor MCP como recurso protegido (RFC 9728)
     *
     * @param origin - El origen público de la web
     */
    static resourceMetadata(origin: string): OAuthProtectedResourceMetadata {
        return {
            resource: `${origin}${AI_MCP_URL}`,
            authorization_servers: [origin],
            scopes_supported: [AiAuth.SCOPE],
            bearer_methods_supported: ['header'],
            resource_name: 'Epistemai',
        }
    }

    /**
     * Si dos urls de recurso son la misma, sin contar una barra final
     *
     * @param a - Una url
     * @param b - La otra
     */
    static sameResource(a: string, b: string): boolean {
        return a.replace(/\/$/, '') === b.replace(/\/$/, '')
    }

    /**
     * Comprueba una petición de autorización (la query de AI_AUTHORIZE_URL)
     *
     * @param query - Los parámetros de la petición
     * @param mcpUrl - La url pública del servidor MCP
     * @returns La petición, o null si no es válida
     */
    static checkAuthorize(query: Record<string, unknown>, mcpUrl: string): AuthorizeRequest | null {
        let param = (name: string) => typeof query[name] === 'string' ? query[name] : null
        let redirectUri = param('redirect_uri')
        let codeChallenge = param('code_challenge')
        let state = param('state')
        let resource = param('resource') ?? mcpUrl
        let valid = AiAuth.settings !== null
            && param('response_type') === 'code'
            && param('client_id') === AiAuth.settings.clientId
            && redirectUri !== null && AiAuth.REDIRECT_URIS.includes(redirectUri)
            && param('code_challenge_method') === 'S256'
            && codeChallenge !== null && /^[\w.~-]{43,128}$/.test(codeChallenge)
            && (state === null || state.length <= 1000)
            && AiAuth.sameResource(resource, mcpUrl)
        if (!valid) {
            return null
        }
        return { redirectUri: redirectUri!, codeChallenge: codeChallenge!, state, resource: mcpUrl }
    }

    /**
     * La url a la que vuelve el cliente con la respuesta del usuario
     *
     * @param request - La petición de autorización
     * @param params - Lo que se le responde
     */
    static callbackUrl(request: AuthorizeRequest, params: Record<string, string>): string {
        let url = new URL(request.redirectUri)
        for (const [name, value] of Object.entries(params)) {
            url.searchParams.set(name, value)
        }
        if (request.state !== null) {
            url.searchParams.set('state', request.state)
        }
        return url.toString()
    }

    /**
     * Aprueba una petición de autorización: crea su código
     *
     * @param request - La petición de autorización
     * @param userId - El usuario que la aprueba
     * @returns La url a la que vuelve el cliente, con el código
     */
    static approve(request: AuthorizeRequest, userId: number): string {
        AiAuth.cleanup()
        for (const old of AiAuth.oldest(AiAuth.codes, entry => entry.userId === userId, AiAuth.MAX_CODES_PER_USER - 1)) {
            AiAuth.codes.delete(old)
        }
        let code = AiAuth.newToken()
        AiAuth.codes.set(code, { ...request, userId, expiresAt: Date.now() + AiAuth.CODE_MS })
        return AiAuth.callbackUrl(request, { code })
    }

    /**
     * Deniega una petición de autorización
     *
     * @param request - La petición de autorización
     * @returns La url a la que vuelve el cliente, con el error
     */
    static deny(request: AuthorizeRequest): string {
        return AiAuth.callbackUrl(request, { error: 'access_denied' })
    }

    /**
     * Si el id y el secreto son los del cliente
     *
     * @param clientId - El id
     * @param clientSecret - El secreto
     */
    static checkClient(clientId: string, clientSecret: string): boolean {
        let settings = AiAuth.settings
        if (settings === null) {
            return false
        }
        // las dos comprobaciones siempre, en el mismo tiempo
        let validId = AiAuth.sameSecret(clientId, settings.clientId)
        let validSecret = AiAuth.sameSecret(clientSecret, settings.clientSecret)
        return validId && validSecret
    }

    /**
     * Compara dos textos en un tiempo que no depende de dónde difieren
     *
     * @param a - Un texto
     * @param b - El otro
     */
    static sameSecret(a: string, b: string): boolean {
        let digest = (value: string) => createHash('sha256').update(value).digest()
        return timingSafeEqual(digest(a), digest(b))
    }

    /**
     * Cambia un código de autorización por los tokens de una autorización nueva. Un código que ya se cambió termina la
     * autorización que dio.
     *
     * @param code - El código
     * @param redirectUri - La url de vuelta con la que se pidió
     * @param codeVerifier - El secreto del que sale el code_challenge (PKCE)
     * @param resource - El servidor MCP para el que se piden (null: el del código)
     * @returns Los tokens, o null si el código no vale
     */
    static exchangeCode(code: string, redirectUri: string, codeVerifier: string, resource: string | null): TokenResponse | null {
        AiAuth.cleanup()
        let used = AiAuth.usedCodes.get(code)
        if (used !== undefined) {
            AiAuth.endGrant(used.grantId)
            return null
        }
        let entry = AiAuth.codes.get(code)
        AiAuth.codes.delete(code)
        let challenge = createHash('sha256').update(codeVerifier).digest('base64url')
        let valid = entry !== undefined
            && entry.redirectUri === redirectUri
            && /^[\w.~-]{43,128}$/.test(codeVerifier)
            && AiAuth.sameSecret(challenge, entry.codeChallenge)
            && (resource === null || AiAuth.sameResource(resource, entry.resource))
        if (!valid) {
            return null
        }

        for (const old of AiAuth.oldest(AiAuth.grants, grant => grant.userId === entry!.userId, AiAuth.MAX_GRANTS_PER_USER - 1)) {
            AiAuth.endGrant(old)
        }
        let id = AiAuth.newToken()
        let grant: Grant = {
            userId: entry!.userId,
            resource: entry!.resource,
            expiresAt: Date.now() + AiAuth.GRANT_MS,
            accessTokenHash: '',
            accessExpiresAt: 0,
            refreshTokenHash: '',
        }
        AiAuth.grants.set(id, grant)
        AiAuth.usedCodes.set(code, { grantId: id, expiresAt: entry!.expiresAt })
        return AiAuth.issue(id, grant)
    }

    /**
     * Cambia un token de refresco por tokens nuevos de la misma autorización. Un token de refresco que ya se usó
     * termina su autorización.
     *
     * @param refreshToken - El token de refresco
     * @param resource - El servidor MCP para el que se piden (null: el de la autorización)
     * @returns Los tokens, o null si el token no vale o la autorización ha caducado
     */
    static refresh(refreshToken: string, resource: string | null): TokenResponse | null {
        let hash = AiAuth.hash(refreshToken)
        let usedBy = AiAuth.usedRefreshTokens.get(hash)
        if (usedBy !== undefined) {
            AiAuth.endGrant(usedBy)
            return null
        }
        let id = AiAuth.refreshTokens.get(hash)
        let grant = id === undefined ? undefined : AiAuth.grants.get(id)
        if (grant === undefined) {
            return null
        }
        if (grant.expiresAt <= Date.now()) {
            AiAuth.endGrant(id!)
            return null
        }
        if (resource !== null && !AiAuth.sameResource(resource, grant.resource)) {
            return null
        }
        return AiAuth.issue(id!, grant)
    }

    /**
     * Da tokens nuevos a una autorización y la guarda en la base de datos; los anteriores dejan de valer
     *
     * @param id - El id de la autorización
     * @param grant - La autorización
     */
    static issue(id: string, grant: Grant): TokenResponse {
        AiAuth.accessTokens.delete(grant.accessTokenHash)
        AiAuth.refreshTokens.delete(grant.refreshTokenHash)
        if (grant.refreshTokenHash !== '') {
            AiAuth.usedRefreshTokens.set(grant.refreshTokenHash, id)
            for (const old of AiAuth.oldest(AiAuth.usedRefreshTokens, grantId => grantId === id, AiAuth.MAX_USED_REFRESH_TOKENS)) {
                AiAuth.usedRefreshTokens.delete(old)
            }
        }

        let now = Date.now()
        let accessToken = AiAuth.newToken()
        let refreshToken = AiAuth.newToken()
        grant.accessTokenHash = AiAuth.hash(accessToken)
        grant.refreshTokenHash = AiAuth.hash(refreshToken)
        grant.accessExpiresAt = Math.min(now + AiAuth.ACCESS_MS, grant.expiresAt)
        AiAuth.accessTokens.set(grant.accessTokenHash, id)
        AiAuth.refreshTokens.set(grant.refreshTokenHash, id)
        AiAuth.saveGrant(id, grant)
        return {
            access_token: accessToken,
            token_type: 'Bearer',
            expires_in: Math.floor((grant.accessExpiresAt - now) / 1000),
            refresh_token: refreshToken,
            scope: AiAuth.SCOPE,
        }
    }

    /**
     * Comprueba un token de acceso
     *
     * @param token - El token
     * @returns Su usuario, su recurso y cuándo caduca, o null si no vale
     */
    static verify(token: string): AccessToken | null {
        let hash = AiAuth.hash(token)
        let id = AiAuth.accessTokens.get(hash)
        let grant = id === undefined ? undefined : AiAuth.grants.get(id)
        if (grant === undefined || grant.accessTokenHash !== hash || grant.accessExpiresAt <= Date.now()) {
            return null
        }
        return { userId: grant.userId, resource: grant.resource, expiresAt: grant.accessExpiresAt }
    }

    /**
     * Termina una autorización: sus tokens dejan de valer y se borra de la base de datos
     *
     * @param id - El id de la autorización
     */
    static endGrant(id: string) {
        let grant = AiAuth.grants.get(id)
        if (grant !== undefined) {
            AiAuth.accessTokens.delete(grant.accessTokenHash)
            AiAuth.refreshTokens.delete(grant.refreshTokenHash)
            AiAuth.grants.delete(id)
            AiAuth.persist(() => AiGrant.destroy({ where: { grantId: id } }))
        }
        for (const [token, grantId] of AiAuth.usedRefreshTokens) {
            if (grantId === id) {
                AiAuth.usedRefreshTokens.delete(token)
            }
        }
    }

    /**
     * Termina todas las autorizaciones de un usuario
     *
     * @param userId - El id del usuario
     */
    static endUserGrants(userId: number) {
        for (const [id, grant] of AiAuth.grants) {
            if (grant.userId === userId) {
                AiAuth.endGrant(id)
            }
        }
    }

    /**
     * Quita los códigos (sin usar y usados) y las autorizaciones caducados
     */
    static cleanup() {
        let now = Date.now()
        for (const [code, entry] of AiAuth.codes) {
            if (entry.expiresAt <= now) {
                AiAuth.codes.delete(code)
            }
        }
        for (const [code, used] of AiAuth.usedCodes) {
            if (used.expiresAt <= now) {
                AiAuth.usedCodes.delete(code)
            }
        }
        for (const [id, grant] of AiAuth.grants) {
            if (grant.expiresAt <= now) {
                AiAuth.endGrant(id)
            }
        }
    }

    /**
     * Las claves de las entradas más antiguas que cumplen una condición, las que sobran para dejar solo `keep`
     *
     * @param map - El mapa, en el orden en que se añadieron sus entradas
     * @param match - La condición
     * @param keep - Cuántas de las que la cumplen se quedan (las más nuevas)
     */
    static oldest<T>(map: Map<string, T>, match: (value: T) => boolean, keep: number): string[] {
        let keys = [...map].filter(([, value]) => match(value)).map(([key]) => key)
        return keys.slice(0, Math.max(0, keys.length - keep))
    }

    /**
     * Un token aleatorio nuevo
     */
    static newToken(): string {
        return randomBytes(32).toString('base64url')
    }
}
