/**
 * Tests de los documentos (DOCUMENTS_API_URL, DOCUMENT_FILES_API_URL, DOCUMENT_FILE_API_URL, DOCUMENT_VERSIONS_API_URL
 * y DOCUMENT_LINKS_API_URL), atendidos sin servidor HTTP, con una base de datos en memoria y sin tocar el disco: cada
 * guardado es una versión, los cambios a la vez no se pisan, recuperar una versión crea otra, la búsqueda mira el
 * texto, los adjuntos se ven por su UUID solo si se puede ver su archivo, los enlaces se ven en los dos documentos solo
 * si se pueden ver y cada rol solo hace lo que le permite.
 */
import { randomBytes } from "crypto"
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"
import { DocumentVersion } from "@server/database/models/DocumentVersion.server.mjs"
import { DocumentFile } from "@server/database/models/DocumentFile.server.mjs"
import { DocumentLink } from "@server/database/models/DocumentLink.server.mjs"
import { DocumentsController } from "@routes/api/documents/route.server.mjs"
import { DocumentLinksController } from "@routes/api/documents/links/route.server.mjs"
import { DocumentFilesController } from "@routes/api/documents/files/route.server.mjs"
import { DocumentFileController } from "@routes/api/documents/file/route.server.mjs"
import { DocumentVersionsController } from "@routes/api/documents/versions/route.server.mjs"
import { FilesController } from "@routes/api/files/route.server.mjs"
import { callJson, callRoute } from "@src/test/server/http/callRoute.server.mjs"
import type { FullDocument, GETDocumentsType, GETDocumentType, GETDocumentVersionsType } from "@lib/api/DocumentsApi.mjs"
import type { GETFilesType } from "@lib/api/FilesApi.mjs"

/** Un título largo, para comprobar que se guarda entero. */
const LONG_TITLE = `Tolerancias del PLA en piezas encajadas a presión ${'con medidas comprobadas '.repeat(6)}`.trim().slice(0, 200)

