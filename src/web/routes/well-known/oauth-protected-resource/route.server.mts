/**
 * Controlador de AI_RESOURCE_METADATA_URL (@see /src/lib/api/AiApi.mts), en /.well-known/oauth-protected-resource/…:
 * los metadatos del servidor MCP como recurso protegido (RFC 9728), con los que el cliente encuentra su servidor de
 * autorización (GET).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'

export class AiResourceMetadataController extends ApiController {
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
        return this.json(200, AiAuth.resourceMetadata(AiAuth.origin()))
    }
}
