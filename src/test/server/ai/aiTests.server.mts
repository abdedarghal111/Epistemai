/**
 * Ayudantes de los tests de las herramientas de la IA y de su cola de propuestas: preparan antes de cada test una base
 * de datos en memoria con dos usuarios (ana y luis), el conector activado, la cola, las
 * subidas y el límite de llamadas vacíos y un registro de la IA propio (@see setupAiTests); y usan las herramientas, la
 * API de la cola y el registro como ana o como otro usuario.
 */
import { readFileSync, rmSync } from "fs"
import { tmpdir } from "os"
import { resolve } from "path"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { AiLog } from "@server/ai/AiLog.server.mjs"
import { AiAuth } from "@server/ai/AiAuth.server.mjs"
import { AiProposals } from "@server/ai/AiProposals.server.mjs"
import { AiUploads } from "@server/ai/AiUploads.server.mjs"
import { RECENT_CALLS } from "@server/ai/AiTools.server.mjs"
import { AiProposalController } from "@routes/api/proposal/route.server.mjs"
import { callJson } from "@src/test/server/http/callRoute.server.mjs"
import { callTool } from "@src/test/server/ai/callTool.server.mjs"
import { AI_PROPOSAL_URL, type GETAiProposalType, type POSTAiProposalType } from "@lib/api/AiApi.mjs"

/** Los datos que se crean antes de cada test. */
export interface AiTestData {
    ana: User
    luis: User
}

/** Los datos del test que se está ejecutando (@see setupAiTests). */
export const ai = {} as AiTestData

/**
 * Prepara la base de datos en memoria, los datos de cada test y el registro de la IA del describe en el que se llama
 *
 * @param name - El nombre del registro de la IA de esos tests
 */
export function setupAiTests(name: string) {
    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        ai.ana = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        ai.luis = await User.create({ username: 'luis', password: 'x', role: 'editor' })
        AiAuth.settings = { clientId: 'claude', clientSecret: 'secreto', origin: 'https://www.epistemai.test' }
        AiProposals.proposals.clear()
        AiProposals.ended.length = 0
        AiUploads.uploads.clear()
        RECENT_CALLS.clear()
        AiLog.filePath = resolve(tmpdir(), `epistemai-ai-log-${process.pid}-${name}.jsonl`)
        rmSync(AiLog.filePath, { force: true })
    })

    afterAll(async () => {
        AiAuth.settings = null
        AiProposals.proposals.clear()
        AiProposals.ended.length = 0
        rmSync(AiLog.filePath, { force: true })
        await DatabaseController.sequelize.close()
    })
}

/**
 * Usa una herramienta como ana y devuelve sus datos
 *
 * @throws Error si la herramienta responde un error
 */
export async function use<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<T> {
    let result = await callTool(ai.ana, name, args)
    if (result.isError) {
        throw new Error(result.text)
    }
    return JSON.parse(result.text)
}

/**
 * Pide una propuesta como ana y devuelve su id
 */
export async function propose(name: string, args: Record<string, unknown>): Promise<string> {
    let data = await use<{ hecho: boolean, enlace: string }>(name, args)
    expect(data.hecho).toBeFalse()
    let url = new URL(data.enlace)
    expect(`${url.origin}${url.pathname}`).toBe(`https://www.epistemai.test${AI_PROPOSAL_URL}`)
    return url.searchParams.get('id')!
}

/**
 * La cola de las propuestas en la API de su página
 */
export function queue(user: User | null = ai.ana) {
    return callJson<GETAiProposalType.server>(AiProposalController, { method: 'GET', user })
}

/**
 * Mira una propuesta en la cola: su resumen con su huella y su caducidad, con el código 404 si no está en la cola y
 * 409 con su mensaje si ya no se puede hacer
 */
export async function view(id: unknown, user: User | null = ai.ana) {
    let { status, data } = await queue(user)
    let found = data.proposals?.find(proposal => proposal.id === id)
    if (status !== 200 || data.proposals === null || found === undefined || found.summary === null) {
        let code = status !== 200 || data.proposals === null ? status : found === undefined ? 404 : 409
        return { status: code, data: { username: data.username, proposal: null, message: found?.error ?? '' } }
    }
    return { status, data: { username: data.username, proposal: { ...found.summary, hash: found.hash, expiresAt: found.expiresAt }, message: '' } }
}

/**
 * La huella del resumen de una propuesta con los datos de ahora, como la ve su usuario ('' si no existe)
 */
export async function hashOf(id: string): Promise<string> {
    let proposal = AiProposals.proposals.get(id)
    let owner = proposal === undefined ? null : await User.findByPk(proposal.userId)
    if (owner === null) {
        return ''
    }
    let summary = await AiProposalController.summary(proposal!, owner)
    return 'error' in summary ? '' : AiProposalController.hash(summary)
}

/**
 * Responde una propuesta en la API de su página; al aceptarla sin huella, lleva la de los datos de ahora
 */
export async function answer(id: string, body: Record<string, unknown> | null, user: User | null = ai.ana) {
    if (body !== null && body.accept === true && !('hash' in body)) {
        body = { ...body, hash: await hashOf(id) }
    }
    return answerAll(body === null ? null : [{ id, ...body }], user)
}

/**
 * Responde varias propuestas a la vez en la API de su página
 */
export function answerAll(answers: Record<string, unknown>[] | null, user: User | null = ai.ana) {
    return callJson<POSTAiProposalType.server & { message?: string }>(AiProposalController, { method: 'POST', body: answers === null ? null : { answers }, user })
}

/**
 * Pide una propuesta como ana y la acepta
 *
 * @throws Error si la herramienta o la respuesta dan un error
 */
export async function accept(name: string, args: Record<string, unknown>) {
    let response = await answer(await propose(name, args), { accept: true })
    if (response.status !== 200) {
        throw new Error(response.data.message)
    }
    return response
}

/**
 * Los eventos del registro de la IA
 */
export function readLog(): Record<string, unknown>[] {
    return readFileSync(AiLog.filePath, 'utf-8').trim().split('\n').map(line => JSON.parse(line))
}
