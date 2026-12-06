/**
 * Controlador de AI_AUTHORIZE_API_URL (@see /src/lib/api/AiApi.mts): la API de la página en la que el usuario aprueba
 * el acceso de la IA. Con la petición de autorización en la query, comprueba que es válida y dice quién tiene la sesión
 * iniciada (GET), y la aprueba o la deniega con la sesión de ese usuario (POST), que queda en el registro de la IA.
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { AiAuth, type AuthorizeRequest } from '@server/ai/AiAuth.server.mjs'
import { AiLog } from '@server/ai/AiLog.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { AI_MCP_URL, type GETAiAuthorizeType, type POSTAiAuthorizeType } from '@lib/api/AiApi.mjs'

export class AiAuthorizeController extends ApiController {
    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.settings !== null
    }

    /**
     * La petición de autorización de la query
     *
     * @returns La petición, o null si no es válida
     */
    authorizeRequest(): AuthorizeRequest | null {
        return AiAuth.checkAuthorize(this.request.req.query, `${AiAuth.origin()}${AI_MCP_URL}`)
    }

    /**
     * Comprueba la petición y dice quién la aprobaría
     */
    override async GET(): Promise<ControllerResponse> {
        if (this.authorizeRequest() === null) {
            return this.message(400, 'La petición de acceso no es válida. Vuelve a conectar el conector desde Claude.')
        }
        return this.json(200, { username: this.request.user?.username ?? null } satisfies GETAiAuthorizeType.server)
    }

    /**
     * Aprueba o deniega la petición
     */
    override async POST(): Promise<ControllerResponse> {
        let user = this.request.user
        if (user === null) {
            return this.message(401, 'Inicia sesión para continuar')
        }
        let authorize = this.authorizeRequest()
        if (authorize === null) {
            return this.message(400, 'La petición de acceso no es válida. Vuelve a conectar el conector desde Claude.')
        }
        let body = this.request.body
        if (!isObject(body) || typeof body.allow !== 'boolean') {
            return this.message(400, 'Los datos no son válidos')
        }

        await AiLog.add({ event: body.allow ? 'authorized' : 'denied', userId: user.id, username: user.username })
        let url = body.allow ? AiAuth.approve(authorize, user.id) : AiAuth.deny(authorize)
        return this.json(200, { url } satisfies POSTAiAuthorizeType.server)
    }
}
