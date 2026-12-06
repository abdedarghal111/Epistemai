/**
 * Controlador de la página de la cola de las propuestas de la IA (AI_PROPOSAL_URL, @see
 * /src/lib/api/AiApi.mts). Se sirve sin sesión, con el conector activado: la propia página pide iniciarla.
 */
import { PageController } from '@server/http/PageController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'

export class AiProposalPage extends PageController {
    static override readonly requiresSession = false
    static override readonly view = 'proposal'

    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.settings !== null
    }
}
