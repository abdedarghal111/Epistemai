/**
 * Tests del registro de errores (ErrorLog, Logger.logError y ERRORS_API_URL) y del número de errores sin ver de la
 * cuenta, con una base de datos en memoria: lo que se guarda de cada error, el orden, los textos largos o con símbolos,
 * los fallos al guardar, el visto de cada error, quién los ve y los casos límite de la API.
 */
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { ErrorLog } from "@server/database/models/ErrorLog.server.mjs"
import { Logger } from "@server/core/Logger.server.mjs"
import { ErrorsController } from "@routes/api/errors/route.server.mjs"
import { AccountController } from "@routes/api/account/route.server.mjs"
import { callJson, callRoute } from "@src/test/server/http/callRoute.server.mjs"
import { MAX_SHOWN_ERRORS, type GETErrorsType, type PATCHErrorsType } from "@lib/api/ErrorsApi.mjs"
import type { GETAccountType } from "@lib/api/AccountApi.mjs"

describe("Error log tests", () => {
    let admin: User
    let editor: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        admin = await User.create({ username: 'jefa', password: 'x', role: 'admin' })
        editor = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        // sin escribir los errores en la terminal de los tests
        spyOn(Logger as unknown as { logMessage: () => void }, 'logMessage')
        ErrorLog.listen()
    })

    afterEach(() => {
        Logger.onError = null
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    /**
     * Apunta un error con Logger.logError y espera a que se guarde
     */
    async function logError(error: Error, source = 'SERVER ERROR', context = '') {
        Logger.logError(error, source, context)
        await ErrorLog.flush()
    }

    /**
     * Marca un error como visto o sin ver por la API, como admin
     */
    function mark(body: unknown, user: User = admin) {
        return callJson<PATCHErrorsType.server>(ErrorsController, { method: 'PATCH', body, user })
    }

    it("Saves each error with where, when and in which request it happened", async () => {
        let before = Date.now()
        await logError(new TypeError('No se puede leer «id»'), 'SERVER ERROR', 'GET /files · ana')
        let [saved] = await ErrorLog.findAll()
        expect(saved!.toJson()).toEqual({
            id: saved!.id,
            createdAt: jasmine.any(String),
            source: 'SERVER ERROR',
            name: 'TypeError',
            message: 'No se puede leer «id»',
            stack: jasmine.stringContaining('TypeError: No se puede leer «id»'),
            details: '',
            context: 'GET /files · ana',
            seenAt: null,
        })
        expect(saved!.createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000)

        await ErrorLog.record('algo que no es un Error', 'FATAL')
        let other = await ErrorLog.findOne({ where: { source: 'FATAL' } })
        expect(other!.toJson()).toEqual(jasmine.objectContaining({ name: 'Error', message: 'algo que no es un Error', stack: '', details: '', context: '' }))
    })

    it("Saves the cause and the own data of each error, without the values of the queries nor loops", async () => {
        let original = Object.assign(new Error('SQLITE_BUSY: database is locked'), { code: 'SQLITE_BUSY', errno: 5n })
        let query = Object.assign(new Error('database is locked'), { sql: 'UPDATE `projects` SET `notes`=$1', parameters: ['contraseña'], original, parent: original })
        let wrapper = Object.assign(new Error('No se ha podido guardar el proyecto', { cause: query }), { projectId: 7 })
        let looped = Object.assign(new Error('Con un bucle'), { self: {} as Record<string, unknown> });
        (looped.self as Record<string, unknown>).loop = looped.self

        await ErrorLog.record(wrapper, 'IA')
        await ErrorLog.record(looped, 'IA')
        let [first, second] = await ErrorLog.findAll({ order: [['id', 'ASC']] })

        let details = JSON.parse(first!.details)
        expect(details.projectId).toBe(7)
        expect(details.cause).toEqual(jasmine.objectContaining({ name: 'Error', message: 'database is locked', sql: 'UPDATE `projects` SET `notes`=$1', parent: '[repetido]' }))
        expect(details.cause.stack).toContain('database is locked')
        expect(details.cause.original).toEqual(jasmine.objectContaining({ message: 'SQLITE_BUSY: database is locked', code: 'SQLITE_BUSY', errno: '5' }))
        expect(first!.details).not.toContain('contraseña')
        expect(JSON.parse(second!.details)).toEqual({ self: { loop: '[repetido]' } })
    })

    it("Keeps every error in order, whole, with any text", async () => {
        let texts = ['x'.repeat(200000), '<script>alert("x")</script> & \'comillas\'', 'emoji 🎄 y ñ', 'línea 1\nlínea 2', '', '\u0000 nulo']
        for (const text of texts) {
            Logger.logError(new Error(text), 'IA')
        }
        await ErrorLog.flush()
        let saved = await ErrorLog.findAll({ order: [['id', 'ASC']] })
        expect(saved.map(error => error.message)).toEqual(texts)
    })

    it("Keeps working when an error cannot be saved, without looping", async () => {
        let record = spyOn(ErrorLog, 'record').and.rejectWith(new Error('SQLITE_FULL'))
        let warnings: string[] = []
        spyOn(Logger, 'error').and.callFake((message: string) => {
            warnings.push(message)
        })
        await logError(new Error('Primero'))
        expect(warnings).toEqual(['No se ha podido guardar el error en el registro: SQLITE_FULL'])
        expect(record).toHaveBeenCalledTimes(1)

        record.and.callThrough()
        await logError(new Error('Segundo'))
        expect((await ErrorLog.findAll()).map(error => error.message)).toEqual(['Segundo'])
    })

    it("Saves nothing when nobody listens", async () => {
        Logger.onError = null
        Logger.logError(new Error('Sin registro'))
        await ErrorLog.flush()
        expect(await ErrorLog.count()).toBe(0)
    })

    it("Shows the errors only to the admins, the unseen ones first", async () => {
        for (const name of ['Uno', 'Dos', 'Tres']) {
            await ErrorLog.record(new Error(name), 'SERVER ERROR')
        }
        let [one, two] = await ErrorLog.findAll({ order: [['id', 'ASC']] })
        await mark({ id: two!.id, seen: true })

        for (const user of [editor, null]) {
            expect((await callRoute(ErrorsController, { method: 'GET', user })).kind).toBe('notFound')
            expect((await callRoute(ErrorsController, { method: 'PATCH', body: { id: one!.id, seen: true }, user })).kind).toBe('notFound')
        }
        expect((await ErrorLog.findByPk(one!.id))!.seenAt).toBeNull()

        let { status, data } = await callJson<GETErrorsType.server>(ErrorsController, { method: 'GET', user: admin })
        expect(status).toBe(200)
        expect(data.errors.map(error => error.message)).toEqual(['Tres', 'Uno', 'Dos'])
        expect(data.total).toBe(3)
        expect(data.unseen).toBe(2)
    })

    it("Sends at most the newest errors, with every unseen one before the seen ones", async () => {
        for (let i = 0; i < MAX_SHOWN_ERRORS + 5; i++) {
            await ErrorLog.record(new Error(`Error ${i}`), 'SERVER ERROR')
        }
        // los más nuevos, vistos; el más antiguo, sin ver
        await ErrorLog.update({ seenAt: new Date() }, { where: {} })
        let oldest = (await ErrorLog.findOne({ order: [['id', 'ASC']] }))!
        await oldest.update({ seenAt: null })

        let { data } = await callJson<GETErrorsType.server>(ErrorsController, { method: 'GET', user: admin })
        expect(data.errors.length).toBe(MAX_SHOWN_ERRORS)
        expect(data.total).toBe(MAX_SHOWN_ERRORS + 5)
        expect(data.unseen).toBe(1)
        expect(data.errors[0]!.message).toBe('Error 0')
        expect(data.errors[1]!.message).toBe(`Error ${MAX_SHOWN_ERRORS + 4}`)
    })

    it("Marks an error as seen, keeping when it was first seen, or as unseen", async () => {
        let error = await ErrorLog.record(new Error('Uno'), 'SERVER ERROR')
        await ErrorLog.record(new Error('Dos'), 'SERVER ERROR')

        let seen = await mark({ id: error.id, seen: true })
        expect(seen.status).toBe(200)
        expect(seen.data.error.seenAt).not.toBeNull()
        expect(seen.data.unseen).toBe(1)

        let again = await mark({ id: error.id, seen: true })
        expect(again.data.error.seenAt).toBe(seen.data.error.seenAt)

        let unseen = await mark({ id: error.id, seen: false })
        expect(unseen.data.error.seenAt).toBeNull()
        expect(unseen.data.unseen).toBe(2)
    })

    it("Rejects odd values when marking an error", async () => {
        let error = await ErrorLog.record(new Error('Uno'), 'SERVER ERROR')
        for (const body of [null, 'x', [], { id: error.id }, { id: error.id, seen: 'sí' }, { id: error.id, seen: 1 }, { seen: true }, { id: 'uno', seen: true }, { id: -1, seen: true }, { id: 1.5, seen: true }]) {
            expect((await mark(body)).status).withContext(JSON.stringify(body)).not.toBe(200)
        }
        expect((await mark({ id: error.id + 1, seen: true })).status).toBe(404)
        expect((await ErrorLog.findByPk(error.id))!.seenAt).toBeNull()
    })

    it("Tells the admins how many errors they have not seen, and nobody else", async () => {
        let account = async (user: User) => (await callJson<GETAccountType.server>(AccountController, { method: 'GET', user })).data.unseenErrors
        expect(await account(admin)).toBe(0)

        let error = await ErrorLog.record(new Error('Uno'), 'SERVER ERROR')
        await ErrorLog.record(new Error('Dos'), 'SERVER ERROR')
        expect(await account(admin)).toBe(2)
        expect(await account(editor)).toBe(0)

        await mark({ id: error.id, seen: true })
        expect(await account(admin)).toBe(1)
    })
})
