/**
 * Controlador de la página en la que el usuario aprueba el acceso de la IA (AI_AUTHORIZE_URL, @see
 * /src/lib/api/AiApi.mts). Se sirve sin sesión, con el conector activado: la propia página pide iniciarla.
 */
import { PageController } from '@server/http/PageController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'

export class AiAuthorizePage extends PageController {
    static override readonly requiresSession = false
    static override readonly view = 'oauth'

    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.settings !== null
    }
}
