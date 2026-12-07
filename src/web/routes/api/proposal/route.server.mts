/**
 * Controlador de AI_PROPOSAL_API_URL (@see /src/lib/api/AiApi.mts): la API de la cola de las propuestas de la IA (@see
 * AiProposals). Dice quién tiene la sesión iniciada y, solo a un rol que puede cambiar, lo que hace cada propuesta sin
 * responder con los datos de ahora, con la huella de sus cambios (GET); responde varias en orden, y para en la primera
 * que no se puede: rechaza, o acepta y hace el cambio en nombre del usuario de la sesión solo si los cambios siguen
 * siendo los que vio (POST), solo con un rol que puede cambiar (@see canEdit). Cada respuesta queda en el registro de
 * la IA.
 */
import { createHash } from 'crypto'
import { ApiController, type ControllerResponse } from '@server/http/ApiController.server.mjs'
import { AiAuth } from '@server/ai/AiAuth.server.mjs'
import { AiLog } from '@server/ai/AiLog.server.mjs'
import { AiProposals, type AiProposal } from '@server/ai/AiProposals.server.mjs'
import { applyProposal, findTool } from '@server/ai/AiTools.server.mjs'
import { errorMessage } from '@server/ai/tools/AiTool.server.mjs'
import type { User } from '@server/database/models/User.server.mjs'
import { isObject } from '@lib/Fields.mjs'
import { MAX_PROPOSAL_ANSWERS, type AiProposalSummary, type GETAiProposalType, type POSTAiProposalType } from '@lib/api/AiApi.mjs'
import { canEdit } from '@lib/api/AccountApi.mjs'

/** El mensaje de una propuesta que no se encuentra. */
const NOT_FOUND = 'La propuesta no existe, ha caducado o ya se ha respondido. Pide a Claude que la vuelva a hacer.'

/** Una respuesta a una propuesta, ya comprobada. */
type Answer = POSTAiProposalType.client['answers'][number]

/** Lo que pasa al responder una propuesta: si se ha hecho, o el código y el mensaje de por qué no. */
type AnswerResult = { ok: true } | { ok: false, status: number, message: string, title: string }

export class AiProposalController extends ApiController {
    /**
     * Solo con el conector activado
     */
    override async allowed(): Promise<boolean> {
        return AiAuth.settings !== null
    }

    /**
     * La huella de lo que aprueba el usuario de un resumen: sus cambios y si borra algo
     *
     * @param summary - El resumen
     */
    static hash(summary: AiProposalSummary): string {
        return createHash('sha256').update(JSON.stringify([summary.changes, summary.danger])).digest('base64url')
    }

    /**
     * El resumen de una propuesta con los datos de ahora
     *
     * @param proposal - La propuesta
     * @param user - El usuario de la sesión
     * @returns El resumen, o el mensaje de por qué ya no se puede hacer
     */
    static async summary(proposal: AiProposal, user: User): Promise<AiProposalSummary | { error: string }> {
        try {
            return await findTool(proposal.tool)!.describe!(user, proposal.args)
        } catch (error) {
            return { error: `Ya no se puede hacer: ${errorMessage(error)}` }
        }
    }

    /**
     * Quién tiene la sesión y la cola de las propuestas (vacía para un rol que no puede cambiar)
     */
    override async GET(): Promise<ControllerResponse> {
        let user = this.request.user
        if (user === null) {
            return this.json(200, { username: null, proposals: null } satisfies GETAiProposalType.server)
        }
        let proposals: GETAiProposalType.server['proposals'] = []
        if (!canEdit(user.role)) {
            return this.json(200, { username: user.username, proposals } satisfies GETAiProposalType.server)
        }
        for (const [id, proposal] of AiProposals.pending()) {
            let summary = await AiProposalController.summary(proposal, user)
            let error = 'error' in summary ? summary.error : ''
            let shown = 'error' in summary ? null : summary
            proposals.push({
                id,
                title: proposal.title,
                proposer: proposal.username,
                mine: proposal.userId === user.id,
                expiresAt: new Date(proposal.expiresAt).toISOString(),
                summary: shown,
                hash: shown === null ? '' : AiProposalController.hash(shown),
                error,
            })
        }
        return this.json(200, { username: user.username, proposals } satisfies GETAiProposalType.server)
    }

