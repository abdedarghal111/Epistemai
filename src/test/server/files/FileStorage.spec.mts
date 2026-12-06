/**
 * Tests de los archivos subidos, con una base de datos en memoria y sin tocar el disco: quién puede verlos y
 * gestionarlos, dónde se usan, que no se guarden repetidos, el borrado definitivo y los enlaces permanentes y temporales.
 */
import { createHash, randomBytes } from "crypto"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { ModelError } from "@server/database/ModelError.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { FileLink } from "@server/database/models/FileLink.server.mjs"
import { FileAccess } from "@server/database/models/FileAccess.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { FileStorage } from "@server/files/FileStorage.server.mjs"
import { FileLinks } from "@server/files/FileLinks.server.mjs"
import { PUBLIC_FILE_URL } from "@lib/api/FilesApi.mjs"

/**
 * Registra un archivo subido, sin guardarlo en el disco
 */
async function storedFile(fields: Record<string, unknown> = {}) {
    return StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-11', name: 'notas.txt', type: 'application/octet-stream', bytes: 10, sha256: '0'.repeat(64), ...fields })
}

/**
 * El token de la url de un enlace
 */
function tokenOf(url: string): string {
    return url.slice(PUBLIC_FILE_URL.length + 1)
}

describe("FileStorage tests", () => {
    let admin: User
    let ana: User
    let luis: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        FileLinks.temporary.clear()
        admin = await User.create({ username: 'admin', password: 'x', role: 'admin' })
        ana = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        luis = await User.create({ username: 'luis', password: 'x', role: 'editor' })
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    it("Lets the whole team see a team file, and nobody without a session", async () => {
        let file = await storedFile({ uploadedById: ana.id })
        expect(await FileStorage.canRead(file, luis)).toBeTrue()
        expect(await FileStorage.canRead(file, null)).toBeFalse()
    })

    it("Lets only admins, the uploader and the chosen users see a restricted file", async () => {
        let file = await storedFile({ uploadedById: ana.id })
        await FileStorage.setAccess(file, 'restricted', [])
        expect(await FileStorage.canRead(file, admin)).toBeTrue()
        expect(await FileStorage.canRead(file, ana)).toBeTrue()
        expect(await FileStorage.canRead(file, luis)).toBeFalse()
        expect((await FileStorage.readableBy(luis)).map(other => other.id)).toEqual([])

        await FileStorage.setAccess(file, 'restricted', [luis.id])
        expect(await FileStorage.canRead(file, luis)).toBeTrue()
        expect((await FileStorage.readableBy(luis)).map(other => other.id)).toEqual([file.id])

        await FileStorage.setAccess(file, 'team', [])
        expect(await FileAccess.count()).toBe(0)
    })

    it("Lets only admins and the uploader manage a file", async () => {
        let file = await storedFile({ uploadedById: ana.id })
        expect(FileStorage.canManage(file, admin)).toBeTrue()
        expect(FileStorage.canManage(file, ana)).toBeTrue()
        expect(FileStorage.canManage(file, luis)).toBeFalse()
        expect(FileStorage.canManage(file, null)).toBeFalse()
    })

    it("Deletes a file for good, with its links and accesses", async () => {
        let file = await storedFile()
        await FileStorage.setAccess(file, 'restricted', [luis.id])
        await FileLinks.create(file, null, admin)

        await file.destroy()
        expect(await StoredFile.count()).toBe(0)
        expect(await FileAccess.count()).toBe(0)
        expect(await FileLink.count()).toBe(0)
    })

    it("Returns the file already in the library instead of saving the same content again", async () => {
        let data = Buffer.from('notas de prueba')
        let existing = await storedFile({ sha256: createHash('sha256').update(data).digest('hex') })
        let { file, repeated } = await FileStorage.save(data, 'otra.txt', 'application/octet-stream', ana.id)
        expect(repeated).toBeTrue()
        expect(file.id).toBe(existing.id)
        expect(await StoredFile.count()).toBe(1)
    })

    it("Opens a file with a permanent link, stored only as a hash, until it is revoked", async () => {
        let file = await storedFile()
        let created = (await FileLinks.create(file, null, admin))!
        let token = tokenOf(created.url)

        expect(created.link.permanent).toBeTrue()
        expect((await FileLink.findOne())!.tokenHash).toBe(FileLinks.hash(token))
        expect((await FileLink.findOne())!.tokenHash).not.toContain(token)
        expect((await FileLinks.find(token))?.id).toBe(file.id)

        expect(await FileLinks.fileIdOf(created.link.id)).toBe(file.id)
        await FileLinks.revoke(created.link.id)
        expect(await FileLinks.find(token)).toBeNull()
    })

    it("Opens a file with a temporary link, kept only in memory, until it expires or is revoked", async () => {
        let file = await storedFile()
        let created = (await FileLinks.create(file, 60, admin))!
        let token = tokenOf(created.url)

        expect(await FileLink.count()).toBe(0)
        expect((await FileLinks.find(token))?.id).toBe(file.id)
        expect((await FileLinks.list(file.id)).map(link => link.id)).toEqual([created.link.id])

        FileLinks.temporary.get(created.link.id)!.expiresAt = Date.now() - 1
        expect(await FileLinks.find(token)).toBeNull()
        expect(FileLinks.temporary.size).toBe(0)

        let other = (await FileLinks.create(file, 60, admin))!
        await FileLinks.revoke(other.link.id)
        expect(await FileLinks.find(tokenOf(other.url))).toBeNull()
    })

    it("Does not open a deleted file, nor with a wrong or malformed token", async () => {
        let file = await storedFile()
        let created = (await FileLinks.create(file, 60, admin))!
        await file.destroy()
        expect(await FileLinks.find(tokenOf(created.url))).toBeNull()

        for (const token of [undefined, null, 1, '', 'a', 'a'.repeat(44), '../'.repeat(15), randomBytes(32).toString('base64url')]) {
            expect(await FileLinks.find(token)).withContext(String(token)).toBeNull()
        }
    })

    it("Ignores link ids that do not exist or are malformed", async () => {
        for (const id of [undefined, 1, '', 'p', 'p0', 'p-1', 'p1.5', 'pabc', 'x1', 't', 'tnope']) {
            expect(await FileLinks.fileIdOf(id)).withContext(String(id)).toBeNull()
        }
    })
})
