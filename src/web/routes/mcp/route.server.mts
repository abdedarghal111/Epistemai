/**
 * Controlador de AI_MCP_URL (@see /src/lib/api/AiApi.mts): el servidor MCP del conector de la IA. Comprueba el token
 * de acceso de la cabecera Authorization (Bearer, @see AiAuth) y pasa la petición al manejador MCP con el usuario del
 * token (@see AiTools); sin token válido, responde 401 con el reto que lleva a los metadatos de la autorización. Una
 * petición con la cabecera Origin de otra web recibe 403.
 */
import { Readable } from 'stream'
import type { ReadableStream } from 'stream/web'
import { bearerAuthChallengeResponse, OAuthError, OAuthErrorCode, verifyBearerToken, type AuthInfo } from '@modelcontextprotocol/server'
import { Controller, type ControllerResponse } from '@server/http/Controller.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AI_MCP_HANDLER } from '@server/ai/AiTools.server.mjs'
import { User } from '@server/database/models/User.server.mjs'
import { AI_MCP_URL, AI_RESOURCE_METADATA_URL } from '@lib/api/AiApi.mjs'

export class AiMcpController extends Controller {
    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.enabled()
    }

    /**
     * Atiende un GET del protocolo MCP
     */
    override async GET(): Promise<ControllerResponse> {
        return this.serve()
    }

    /**
     * Atiende un POST del protocolo MCP
     */
    override async POST(): Promise<ControllerResponse> {
        return this.serve()
    }

    /**
     * Atiende un DELETE del protocolo MCP
     */
    override async DELETE(): Promise<ControllerResponse> {
        return this.serve()
    }

    /**
     * Comprueba un token de acceso: el usuario del token, en extra.user
     *
     * @param token - El token
     * @throws OAuthError si el token no vale o su usuario ya no existe
     */
    static async verifyAccessToken(token: string): Promise<AuthInfo> {
        let access = AiAuth.verify(token)
        let user = access === null ? null : await User.findByPk(access.userId)
        if (access === null || user === null) {
            throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid token')
        }
        return {
            token,
            clientId: AiAuth.settings?.clientId ?? '',
            scopes: [AiAuth.SCOPE],
            expiresAt: Math.floor(access.expiresAt / 1000),
            resource: new URL(access.resource),
            extra: { user },
        }
    }

    /**
     * Atiende la petición MCP
     */
    async serve(): Promise<ControllerResponse> {
        if (!AiAuth.sameOrigin(this.request)) {
            this.request.res.status(403).json({ message: 'Origen no permitido' })
            return { kind: 'sent' }
        }

        let origin = AiAuth.origin()
        let resourceMetadataUrl = `${origin}${AI_RESOURCE_METADATA_URL}`
        let req = this.request.req

        let authInfo: AuthInfo
        try {
            authInfo = await verifyBearerToken(req.headers.authorization, {
                verifier: { verifyAccessToken: AiMcpController.verifyAccessToken },
                expectedResource: new URL(`${origin}${AI_MCP_URL}`),
                requiredScopes: [AiAuth.SCOPE],
                resourceMetadataUrl,
            })
        } catch (error) {
            return this.send(bearerAuthChallengeResponse(error, { resourceMetadataUrl }))
        }

        let headers = new Headers()
        for (const [name, value] of Object.entries(req.headers)) {
            for (const item of Array.isArray(value) ? value : [value]) {
                if (item !== undefined) {
                    headers.append(name, item)
                }
            }
        }
        let request = new Request(`${origin}${req.originalUrl}`, { method: req.method, headers })
        return this.send(await AI_MCP_HANDLER.fetch(request, { authInfo, parsedBody: this.request.body }))
    }

    /**
     * Envía una respuesta web estándar por la respuesta de express, con su cuerpo según va llegando (JSON o SSE)
     *
     * @param response - La respuesta
     */
    send(response: Response): ControllerResponse {
        let res = this.request.res
        res.status(response.status)
        response.headers.forEach((value, name) => {
            res.setHeader(name, value)
        })
        res.setHeader('Cache-Control', 'no-store')
        if (response.body === null) {
            res.end()
        } else {
            Readable.fromWeb(response.body as ReadableStream).pipe(res)
        }
        return { kind: 'sent' }
    }
}