    /**
     * Responde las propuestas en orden, hasta la primera que no se puede
     */
    override async POST(): Promise<ControllerResponse> {
        let user = this.request.user
        if (user === null) {
            return this.message(401, 'Inicia sesión para continuar')
        }
        if (!canEdit(user.role)) {
            return this.message(403, 'Tu rol solo permite consultar')
        }
        let body = this.request.body
        let answers = isObject(body) && Array.isArray(body.answers) ? body.answers as unknown[] : null
        let valid = (answer: unknown) => isObject(answer) && typeof answer.id === 'string' && typeof answer.accept === 'boolean'
            && (!answer.accept || typeof answer.hash === 'string')
        if (answers === null || answers.length === 0 || answers.length > MAX_PROPOSAL_ANSWERS || !answers.every(valid)) {
            return this.message(400, 'Los datos no son válidos')
        }

        let accepted = 0
        let rejected = 0
        for (const answer of answers as Answer[]) {
            let result = await AiProposalController.answer(answer, user)
            if (!result.ok) {
                let done = accepted + rejected
                let message = answers.length === 1 ? result.message : `${done === 0 ? '' : `Se han respondido las ${done} anteriores. `}${result.title === '' ? '' : `«${result.title}»: `}${result.message}`
                return this.message(result.status, message)
            }
            if (answer.accept) {
                accepted++
            } else {
                rejected++
            }
        }
        let message = answers.length > 1
            ? `Hecho: ${accepted} aceptadas y ${rejected} rechazadas`
            : accepted === 1 ? 'Hecho: el cambio ya está en el portal' : 'Propuesta rechazada: no se ha cambiado nada'
        return this.json(200, { message } satisfies POSTAiProposalType.server)
    }

    /**
     * Responde una propuesta en nombre del usuario de la sesión y apunta cómo ha acabado
     *
     * @param answer - La respuesta
     * @param user - El usuario de la sesión
     */
    static async answer(answer: Answer, user: User): Promise<AnswerResult> {
        if (!answer.accept) {
            let proposal = AiProposals.take(answer.id)
            if (proposal === null) {
                return { ok: false, status: 404, message: NOT_FOUND, title: '' }
            }
            AiProposals.end(proposal, 'rechazada', user.username)
            await AiLog.add({ event: 'rejected', userId: user.id, username: user.username, tool: proposal.tool, args: proposal.args })
            return { ok: true }
        }

        let found = AiProposals.find(answer.id)
        if (found === null) {
            return { ok: false, status: 404, message: NOT_FOUND, title: '' }
        }
        let summary = await AiProposalController.summary(found, user)
        if ('error' in summary) {
            if (AiProposals.take(answer.id) === null) {
                return { ok: false, status: 404, message: NOT_FOUND, title: '' }
            }
            AiProposals.end(found, 'fallida', user.username, summary.error)
            await AiLog.add({ event: 'accepted', userId: user.id, username: user.username, tool: found.tool, args: found.args, ok: false })
            return { ok: false, status: 409, message: summary.error, title: found.title }
        }
        if (AiProposalController.hash(summary) !== answer.hash) {
            return { ok: false, status: 409, message: 'Los datos han cambiado desde que la viste: revisa lo que haría ahora', title: found.title }
        }
        let proposal = AiProposals.take(answer.id)
        if (proposal === null) {
            return { ok: false, status: 404, message: NOT_FOUND, title: '' }
        }
        try {
            await applyProposal(proposal, user)
        } catch (error) {
            let message = `No se ha podido hacer: ${errorMessage(error)}`
            AiProposals.end(proposal, 'fallida', user.username, message)
            return { ok: false, status: 409, message, title: proposal.title }
        }
        AiProposals.end(proposal, 'aceptada', user.username)
        return { ok: true }
    }
}
