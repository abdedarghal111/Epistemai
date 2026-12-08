/**
 * Tests de las herramientas de la IA de los documentos (@see DocumentTools) y de su cola de propuestas, con una base de
 * datos en memoria: leer, buscar y crear al momento (siempre «En pruebas» y sin repetir títulos), adjuntar archivos
 * y enlazar documentos con su UUID, y proponer cambios, borrados y quitar adjuntos y enlaces, que solo se hacen al
 * aceptarlos, guardan una versión nueva y no se pisan entre usuarios.
 */
import { randomBytes } from "crypto"
import type { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"
import { DocumentFile } from "@server/database/models/DocumentFile.server.mjs"
import { DocumentLink } from "@server/database/models/DocumentLink.server.mjs"
import { DocumentVersion } from "@server/database/models/DocumentVersion.server.mjs"
import { callTool } from "@src/test/server/ai/callTool.server.mjs"
import { accept, ai, answer, hashOf, propose, queue, setupAiTests, use, view } from "@src/test/server/ai/aiTests.server.mjs"

/** Un texto largo, para comprobar que se guarda y se compara entero. */
const LONG_BODY = `# Holguras\n\n${'El PLA encaja a presión con 0,15 mm de holgura en piezas de 20 mm. '.repeat(40)}`.trim()

describe("AI document tools tests", () => {
    let ana: User
    let luis: User

    setupAiTests('documents')

    beforeEach(() => {
        ({ ana, luis } = ai)
    })

    /**
     * Crea un documento como ana con la herramienta y devuelve su id
     */
    async function create(titulo = 'Holguras del PLA', extra: Record<string, unknown> = {}) {
        return (await use<{ id: number }>('crear_documento', { titulo, resumen: 'Holgura de 0,15 mm.', etiquetas: ['pla'], tipo: 'Prueba', texto: LONG_BODY, ...extra })).id
    }

    it("Creates documents always in testing, without repeating titles, and reads and searches them", async () => {
        let id = await create()
        let document = (await Document.findByPk(id))!
        expect([document.state, document.body, document.version]).toEqual(['testing', LONG_BODY, 1])

        let repeated = await callTool(ana, 'crear_documento', { titulo: 'holguras del pla' })
        expect(repeated.isError).toBeTrue()
        expect(repeated.text).toContain(`(id ${id})`)
        let verified = await callTool(ana, 'crear_documento', { titulo: 'Otro', estado: 'verified' })
        expect(verified.isError).toBeFalse()
        expect((await Document.findByPk(JSON.parse(verified.text).id))!.state).toBe('testing')

        let list = await use<{ documents: { id: number, body?: string }[], tags: string[] }>('listar_documentos', { texto: 'holguras' })
        expect(list.documents.map(item => item.id)).toEqual([id])
        expect(list.documents[0]!.body).toBeUndefined()
        expect(list.tags).toEqual(['pla'])
        let found = await use<{ documents: { id: number }[] }>('buscar_documentos', { texto: 'presión 0,15' })
        expect(found.documents.map(item => item.id)).toEqual([id])
        let read = await use<{ body: string, files: unknown[] }>('ver_documento', { id })
        expect(read.body).toBe(LONG_BODY)
    })

    it("Attaches library files by their UUID and shows their real name and id to the AI", async () => {
        let id = await create()
        let file = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'pieza montada.png', type: 'image/png', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: ana.id })

        let wrongName = await callTool(ana, 'crear_adjunto', { id, documento: 'Holguras del PLA', archivo_id: file.id, archivo: 'otra foto' })
        expect(wrongName.isError).toBeTrue()
        let attached = await use<{ uuid: string, enlace: string, ejemplo: string, ya_estaba: boolean }>('crear_adjunto', { id, documento: 'holguras', archivo_id: file.id, archivo: 'pieza montada' })
        expect(attached.ejemplo).toBe(`![pieza montada.png](adjunto:${attached.uuid})`)
        expect(attached.ya_estaba).toBeFalse()
        let again = await use<{ uuid: string, ya_estaba: boolean }>('crear_adjunto', { id, documento: 'holguras', archivo_id: file.id, archivo: 'pieza montada' })
        expect([again.uuid, again.ya_estaba]).toEqual([attached.uuid, true])

        let read = await use<{ files: Record<string, unknown>[] }>('ver_documento', { id })
        expect(read.files).toEqual([{ uuid: attached.uuid, name: 'pieza montada.png', type: 'image/png', bytes: 10, archivo_id: file.id, enlace: `adjunto:${attached.uuid}` }])
    })

    it("Links documents by their UUID for the AI to cite them, and removes a link only through an accepted proposal", async () => {
        let id = await create()
        let other = await create('Temperaturas del PLA')

        let wrongName = await callTool(ana, 'crear_enlace', { id, documento: 'Holguras', destino_id: other, destino: 'Humedad' })
        expect(wrongName.isError).toBeTrue()
        let itself = await callTool(ana, 'crear_enlace', { id, documento: 'Holguras', destino_id: id, destino: 'Holguras' })
        expect(itself.text).toContain('a sí mismo')
        let linked = await use<{ uuid: string, id: number, title: string, enlace: string, ejemplo: string, ya_estaba: boolean }>('crear_enlace', { id, documento: 'holguras', destino_id: other, destino: 'temperaturas' })
        expect([linked.id, linked.ejemplo, linked.ya_estaba]).toEqual([other, `[Temperaturas del PLA](documento:${linked.uuid})`, false])
        let again = await use<{ uuid: string, ya_estaba: boolean }>('crear_enlace', { id, documento: 'holguras', destino_id: other, destino: 'temperaturas' })
        expect([again.uuid, again.ya_estaba]).toEqual([linked.uuid, true])

        let read = await use<{ links: Record<string, unknown>[] }>('ver_documento', { id })
        expect(read.links).toEqual([{ uuid: linked.uuid, id: other, title: 'Temperaturas del PLA', enlace: `documento:${linked.uuid}` }])
        let target = await use<{ linkedFrom: Record<string, unknown>[] }>('ver_documento', { id: other })
        expect(target.linkedFrom).toEqual([{ id, title: 'Holguras del PLA' }])

        await accept('editar_documento', { id, documento: 'Holguras', texto: `Ver [las temperaturas](documento:${linked.uuid}) y [otra vez](documento:${linked.uuid}).` })
        let proposal = await propose('quitar_enlace_documento', { id, documento: 'Holguras', enlace: linked.uuid })
        let { data } = await view(proposal)
        expect(data.proposal!.title).toBe('Quitar el enlace a «Temperaturas del PLA» del documento «Holguras del PLA»')
        expect(data.proposal!.note).toContain('El texto lo cita')
        expect(await DocumentLink.count()).toBe(1)
        await accept('quitar_enlace_documento', { id, documento: 'Holguras', enlace: linked.uuid })
        expect([await DocumentLink.count(), await Document.count()]).toEqual([0, 2])
    })

    it("Changes a document only when the proposal is accepted, as a new version", async () => {
        let id = await create()
        let proposal = await propose('editar_documento', { id, documento: 'Holguras del PLA', texto: '# Holguras\n\nMás corto.', etiquetas: ['pla', 'medidas'] })
        expect((await Document.findByPk(id))!.version).toBe(1)

        let { data } = await view(proposal)
        expect(data.proposal!.title).toBe('Cambiar el documento «Holguras del PLA»')
        expect(data.proposal!.changes.map(change => change.field)).toEqual(['Etiquetas', 'Texto'])
        expect(data.proposal!.warning).toContain('texto')

        await accept('editar_documento', { id, documento: 'Holguras del PLA', estado: 'verified' })
        let document = (await Document.findByPk(id))!
        expect([document.version, document.state]).toEqual([2, 'verified'])
        expect(await DocumentVersion.count({ where: { documentId: id } })).toBe(2)

        let nothing = await callTool(ana, 'editar_documento', { id, documento: 'Holguras del PLA', estado: 'verified' })
        expect(nothing.isError).toBeTrue()
        let wrong = await callTool(ana, 'editar_documento', { id, documento: 'Temperaturas', estado: 'testing' })
        expect(wrong.isError).toBeTrue()
        expect(wrong.text).toContain('se llama «Holguras del PLA»')
    })

    it("Does not let two users propose changes on the same document", async () => {
        let id = await create()
        await propose('editar_documento', { id, documento: 'Holguras del PLA', resumen: 'Otro resumen.' })
        let other = await callTool(luis, 'editar_documento', { id, documento: 'Holguras del PLA', resumen: 'Un tercer resumen.' })
        expect(other.isError).toBeTrue()
        expect(other.text).toContain('ana tiene sin responder una propuesta')
        let blocked = await callTool(luis, 'borrar_documento', { id, documento: 'Holguras del PLA' })
        expect(blocked.isError).toBeTrue()
    })

    it("Removes attachments and deletes documents only through accepted proposals, and deletes only as admin", async () => {
        let id = await create()
        let file = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'plano.pdf', type: 'application/pdf', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: ana.id })
        let { uuid } = await use<{ uuid: string }>('crear_adjunto', { id, documento: 'Holguras', archivo_id: file.id, archivo: 'plano' })

        let missing = await callTool(ana, 'quitar_adjunto_documento', { id, documento: 'Holguras', adjunto: '00000000-0000-4000-8000-000000000000' })
        expect(missing.isError).toBeTrue()
        await accept('quitar_adjunto_documento', { id, documento: 'Holguras', adjunto: uuid })
        expect([await DocumentFile.count(), await StoredFile.count()]).toEqual([0, 1])

        let denied = await callTool(ana, 'borrar_documento', { id, documento: 'Holguras' })
        expect(denied.isError).toBeTrue()
        expect(denied.text).toBe('Solo la administración puede borrar documentos')

        await ana.update({ role: 'admin' })
        let proposal = await propose('borrar_documento', { id, documento: 'Holguras' })
        let { data } = await view(proposal)
        expect(data.proposal!.danger).toBeTrue()
        expect(data.proposal!.note).toContain('su única versión')
        await accept('borrar_documento', { id, documento: 'Holguras' })
        expect(await Document.count()).toBe(0)
    })

    it("Does not apply a change when the document changed after the user saw the proposal", async () => {
        let id = await create()
        let proposal = await propose('editar_documento', { id, documento: 'Holguras del PLA', resumen: 'Resumen de la IA.' })
        let seen = await hashOf(proposal)
        let document = (await Document.findByPk(id))!
        await document.update({ summary: 'Resumen de una persona.' })

        let response = await answer(proposal, { accept: true, hash: seen })
        expect(response.status).toBe(409)
        expect((await Document.findByPk(id))!.summary).toBe('Resumen de una persona.')
    })

    it("Fails the proposals whose document or attachment is gone when they are answered", async () => {
        let id = await create()
        let file = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'plano.pdf', type: 'application/pdf', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: ana.id })
        let { uuid } = await use<{ uuid: string }>('crear_adjunto', { id, documento: 'Holguras', archivo_id: file.id, archivo: 'plano' })
        let unlink = await propose('quitar_adjunto_documento', { id, documento: 'Holguras', adjunto: uuid })
        await file.destroy()
        let gone = await answer(unlink, { accept: true, hash: 'x' })
        expect(gone.status).toBe(409)

        let edit = await propose('editar_documento', { id, documento: 'Holguras', resumen: 'Otro.' })
        await (await Document.findByPk(id))!.destroy()
        let deleted = await answer(edit, { accept: true, hash: 'x' })
        expect(deleted.status).toBe(409)
        expect(deleted.data.message).toContain('El documento no existe')
    })

    it("Rejects odd data from the AI with a clear message", async () => {
        let id = await create()
        let file = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'privado.png', type: 'image/png', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: luis.id, visibility: 'restricted' })
        let errors: [string, Record<string, unknown>, string][] = [
            ['ver_documento', { id: 999 }, 'El documento no existe'],
            ['ver_documento', { id: -1 }, ''],
            ['ver_documento', { id: '1' }, ''],
            ['buscar_documentos', { texto: '   ' }, ''],
            ['crear_documento', { titulo: '' }, ''],
            ['crear_documento', { titulo: 'x'.repeat(201) }, ''],
            ['crear_documento', { titulo: 'Etiquetas', etiquetas: Array.from({ length: 21 }, (_, index) => `e${index}`) }, ''],
            ['crear_documento', { titulo: 'Texto', texto: 'x'.repeat(200_001) }, ''],
            ['crear_documento', { titulo: '​' }, 'El título es obligatorio'],
            ['crear_adjunto', { id, documento: 'Holguras', archivo_id: file.id, archivo: 'privado' }, 'El archivo no existe'],
            ['crear_adjunto', { id: 999, documento: 'Holguras', archivo_id: file.id, archivo: 'privado' }, 'El documento no existe'],
            ['editar_documento', { id: 999, documento: 'Holguras', resumen: 'x' }, 'El documento no existe'],
            ['editar_documento', { id, documento: '', resumen: 'x' }, ''],
            ['editar_documento', { id, documento: 'Holguras', titulo: '' }, ''],
            ['editar_documento', { id, documento: 'Holguras', estado: 'listo' }, ''],
            ['editar_documento', { id, documento: 'Holguras', tipo: 'x'.repeat(61) }, ''],
            ['quitar_adjunto_documento', { id, documento: 'Holguras', adjunto: '' }, 'Ese adjunto no está en el documento'],
            ['crear_enlace', { id, documento: 'Holguras', destino_id: 999, destino: 'Otro' }, 'El documento no existe'],
            ['crear_enlace', { id, documento: 'Holguras', destino_id: '1', destino: 'Otro' }, ''],
            ['quitar_enlace_documento', { id, documento: 'Holguras', enlace: '' }, 'Ese enlace no está en el documento'],
        ]
        for (const [tool, args, message] of errors) {
            let result = await callTool(ana, tool, args)
            expect(result.isError).withContext(`${tool} ${JSON.stringify(args).slice(0, 80)}`).toBeTrue()
            expect(result.text).withContext(tool).toContain(message)
            expect(result.text).withContext(tool).not.toContain('Error interno')
        }
        expect(await Document.count()).toBe(1)
        expect((await Document.findByPk(id))!.version).toBe(1)
    })

    it("Creates documents with the longest fields and reads them whole", async () => {
        let texto = `# Largo\n\n${'Medida comprobada de 0,15 mm. '.repeat(6600)}`.slice(0, 200_000).trim()
        let id = await create('T'.repeat(200), { resumen: 'r'.repeat(1000), etiquetas: Array.from({ length: 20 }, (_, index) => `${index}`.padEnd(40, 'x')), tipo: 'y'.repeat(60), texto })
        let read = await use<{ title: string, body: string, tags: string[] }>('ver_documento', { id })
        expect([read.title.length, read.body, read.tags.length]).toEqual([200, texto, 20])
    })

    it("Lets the AI of a visitor only read documents", async () => {
        await create()
        await luis.update({ role: 'visitor' })
        let created = await callTool(luis, 'crear_documento', { titulo: 'Nuevo' })
        expect([created.isError, created.text]).toEqual([true, 'El rol del usuario solo permite consultar'])
        expect((await callTool(luis, 'listar_documentos')).isError).toBeFalse()
    })

    it("Shows the queue of proposals only to the roles that can change", async () => {
        let id = await create()
        let proposal = await propose('editar_documento', { id, documento: 'Holguras del PLA', resumen: 'Otro resumen.' })
        expect((await queue(luis)).data.proposals!.map(found => found.id)).toEqual([proposal])

        await luis.update({ role: 'visitor' })
        expect((await queue(luis)).data).toEqual({ username: 'luis', proposals: [] })
        expect((await queue(ana)).data.proposals!.map(found => found.id)).toEqual([proposal])
    })
})
