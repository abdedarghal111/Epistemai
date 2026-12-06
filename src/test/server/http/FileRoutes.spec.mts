/**
 * Tests de la biblioteca (FILES_API_URL), atendidos sin servidor HTTP, con una base de datos en memoria y sin tocar
 * el disco: no añade un archivo que ya tiene, y cada rol solo hace lo que le permite.
 */
import { createHash, randomBytes } from "crypto"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { FilesController } from "@routes/api/files/route.server.mjs"
import { callJson } from "@src/test/server/http/callRoute.server.mjs"
import type { GETFilesType } from "@lib/api/FilesApi.mjs"

/** El contenido de un archivo que ya está en la biblioteca. */
const CONTENT = Buffer.from('notas de prueba\n')

describe("File routes tests", () => {
    let user: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        user = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        await StoredFile.create({
            key: randomBytes(16).toString('hex'),
            folder: '2026-12',
            name: 'notas.txt',
            type: 'application/octet-stream',
            bytes: CONTENT.length,
            sha256: createHash('sha256').update(CONTENT).digest('hex'),
            uploadedById: user.id,
        })
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    it("Does not add to the library a file that is already in it", async () => {
        let response = await callJson(FilesController, { method: 'POST', user, body: CONTENT, query: { name: 'copia.txt' } })
        expect(response.status).toBe(409)
        expect(response.data.message).toBe('Este archivo ya está en la biblioteca')
        expect(await StoredFile.count()).toBe(1)
    })

    it("Lets a visitor only read: no uploads and no changes", async () => {
        let visitor = await User.create({ username: 'luis', password: 'x', role: 'visitor' })
        let file = (await StoredFile.findOne())!
        await file.update({ uploadedById: visitor.id })

        let upload = await callJson(FilesController, { method: 'POST', user: visitor, body: Buffer.from('otro'), query: { name: 'otro.txt' } })
        expect([upload.status, upload.data.message]).toEqual([403, 'Tu rol solo permite consultar'])
        let change = await callJson(FilesController, { method: 'PATCH', user: visitor, body: { id: file.id, visibility: 'team', userIds: [] } })
        expect(change.status).toBe(404)
        let list = await callJson<GETFilesType.server>(FilesController, { method: 'GET', user: visitor })
        expect(list.data.role).toBe('visitor')
        expect(list.data.files[0]!.canManage).toBeFalse()
    })

    it("Lets only an admin delete a file", async () => {
        let file = (await StoredFile.findOne())!
        let byEditor = await callJson(FilesController, { method: 'DELETE', user, body: { id: file.id } })
        expect([byEditor.status, byEditor.data.message]).toEqual([403, 'Solo la administración puede borrar archivos'])
        expect(await StoredFile.count()).toBe(1)
    })
})
