/**
 * Controlador de AI_SERVER_METADATA_URL (@see /src/lib/api/AiApi.mts), en /.well-known/oauth-authorization-server/…:
 * los metadatos del servidor de autorización del conector de la IA (RFC 8414), con los que el cliente encuentra la
 * página de aprobar y el punto de los tokens (GET).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'

export class AiServerMetadataController extends ApiController {
    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.enabled()
    }

    /**
     * Los metadatos
     */
    override async GET(): Promise<ControllerResponse> {
        return this.json(200, AiAuth.serverMetadata(AiAuth.origin()))
    }
}
