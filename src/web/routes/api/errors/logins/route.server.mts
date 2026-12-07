/**
 * Controlador de LOGIN_ATTEMPTS_API_URL (@see /src/lib/api/LoginAttemptsApi.mts): los intentos fallidos de entrar al
 * portal, solo para los admins. Da los fallos de los últimos CHART_DAYS días y los bloqueos de las IP, primero los que
 * no están vistos (GET), y marca un bloqueo como visto o sin ver (PATCH).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { LoginBlock } from '@server/database/models/LoginBlock.server.mjs'
import { LoginDay } from '@server/database/models/LoginDay.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import {
    CHART_DAYS,
    MAX_SHOWN_BLOCKS,
    type GETLoginAttemptsType,
    type PATCHLoginAttemptsType,
} from '@lib/api/LoginAttemptsApi.mjs'

export class LoginAttemptsController extends ApiController {
    static override readonly requiresAdmin = true

    /**
     * Los fallos de cada día, los bloqueos, cuántos hay y cuántos sin ver
     */
    override async GET(): Promise<ControllerResponse> {
        let blocks = await LoginBlock.latest(MAX_SHOWN_BLOCKS)
        return this.json(200, {
            days: await LoginDay.lastDays(CHART_DAYS),
            blocks: blocks.map(block => block.toJson()),
            total: await LoginBlock.count(),
            unseen: await LoginBlock.unseenCount(),
        } satisfies GETLoginAttemptsType.server)
    }

    /**
     * Marca un bloqueo como visto (con la fecha de ahora, o la que ya tenía) o sin ver
     */
    override async PATCH(): Promise<ControllerResponse> {
        let body = this.request.body
        if (!isObject(body) || typeof body.seen !== 'boolean') {
            return this.message(400, 'Los datos no son válidos')
        }
        let block = await ApiController.findById(LoginBlock, this.bodyId())
        if (block === null) {
            return this.message(404, 'El bloqueo no existe')
        }
        await block.update({ seenAt: body.seen ? block.seenAt ?? new Date() : null })
        return this.json(200, {
            block: block.toJson(),
            unseen: await LoginBlock.unseenCount(),
        } satisfies PATCHLoginAttemptsType.server)
    }
}