describe("Document routes tests", () => {
    let admin: User
    let editor: User
    let visitor: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        admin = await User.create({ username: 'ada', password: 'x', role: 'admin' })
        editor = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        visitor = await User.create({ username: 'vera', password: 'x', role: 'visitor' })
    })

    afterAll(async () => {
        await DatabaseController.sequelize.close()
    })

    /**
     * Los campos de un documento, con los cambios dados
     */
    function fields(changes: Record<string, unknown> = {}) {
        return { title: LONG_TITLE, summary: 'Holgura de 0,15 mm.', tags: ['pla', 'Medidas'], type: 'Prueba', state: 'testing', body: '# Medidas\n\nCon **0,15 mm** encaja.', ...changes }
    }

    /**
     * Crea un documento como un usuario y lo devuelve
     */
    async function create(user: User = editor, changes: Record<string, unknown> = {}) {
        let response = await callJson<FullDocument>(DocumentsController, { method: 'POST', user, body: fields(changes) })
        expect(response.status).toBe(201)
        return response.data
    }

    /**
     * Registra un archivo de la biblioteca sin su contenido en el disco
     */
    function storedFile(name: string, uploadedBy: User, visibility = 'team') {
        return StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name, type: 'image/png', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: uploadedBy.id, visibility })
    }

    it("Keeps every save as a version and does not save one when nothing changes", async () => {
        let document = await create()
        expect(document.title).toBe(LONG_TITLE)
        expect(document.version).toBe(1)
        expect(document.createdBy).toBe('ana')

        let changed = await callJson<FullDocument>(DocumentsController, { method: 'PATCH', user: admin, body: { ...fields({ state: 'verified', tags: ['pla', 'PLA', ' medidas '] }), id: document.id, version: 1 } })
        expect(changed.status).toBe(200)
        expect([changed.data.version, changed.data.state, changed.data.updatedBy]).toEqual([2, 'verified', 'ada'])
        expect(changed.data.tags).toEqual(['pla', 'medidas'])

        let same = await callJson<FullDocument>(DocumentsController, { method: 'PATCH', user: admin, body: { ...fields({ state: 'verified', tags: ['pla', 'medidas'] }), id: document.id, version: 2 } })
        expect(same.data.version).toBe(2)
        expect(await DocumentVersion.count({ where: { documentId: document.id } })).toBe(2)
    })

    it("Does not overwrite a version saved by someone else meanwhile", async () => {
        let document = await create()
        await callJson(DocumentsController, { method: 'PATCH', user: admin, body: { ...fields({ body: 'Lo de Ada' }), id: document.id, version: 1 } })

        let late = await callJson(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ body: 'Lo de Ana' }), id: document.id, version: 1 } })
        expect(late.status).toBe(409)
        expect(late.data.message).toContain('versión 2')
        expect((await Document.findByPk(document.id))!.body).toBe('Lo de Ada')
    })

    it("Restores a version as a new one, without touching the history, only for the admin", async () => {
        let document = await create()
        await callJson(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ body: '' , summary: '' }), id: document.id, version: 1 } })

        let denied = await callRoute(DocumentVersionsController, { method: 'POST', user: editor, body: { documentId: document.id, number: 1 } })
        expect(denied).toEqual({ kind: 'notFound' })

        let restored = await callJson<FullDocument>(DocumentVersionsController, { method: 'POST', user: admin, body: { documentId: document.id, number: 1 } })
        expect(restored.status).toBe(200)
        expect([restored.data.version, restored.data.body, restored.data.summary]).toEqual([3, fields().body, 'Holgura de 0,15 mm.'])

        let again = await callJson(DocumentVersionsController, { method: 'POST', user: admin, body: { documentId: document.id, number: 1 } })
        expect(again.status).toBe(409)

        let { data } = await callJson<GETDocumentVersionsType.server>(DocumentVersionsController, { method: 'GET', user: admin, query: { documentId: String(document.id) } })
        expect(data.versions.map(version => [version.number, version.restoredFrom, version.author, version.body])).toEqual([
            [3, 1, 'ada', fields().body],
            [2, null, 'ana', ''],
            [1, null, 'ana', fields().body],
        ])
    })

    it("Searches every word in the fields and in the text, without accents or capitals", async () => {
        let pla = await create(editor, { title: 'Holguras', body: 'El PLA encaja con 0,15 mm de holgura.' })
        await create(editor, { title: 'Temperaturas', tags: ['petg'], body: 'La cama a 80 ºC.' })

        let search = async (q: string) => (await callJson<GETDocumentsType.server>(DocumentsController, { method: 'GET', user: visitor, query: { q } })).data
        expect((await search('HOLGURA pla')).documents.map(document => document.id)).toEqual([pla.id])
        expect((await search('cámá')).documents.length).toBe(1)
        expect((await search('nada parecido')).documents).toEqual([])
        let all = await search('')
        expect(all.documents.length).toBe(2)
        expect(all.types).toEqual(['Prueba'])
        expect(all.tags).toEqual(['Medidas', 'petg', 'pla'])
        expect(all.role).toBe('visitor')
        expect('body' in all.documents[0]!).toBeFalse()
    })

    it("Lets a visitor only read, and only the admin delete", async () => {
        let document = await create()
        let tries = [
            await callJson(DocumentsController, { method: 'POST', user: visitor, body: fields() }),
            await callJson(DocumentsController, { method: 'PATCH', user: visitor, body: { ...fields(), id: document.id, version: 1 } }),
            await callJson(DocumentFilesController, { method: 'POST', user: visitor, body: { documentId: document.id, fileId: 1 } }),
        ]
        expect(tries.map(response => response.status)).toEqual([403, 403, 403])
        expect((await callJson(DocumentsController, { method: 'DELETE', user: editor, body: { id: document.id } })).status).toBe(403)

        let read = await callJson<GETDocumentType.server>(DocumentsController, { method: 'GET', user: visitor, query: { id: String(document.id) } })
        expect(read.data.document.body).toBe(fields().body)

        let file = await storedFile('pieza.png', editor)
        await callJson(DocumentFilesController, { method: 'POST', user: editor, body: { documentId: document.id, fileId: file.id } })
        let removed = await callJson(DocumentsController, { method: 'DELETE', user: admin, body: { id: document.id } })
        expect(removed.status).toBe(200)
        expect([await Document.count(), await DocumentVersion.count(), await DocumentFile.count(), await StoredFile.count()]).toEqual([0, 0, 0, 1])
    })

    it("Checks the fields of a document", async () => {
        let wrong = [
            fields({ title: '   ' }),
            fields({ title: 'x'.repeat(201) }),
            fields({ state: 'listo' }),
            fields({ tags: 'pla' }),
            fields({ tags: Array.from({ length: 21 }, (_, index) => `e${index}`) }),
            fields({ tags: ['x'.repeat(41)] }),
            fields({ body: 5 }),
        ]
        for (const body of wrong) {
            let response = await callJson(DocumentsController, { method: 'POST', user: editor, body })
            expect(response.status).withContext(JSON.stringify(body).slice(0, 80)).toBe(400)
        }
        expect(await Document.count()).toBe(0)
    })

    it("Shows the attachments by their UUID only to whoever can see their file", async () => {
        let document = await create()
        let shared = await storedFile('pieza montada.png', editor)
        let secret = await storedFile('plano privado.png', admin, 'restricted')

        let link = (fileId: number, user: User = editor) => callJson<{ uuid: string, message?: string }>(DocumentFilesController, { method: 'POST', user, body: { documentId: document.id, fileId } })
        let first = await link(shared.id)
        expect(first.status).toBe(201)
        expect(first.data.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
        expect((await link(shared.id)).status).toBe(409)
        expect((await link(secret.id)).status).toBe(404)
        let hidden = await link(secret.id, admin)
        expect(hidden.status).toBe(201)

        let read = async (user: User) => (await callJson<GETDocumentType.server>(DocumentsController, { method: 'GET', user, query: { id: String(document.id) } })).data.document.files
        expect((await read(editor)).map(file => file.name)).toEqual(['pieza montada.png'])
        expect((await read(admin)).map(file => file.name)).toEqual(['pieza montada.png', 'plano privado.png'])

        let open = async (id: string, user: User) => (await callRoute(DocumentFileController, { method: 'GET', user, query: { id } })).kind
        expect(await open(first.data.uuid, visitor)).toBe('file')
        expect(await open(hidden.data.uuid, editor)).toBe('json')
        expect(await open(hidden.data.uuid, admin)).toBe('file')
        expect(await open(String(shared.id), editor)).toBe('json')

        let library = await callJson<GETFilesType.server>(FilesController, { method: 'GET', user: editor })
        expect(library.data.files.find(file => file.id === shared.id)!.usedIn).toEqual([`Documento: ${LONG_TITLE}`])

        let unlinked = await callJson(DocumentFilesController, { method: 'DELETE', user: editor, body: { documentId: document.id, uuid: first.data.uuid } })
        expect(unlinked.status).toBe(200)
        expect(await StoredFile.count()).toBe(2)
        expect(await open(first.data.uuid, editor)).toBe('json')

        await secret.destroy()
        expect(await DocumentFile.count()).toBe(0)
    })

    it("Links documents in both directions and shows each user only the documents they can see", async () => {
        let first = await create(editor, { title: 'Holguras del PLA' })
        let second = await create(editor, { title: `Temperaturas del PLA ${'con medidas comprobadas '.repeat(6)}`.trim() })
        let draft = (await callJson<FullDocument>(DocumentsController, { method: 'POST', user: editor, body: { ...fields({ title: 'Borrador' }), hidden: true } })).data

        let link = (documentId: number, targetId: unknown, user: User = editor) => callJson<{ uuid: string, id: number, title: string }>(DocumentLinksController, { method: 'POST', user, body: { documentId, targetId } })
        let toSecond = await link(first.id, second.id)
        expect(toSecond.status).toBe(201)
        expect(toSecond.data).toEqual({ uuid: jasmine.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/), id: second.id, title: second.title })
        expect((await link(first.id, second.id)).status).toBe(409)
        expect((await link(first.id, first.id)).status).toBe(400)
        expect((await link(first.id, 999)).status).toBe(404)
        expect((await link(first.id, String(second.id))).status).toBe(404)
        expect((await link(second.id, first.id, visitor)).status).toBe(403)
        expect((await link(second.id, first.id)).status).toBe(201)
        expect((await link(first.id, draft.id)).status).toBe(201)

        let read = async (id: number, user: User) => (await callJson<GETDocumentType.server>(DocumentsController, { method: 'GET', user, query: { id: String(id) } })).data.document
        expect((await read(first.id, editor)).links.map(item => item.title)).toEqual([second.title, 'Borrador'])
        expect((await read(first.id, visitor)).links.map(item => item.title)).toEqual([second.title])
        expect((await read(first.id, editor)).linkedFrom).toEqual([{ id: second.id, title: second.title }])
        expect((await read(draft.id, editor)).linkedFrom).toEqual([{ id: first.id, title: 'Holguras del PLA' }])

        let unlink = (body: unknown) => callJson(DocumentLinksController, { method: 'DELETE', user: editor, body })
        expect((await unlink({ documentId: second.id, uuid: toSecond.data.uuid })).status).toBe(404)
        expect((await unlink({ documentId: first.id, uuid: toSecond.data.uuid.toUpperCase() })).status).toBe(404)
        expect((await unlink(null)).status).toBe(404)
        expect((await unlink({ documentId: first.id, uuid: toSecond.data.uuid })).status).toBe(200)
        expect((await read(second.id, editor)).linkedFrom).toEqual([])
        expect(await Document.count()).toBe(3)

        await callJson(DocumentsController, { method: 'DELETE', user: admin, body: { id: second.id } })
        expect((await DocumentLink.findAll()).map(item => [item.documentId, item.targetId])).toEqual([[first.id, draft.id]])
    })

    it("Shows the hidden documents only to the roles that can edit, without a version", async () => {
        let visible = await create(editor, { title: 'Visible con holgura' })
        let hidden = await callJson<FullDocument>(DocumentsController, { method: 'POST', user: editor, body: { ...fields({ title: 'Borrador con holgura', type: 'Secreto', tags: ['oculta'] }), hidden: true } })
        expect([hidden.status, hidden.data.hidden, visible.hidden]).toEqual([201, true, false])

        let list = async (user: User, q = '') => (await callJson<GETDocumentsType.server>(DocumentsController, { method: 'GET', user, query: { q } })).data
        expect((await list(visitor)).documents.map(document => document.title)).toEqual(['Visible con holgura'])
        expect((await list(visitor, 'HOLGURA')).documents.length).toBe(1)
        expect((await list(visitor)).types).not.toContain('Secreto')
        expect((await list(visitor)).tags).not.toContain('oculta')
        expect((await list(editor, 'holgura')).documents.length).toBe(2)
        expect((await list(admin)).documents.find(document => document.id === hidden.data.id)!.hidden).toBe(true)

        let read = async (user: User) => (await callJson(DocumentsController, { method: 'GET', user, query: { id: String(hidden.data.id) } })).status
        expect([await read(visitor), await read(editor), await read(admin)]).toEqual([404, 200, 200])

        let file = await storedFile('foto del borrador.png', editor)
        let link = await callJson<{ uuid: string }>(DocumentFilesController, { method: 'POST', user: editor, body: { documentId: hidden.data.id, fileId: file.id } })
        let open = async (user: User) => (await callRoute(DocumentFileController, { method: 'GET', user, query: { id: link.data.uuid } })).kind
        expect([await open(visitor), await open(editor)]).toEqual(['json', 'file'])
        let usedIn = async (user: User) => (await callJson<GETFilesType.server>(FilesController, { method: 'GET', user })).data.files.find(other => other.id === file.id)!.usedIn
        expect(await usedIn(visitor)).toEqual([])
        expect(await usedIn(editor)).toEqual(['Documento: Borrador con holgura'])

        let shown = await callJson<FullDocument>(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ title: 'Borrador con holgura', type: 'Secreto', tags: ['oculta'] }), id: hidden.data.id, version: 1, hidden: false } })
        expect([shown.status, shown.data.hidden, shown.data.version]).toEqual([200, false, 1])
        expect(await DocumentVersion.count({ where: { documentId: hidden.data.id } })).toBe(1)
        expect(await read(visitor)).toBe(200)

        let kept = await callJson<FullDocument>(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ body: 'Otro texto' }), id: visible.id, version: 1 } })
        expect([kept.data.hidden, kept.data.version]).toEqual([false, 2])
        let both = await callJson<FullDocument>(DocumentsController, { method: 'PATCH', user: admin, body: { ...fields({ body: 'Tercer texto' }), id: visible.id, version: 2, hidden: true } })
        expect([both.data.hidden, both.data.version]).toEqual([true, 3])
        let restored = await callJson<FullDocument>(DocumentVersionsController, { method: 'POST', user: admin, body: { documentId: visible.id, number: 1 } })
        expect([restored.data.hidden, restored.data.version]).toEqual([true, 4])

        for (const value of ['true', 1, null, {}]) {
            let wrong = await callJson(DocumentsController, { method: 'POST', user: editor, body: { ...fields(), hidden: value } })
            expect(wrong.status).withContext(JSON.stringify(value)).toBe(400)
            let wrongPatch = await callJson(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields(), id: visible.id, version: 4, hidden: value } })
            expect(wrongPatch.status).withContext(JSON.stringify(value)).toBe(400)
        }
        expect((await callJson(DocumentsController, { method: 'PATCH', user: visitor, body: { ...fields(), id: visible.id, version: 4, hidden: false } })).status).toBe(403)
        expect((await Document.findByPk(visible.id))!.hidden).toBe(true)
    })

    it("Answers 404 to ids, versions and UUIDs that do not exist or are not valid", async () => {
        let document = await create()
        let get = (query: Record<string, unknown>) => callJson(DocumentsController, { method: 'GET', user: editor, query: query as Record<string, string> })
        for (const id of ['abc', '-1', '1.5', '0', '', '999', '1e3', 'NaN', 'Infinity']) {
            expect((await get({ id })).status).withContext(`id «${id}»`).toBe(404)
        }
        expect((await get({ id: ['1', '2'] })).status).toBe(404)

        let patch = (body: unknown) => callJson(DocumentsController, { method: 'PATCH', user: editor, body })
        expect((await patch({ ...fields(), id: String(document.id), version: 1 })).status).toBe(404)
        expect((await patch({ ...fields(), id: 999, version: 1 })).status).toBe(404)
        for (const version of [undefined, '1', 0, -1, 1.5, null]) {
            expect((await patch({ ...fields(), id: document.id, version })).status).withContext(`versión ${String(version)}`).toBe(400)
        }
        expect((await patch({ ...fields(), id: document.id, version: 99 })).status).toBe(409)
        expect((await callJson(DocumentsController, { method: 'DELETE', user: admin, body: { id: 999 } })).status).toBe(404)
        expect((await callJson(DocumentsController, { method: 'DELETE', user: admin, body: null })).status).toBe(404)

        let versions = (query: Record<string, string>) => callJson(DocumentVersionsController, { method: 'GET', user: admin, query })
        expect((await versions({ documentId: '999' })).status).toBe(404)
        expect((await versions({})).status).toBe(404)
        let restore = (body: unknown) => callJson(DocumentVersionsController, { method: 'POST', user: admin, body })
        for (const number of [0, 2, '1', null, undefined]) {
            expect((await restore({ documentId: document.id, number })).status).withContext(`número ${String(number)}`).toBe(404)
        }
        expect((await restore({ documentId: 999, number: 1 })).status).toBe(404)
        expect((await restore(null)).status).toBe(404)

        let file = await storedFile('pieza.png', editor)
        let link = (body: unknown) => callJson(DocumentFilesController, { method: 'POST', user: editor, body })
        expect((await link({ documentId: 999, fileId: file.id })).status).toBe(404)
        expect((await link({ documentId: document.id, fileId: 999 })).status).toBe(404)
        expect((await link({ documentId: document.id })).status).toBe(404)
        expect((await link(null)).status).toBe(404)
        let attached = await callJson<{ uuid: string }>(DocumentFilesController, { method: 'POST', user: editor, body: { documentId: document.id, fileId: file.id } })
        let other = await create(editor, { title: 'Otro documento' })
        let unlink = (body: unknown) => callJson(DocumentFilesController, { method: 'DELETE', user: editor, body })
        expect((await unlink({ documentId: other.id, uuid: attached.data.uuid })).status).toBe(404)
        expect((await unlink({ documentId: document.id, uuid: attached.data.uuid.toUpperCase() })).status).toBe(404)
        expect((await unlink({ documentId: document.id, uuid: `${attached.data.uuid}' OR '1'='1` })).status).toBe(404)
        expect((await unlink({ documentId: document.id })).status).toBe(404)
        expect(await DocumentFile.count()).toBe(1)

        let open = (query: unknown) => callRoute(DocumentFileController, { method: 'GET', user: editor, query: query as Record<string, string> })
        for (const query of [{}, { id: '' }, { id: [attached.data.uuid, attached.data.uuid] }, { id: String(file.id) }]) {
            expect((await open(query)).kind).withContext(JSON.stringify(query)).toBe('json')
        }
    })

    it("Gives nothing without a session, and the history only to the admin", async () => {
        let document = await create()
        let routes = [DocumentsController, DocumentFilesController, DocumentFileController, DocumentVersionsController, DocumentLinksController]
        for (const route of routes) {
            for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
                expect(await callRoute(route, { method, user: null, body: { id: document.id } })).withContext(`${route.name} ${method}`).toEqual({ kind: 'notFound' })
            }
        }
        for (const user of [editor, visitor]) {
            expect(await callRoute(DocumentVersionsController, { method: 'GET', user, query: { documentId: String(document.id) } })).toEqual({ kind: 'notFound' })
        }
    })

    it("Saves the longest fields and cleans the hidden characters", async () => {
        let longest = fields({ title: 'T'.repeat(200), summary: 'r'.repeat(1000), type: 'y'.repeat(60), tags: Array.from({ length: 20 }, (_, index) => `${index}`.padEnd(40, 'x')), body: `# ${'b'.repeat(199_998)}` })
        let saved = await create(editor, longest)
        expect([saved.title.length, saved.summary.length, saved.type.length, saved.tags.length, saved.body.length]).toEqual([200, 1000, 60, 20, 200_000])

        let tooLong = await callJson(DocumentsController, { method: 'POST', user: editor, body: fields({ body: 'b'.repeat(200_001) }) })
        expect(tooLong.status).toBe(400)
        let hidden = await callJson(DocumentsController, { method: 'POST', user: editor, body: fields({ title: '​‎⁠' }) })
        expect(hidden.status).toBe(400)

        let clean = await create(editor, { title: '  Holgura​   del\tPLA  ', summary: 'Línea 1 Línea 2', tags: ['  pla  ', 'PLA', 'Pla'], body: '\r\nTexto\u0000 con nulo\n' })
        expect(clean.title).toBe('Holgura del PLA')
        expect(clean.summary).toBe('Línea 1\nLínea 2')
        expect(clean.tags).toEqual(['pla'])
        expect(clean.body).toBe('Texto con nulo')
        for (const body of [null, [], 'texto', 5]) {
            expect((await callJson(DocumentsController, { method: 'POST', user: editor, body })).status).withContext(JSON.stringify(body)).toBe(400)
        }
    })

    it("Searches with odd texts without failing", async () => {
        let document = await create(editor, { title: 'Regex (.*) y [corchetes] con % y _', body: 'Ñandú ÉCLAIR' })
        let search = async (q: unknown) => (await callJson<GETDocumentsType.server>(DocumentsController, { method: 'GET', user: editor, query: { q } as Record<string, string> })).data.documents.map(item => item.id)
        expect(await search('(.*)')).toEqual([document.id])
        expect(await search('%')).toEqual([document.id])
        expect(await search('nandu eclair')).toEqual([document.id])
        expect(await search('   ')).toEqual([document.id])
        expect(await search(['a', 'b'])).toEqual([document.id])
        expect(await search('x'.repeat(10_000))).toEqual([])
        expect(await search('ñandú zzz')).toEqual([])
    })

    it("Keeps the documents and their history when their authors are deleted", async () => {
        let document = await create()
        await callJson(DocumentsController, { method: 'PATCH', user: admin, body: { ...fields({ body: 'Cambio' }), id: document.id, version: 1 } })
        await editor.destroy()

        let read = await callJson<GETDocumentType.server>(DocumentsController, { method: 'GET', user: admin, query: { id: String(document.id) } })
        expect([read.data.document.createdBy, read.data.document.updatedBy]).toEqual([null, 'ada'])
        let { data } = await callJson<GETDocumentVersionsType.server>(DocumentVersionsController, { method: 'GET', user: admin, query: { documentId: String(document.id) } })
        expect(data.versions.map(version => version.author)).toEqual(['ada', null])
        let restored = await callJson<FullDocument>(DocumentVersionsController, { method: 'POST', user: admin, body: { documentId: document.id, number: 1 } })
        expect(restored.data.version).toBe(3)
    })

    it("Restores the fields of a version but not its attachments", async () => {
        let document = await create()
        let file = await storedFile('pieza.png', editor)
        await callJson(DocumentFilesController, { method: 'POST', user: editor, body: { documentId: document.id, fileId: file.id } })
        await callJson(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ title: 'Cambiado' }), id: document.id, version: 1 } })

        let restored = await callJson<FullDocument>(DocumentVersionsController, { method: 'POST', user: admin, body: { documentId: document.id, number: 1 } })
        expect(restored.data.title).toBe(LONG_TITLE)
        expect(restored.data.files.map(item => item.name)).toEqual(['pieza.png'])

        // quien tenía abierto el editor con la versión 2 ya no la pisa
        let late = await callJson(DocumentsController, { method: 'PATCH', user: editor, body: { ...fields({ title: 'Tarde' }), id: document.id, version: 2 } })
        expect(late.status).toBe(409)
    })
})
