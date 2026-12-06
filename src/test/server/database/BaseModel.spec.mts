/**
 * Tests de BaseModel y de los modelos: las comprobaciones de las relaciones (que exista el registro al que se
 * apunta), las reglas de borrado (SET NULL y CASCADE), las operaciones masivas y las funciones de los
 * modelos, con una base de datos en memoria.
 */
import { randomBytes } from "crypto"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { FileAccess } from "@server/database/models/FileAccess.server.mjs"
import { ModelError } from "@server/database/ModelError.server.mjs"
import { User } from "@server/database/models/User.server.mjs"

/**
 * Registra un archivo subido, sin guardarlo en el disco
 */
async function storedFile(name: string, fields: Record<string, unknown> = {}) {
    return StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-11', name, type: 'application/octet-stream', bytes: 10, sha256: '0'.repeat(64), ...fields })
}

describe("BaseModel tests", () => {
    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        spyOn(StoredFile.prototype, 'removed').and.resolveTo()
        spyOn(FileAccess.prototype, 'removed').and.resolveTo()
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    it("Rejects a record that points to one that does not exist", async () => {
        await expectAsync(storedFile('a.txt', { uploadedById: 999 })).toBeRejectedWithError(ModelError, 'El usuario no existe')
        expect(await StoredFile.count()).toBe(0)
    })

    it("Accepts a record with an empty relation or one that exists", async () => {
        let user = await User.create({ username: 'ana', password: 'x' })
        await storedFile('sin-nadie.txt')
        let file = await storedFile('de-ana.txt', { uploadedById: user.id })
        expect(file.uploadedById).toBe(user.id)
    })

    it("Checks a relation when it changes, and not when other fields change", async () => {
        let user = await User.create({ username: 'ana', password: 'x' })
        let file = await storedFile('de-ana.txt', { uploadedById: user.id })
        await User.destroy({ where: {}, hooks: false })

        await file.update({ name: 'otro.txt' })
        await expectAsync(file.update({ uploadedById: 999 })).toBeRejectedWithError(ModelError, 'El usuario no existe')
    })

    it("Checks the relations in bulk updates", async () => {
        await storedFile('a.txt')
        await expectAsync(StoredFile.update({ uploadedById: 999 }, { where: {} })).toBeRejectedWithError(ModelError)
        expect((await StoredFile.findOne())!.uploadedById).toBeNull()
    })

    it("Sets to null the records that point to a deleted one (SET NULL)", async () => {
        let user = await User.create({ username: 'ana', password: 'x' })
        let file = await storedFile('a.txt', { uploadedById: user.id })

        await user.destroy()
        await file.reload()
        expect(file.uploadedById).toBeNull()
    })

    it("Deletes the records that depend on a deleted one, and calls removed() (CASCADE)", async () => {
        let ana = await User.create({ username: 'ana', password: 'x' })
        let luis = await User.create({ username: 'luis', password: 'x' })
        let file = await storedFile('a.txt')
        await FileAccess.create({ fileId: file.id, userId: ana.id })
        await FileAccess.create({ fileId: (await storedFile('b.txt')).id, userId: ana.id })
        await FileAccess.create({ fileId: file.id, userId: luis.id })

        await ana.destroy()
        expect(await FileAccess.count()).toBe(1)
        expect(FileAccess.prototype.removed).toHaveBeenCalledTimes(2)
    })

    it("Finds the related records through the associations", async () => {
        let user = await User.create({ username: 'ana', password: 'x' })
        let file = await storedFile('a.txt', { uploadedById: user.id })
        let found = await StoredFile.findByPk(file.id, { include: [{ model: User, as: 'uploadedBy' }] })
        expect((found!.get('uploadedBy') as User).username).toBe('ana')
    })
})
