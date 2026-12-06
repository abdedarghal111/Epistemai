/**
 * Tests de los nombres y las contraseñas de los usuarios, con una base de datos en memoria: los nombres no se repiten
 * aunque cambien las mayúsculas, el inicio de sesión los encuentra igual y las contraseñas se comprueban en la forma
 * NFC.
 */
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { checkPassword, hashPassword } from "@server/auth/passwords.server.mjs"

describe("User tests", () => {
    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    it("Finds a user by its name without telling capitals apart, and takes the name for others", async () => {
        let ana = await User.create({ username: 'AnaGarcia', password: 'x', role: 'editor' })
        expect((await User.findByUsername('ANAGARCIA'))?.id).toBe(ana.id)
        expect((await User.findByUsername('anagarcia'))?.id).toBe(ana.id)
        expect((await User.findByUsername('anagarcia'))?.username).toBe('AnaGarcia')
        expect(await User.findByUsername('luis')).toBeNull()
        expect(await User.usernameTaken('anaGARCIA')).toBeTrue()
        expect(await User.usernameTaken('anagarcia', ana.id)).toBeFalse()
    })

    it("Keeps finding the old names with capitals, and the exact one when two are alike", async () => {
        let upper = await User.create({ username: 'Ana', password: 'x', role: 'editor' })
        expect((await User.findByUsername('ana'))?.id).toBe(upper.id)
        let lower = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        expect((await User.findByUsername('Ana'))?.id).toBe(upper.id)
        expect((await User.findByUsername('ana'))?.id).toBe(lower.id)
        expect(await User.findByUsername('ANA')).toBeNull()
    })

    it("Checks the passwords in the NFC form, whatever the keyboard writes", async () => {
        let hash = hashPassword('José-🎄-secreto')
        expect(await checkPassword('José-🎄-secreto', hash)).toBeTrue()
        expect(await checkPassword('José-🎄-secreto', hash)).toBeTrue()
        expect(await checkPassword('Jose-🎄-secreto', hash)).toBeFalse()
    })
})
