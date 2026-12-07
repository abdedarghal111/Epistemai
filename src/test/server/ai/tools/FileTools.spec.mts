/**
 * Tests de la subida de archivos de la IA (@see FileTools y la API de las subidas), con una base de datos en memoria:
 * el enlace de un solo uso que caduca, el archivo que ya estaba en la biblioteca, el contenido que no es el de su
 * extensión, los archivos que el usuario no ve, los nombres que no se pueden subir, el conector apagado y el usuario
 * al que le bajan el rol.
 */
import type { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { createHash, randomBytes } from "crypto"
import { readFileSync } from "fs"
import { AiLog } from "@server/ai/AiLog.server.mjs"
import { AiAuth } from "@server/ai/AiAuth.server.mjs"
import { AiUploads } from "@server/ai/AiUploads.server.mjs"
import { AiProposals } from "@server/ai/AiProposals.server.mjs"
import { AiUploadController } from "@routes/api/upload/route.server.mjs"
import { UsersController } from "@routes/api/users/route.server.mjs"
import { callJson, callRoute } from "@src/test/server/http/callRoute.server.mjs"
import { callTool } from "@src/test/server/ai/callTool.server.mjs"
import { ai, propose, setupAiTests, use } from "@src/test/server/ai/aiTests.server.mjs"
import { AI_UPLOAD_API_URL, type AiUploadResult } from "@lib/api/AiApi.mjs"

describe("AI file tools tests", () => {
    let ana: User
    let luis: User

    setupAiTests('files')

    beforeEach(() => {
        ({ ana, luis } = ai)
    })

    it("Uploads a file from its own environment only once, by a link that expires, for its user", async () => {
        let link = async (nombre: string) => {
            let data = await use<{ enlace: string, caduca: string, ejemplo: string }>('crear_subida', { nombre })
            let url = new URL(data.enlace)
            expect(`${url.origin}${url.pathname}`).toBe(`https://www.epistemai.test${AI_UPLOAD_API_URL}`)
            expect(data.ejemplo).toContain(data.enlace)
            return url.searchParams.get('id')!
        }
        let send = (id: string, body: Buffer | undefined) => callJson<AiUploadResult & { message?: string }>(AiUploadController, { method: 'POST', query: { id }, body })
        let content = Buffer.from('lista de piezas')
        let existing = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'piezas.txt', type: 'application/octet-stream', bytes: content.length, sha256: createHash('sha256').update(content).digest('hex'), uploadedById: ana.id })

        // el archivo que ya estaba, una sola vez
        let id = await link('lista de piezas.txt')
        let response = await send(id, content)
        expect(response.status).toBe(200)
        expect(response.data).toEqual({ id: existing.id, name: 'piezas.txt', type: 'application/octet-stream', bytes: content.length, repeated: true })
        expect((await send(id, content)).status).toBe(404)
        expect(JSON.parse(readFileSync(AiLog.filePath, 'utf-8').trim().split('\n').at(-1)!)).toEqual(jasmine.objectContaining({ event: 'uploaded', username: 'ana', args: { name: 'lista de piezas.txt', fileId: existing.id }, ok: true }))

        // sin archivo, con un contenido que no es el de su extensión, caducado o de un archivo que el usuario no ve
        expect((await send(await link('plano.pdf'), undefined)).status).toBe(400)
        response = await send(await link('plano.pdf'), content)
        expect([response.status, response.data.message]).toEqual([400, 'El contenido no es el de un archivo .pdf'])
        id = await link('tarde.txt')
        AiUploads.uploads.get(id)!.expiresAt = Date.now() - 1
        expect((await send(id, content)).status).toBe(404)
        await existing.update({ uploadedById: luis.id, visibility: 'restricted' })
        response = await send(await link('piezas.txt'), content)
        expect([response.status, response.data.message]).toEqual([409, 'Este archivo ya está en la biblioteca, pero el usuario no lo puede ver'])

        // los nombres que no se pueden subir, y nada sin el conector
        for (const nombre of ['virus.exe', 'sin extensión', '   ']) {
            expect((await callTool(ana, 'crear_subida', { nombre })).isError).withContext(nombre).toBeTrue()
        }
        id = await link('otra.txt')
        AiAuth.settings = null
        expect((await callRoute(AiUploadController, { method: 'POST', query: { id }, body: content })).kind).toBe('notFound')
    })

    it("Does not let the AI of a visitor upload files", async () => {
        await ana.update({ role: 'visitor' })
        let result = await callTool(ana, 'crear_subida', { nombre: 'notas.txt' })
        expect([result.isError, result.text]).toEqual([true, 'El rol del usuario solo permite consultar'])
    })

    it("Rejects the upload links of a user who can no longer change, and removes them when an admin lowers the role", async () => {
        let content = Buffer.from('lista de piezas')
        let link = async () => new URL((await use<{ enlace: string }>('crear_subida', { nombre: 'piezas.txt' })).enlace).searchParams.get('id')!
        let send = (id: string) => callJson<{ message?: string }>(AiUploadController, { method: 'POST', query: { id }, body: content })

        let id = await link()
        await ana.update({ role: 'visitor' })
        expect(await send(id)).toEqual({ status: 403, data: { message: 'El usuario del enlace ya no puede subir archivos' } })
        expect(await StoredFile.count()).toBe(0)

        await ana.update({ role: 'editor' })
        id = await link()
        let document = await use<{ id: number }>('crear_documento', { titulo: 'Propuesta de ana' })
        let proposal = await propose('editar_documento', { id: document.id, documento: 'Propuesta de ana', resumen: 'Otro resumen.' })
        let admin = await luis.update({ role: 'admin' })
        let lowered = await callJson(UsersController, { method: 'PATCH', user: admin, body: { id: ana.id, role: 'visitor' } })
        expect(lowered.status).toBe(200)
        expect(AiUploads.find(id)).toBeNull()
        expect(AiProposals.find(proposal)).toBeNull()
        expect((await send(id)).status).toBe(404)
    })
})
