/**
 * Controlador de AI_TOKEN_URL (@see /src/lib/api/AiApi.mts): el punto de los tokens del conector de la IA (POST, como
 * formulario). Cambia un código de autorización (authorization_code, con PKCE) o un token de refresco (refresh_token)
 * por tokens nuevos (@see AiAuth). El cliente se identifica con su id y su secreto, en la cabecera Authorization
 * (Basic) o en el cuerpo. Los errores siguen OAuth 2.1 ({ error, error_description }).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { isObject } from '@lib/Fields.mjs'

export class AiTokenController extends ApiController {
    static override readonly formBody = true

    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.enabled()
    }

    /**
     * El id y el secreto del cliente: de la cabecera Authorization (Basic) o, si no está, del cuerpo
     *
     * @param body - El cuerpo de la petición
     * @returns El id y el secreto, o null si faltan
     */
    client(body: Record<string, unknown>): { id: string, secret: string } | null {
        let header = this.request.req.headers.authorization
        if (typeof header === 'string' && header.startsWith('Basic ')) {
            let credentials = Buffer.from(header.slice(6), 'base64').toString('utf-8')
            let colon = credentials.indexOf(':')
            if (colon === -1) {
                return null
            }
            try {
                return { id: decodeURIComponent(credentials.slice(0, colon)), secret: decodeURIComponent(credentials.slice(colon + 1)) }
            } catch {
                return null
            }
        }
        if (typeof body.client_id === 'string' && typeof body.client_secret === 'string') {
            return { id: body.client_id, secret: body.client_secret }
        }
        return null
    }

    /**
     * Un error de OAuth
     *
     * @param status - El estado HTTP
     * @param error - El código del error
     */
    error(status: number, error: string): ControllerResponse {
        return this.json(status, { error })
    }

    /**
     * Da los tokens
     */
    override async POST(): Promise<ControllerResponse> {
        let body = isObject(this.request.body) ? this.request.body : {}
        let text = (name: string) => typeof body[name] === 'string' ? body[name] : null

        let client = this.client(body)
        if (client === null || !AiAuth.checkClient(client.id, client.secret)) {
            return this.error(401, 'invalid_client')
        }

        let tokens
        switch (text('grant_type')) {
            case 'authorization_code': {
                let code = text('code')
                let redirectUri = text('redirect_uri')
                let codeVerifier = text('code_verifier')
                if (code === null || redirectUri === null || codeVerifier === null) {
                    return this.error(400, 'invalid_request')
                }
                tokens = AiAuth.exchangeCode(code, redirectUri, codeVerifier, text('resource'))
                break
            }
            case 'refresh_token': {
                let refreshToken = text('refresh_token')
                if (refreshToken === null) {
                    return this.error(400, 'invalid_request')
                }
                tokens = AiAuth.refresh(refreshToken, text('resource'))
                break
            }
            default:
                return this.error(400, 'unsupported_grant_type')
        }

        if (tokens === null) {
            return this.error(400, 'invalid_grant')
        }
        return this.json(200, tokens)
    }
}
