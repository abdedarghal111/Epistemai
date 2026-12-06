/**
 * Controlador de ERRORS_API_URL (@see /src/lib/api/ErrorsApi.mts): el registro de errores del servidor, solo para los
 * admins. Lista los errores, primero los que no están vistos (GET), y marca uno como visto o sin ver (PATCH).
 */
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { ErrorLog } from '@server/database/models/ErrorLog.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { MAX_SHOWN_ERRORS, type GETErrorsType, type PATCHErrorsType } from '@lib/api/ErrorsApi.mjs'

export class ErrorsController extends ApiController {
    static override readonly requiresAdmin = true

    /**
     * Los errores, cuántos hay y cuántos sin ver
     */
    override async GET(): Promise<ControllerResponse> {
        let errors = await ErrorLog.latest(MAX_SHOWN_ERRORS)
        return this.json(200, {
            errors: errors.map(error => error.toJson()),
            total: await ErrorLog.count(),
            unseen: await ErrorLog.unseenCount(),
        } satisfies GETErrorsType.server)
    }

    /**
     * Marca un error como visto (con la fecha de ahora, o la que ya tenía) o sin ver
     */
    override async PATCH(): Promise<ControllerResponse> {
        let body = this.request.body
        if (!isObject(body) || typeof body.seen !== 'boolean') {
            return this.message(400, 'Los datos no son válidos')
        }
        let error = await ApiController.findById(ErrorLog, this.bodyId())
        if (error === null) {
            return this.message(404, 'El error no existe')
        }
        await error.update({ seenAt: body.seen ? error.seenAt ?? new Date() : null })
        return this.json(200, {
            error: error.toJson(),
            unseen: await ErrorLog.unseenCount(),
        } satisfies PATCHErrorsType.server)
    }
}
