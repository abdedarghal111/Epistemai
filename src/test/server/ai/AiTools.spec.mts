/**
 * Tests de las herramientas del conector de la IA (AiTools) a través de su manejador MCP, con una base de datos en
 * memoria: la lista de herramientas, lo que devuelve cada una con el usuario del token, los errores, los datos de
 * entrada raros (tipos y valores fuera de rango), los archivos que se ven o se leen, el registro de su uso y la
 * comprobación de los tokens del servidor MCP.
 */
import { DatabaseController } from "@server/database/DatabaseController.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { UPLOADS_FOLDER_PATH } from "@server/core/paths.server.mjs"
import { randomBytes } from "crypto"
import { readFileSync, rmSync } from "fs"
import { mkdir, rm, writeFile } from "fs/promises"
import { tmpdir } from "os"
import { dirname, resolve } from "path"
import sharp from "sharp"
import { AiLog } from "@server/ai/AiLog.server.mjs"
import { AiAuth } from "@server/ai/AiAuth.server.mjs"
import { RECENT_CALLS, TOOLS } from "@server/ai/AiTools.server.mjs"
import { AI_IMAGE_SIDE, AI_MAX_TEXT } from "@server/ai/tools/FileTools.server.mjs"
import { AiMcpController } from "@routes/mcp/route.server.mjs"
import { callTool as callToolAs, rpc as rpcAs } from "@src/test/server/ai/callTool.server.mjs"

describe("AI tools tests", () => {
    let user: User

    beforeAll(() => {
        DatabaseController.init(':memory:')
    })

    beforeEach(async () => {
        await DatabaseController.sequelize.sync({ force: true })
        user = await User.create({ username: 'ana', password: 'x', role: 'editor' })
        RECENT_CALLS.clear()
        AiLog.filePath = resolve(tmpdir(), `epistemai-ai-log-${process.pid}-tools.jsonl`)
        rmSync(AiLog.filePath, { force: true })
    })

    afterAll(async () => {
        rmSync(AiLog.filePath, { force: true })
        await DatabaseController.sequelize.close()
    })

    /**
     * Envía un mensaje JSON-RPC al manejador MCP con el usuario del test
     */
    function rpc(method: string, params: Record<string, unknown> = {}) {
        return rpcAs(user, method, params)
    }

    /**
     * Usa una herramienta con el usuario del test
     */
    function callTool(name: string, args: Record<string, unknown> = {}) {
        return callToolAs(user, name, args)
    }

    /**
     * Registra un archivo de la biblioteca sin su contenido en el disco
     */
    function storedFile(name: string) {
        return StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name, type: 'application/octet-stream', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: user.id })
    }

    it("Lists every tool with its title, its description and how it acts", async () => {
        let { status, body } = await rpc('tools/list')
        expect(status).toBe(200)
        let tools = body.result.tools as { name: string, title: string, description: string, annotations: Record<string, unknown> }[]
        expect(tools.map(tool => tool.name)).toEqual(TOOLS.map(tool => tool.name))
        for (const tool of tools) {
            let kind = TOOLS.find(item => item.name === tool.name)!.kind
            expect(tool.title).withContext(tool.name).toBeTruthy()
            expect(tool.description).withContext(tool.name).toBeTruthy()
            expect(tool.annotations).withContext(tool.name).toEqual(jasmine.objectContaining({ readOnlyHint: kind === 'read', destructiveHint: kind === 'proposal' }))
        }
        for (const tool of TOOLS) {
            expect(tool.describe !== undefined).withContext(tool.name).toBe(tool.kind === 'proposal')
            // solo crean al momento las que se llaman crear_…; las que cambian o borran proponen
            expect(tool.kind === 'write').withContext(tool.name).toBe(tool.name.startsWith('crear_'))
        }
    })

    it("Answers with the data of the portal and logs each use", async () => {
        let file = await storedFile('notas.txt')

        let list = JSON.parse((await callTool('listar_archivos')).text)
        expect(list.files.map((item: { id: number }) => item.id)).toEqual([file.id])
        expect(JSON.parse((await callTool('ver_cola')).text).pendientes).toEqual([])

        let log = readFileSync(AiLog.filePath, 'utf-8').trim().split('\n').map(line => JSON.parse(line))
        expect(log.map(entry => [entry.userId, entry.username, entry.event, entry.tool, entry.args, entry.ok])).toEqual([
            [user.id, 'ana', 'tool', 'listar_archivos', {}, true],
            [user.id, 'ana', 'tool', 'ver_cola', {}, true],
        ])
    })

    it("Shows the images, reads the texts and lists only the files the user can see", async () => {
        let luis = await User.create({ username: 'luis', password: 'x', role: 'editor' })
        let folder = `test-ai-${process.pid}`
        let save = async (name: string, type: string, data: Buffer, fields: Record<string, unknown> = {}) => {
            let file = await StoredFile.create({ key: randomBytes(16).toString('hex'), folder, name, type, bytes: data.length, sha256: randomBytes(32).toString('hex'), uploadedById: user.id, ...fields })
            await mkdir(dirname(file.path), { recursive: true })
            await writeFile(file.path, data)
            return file
        }
        try {
            let big = await sharp({ create: { width: 4000, height: 1000, channels: 3, background: '#2f5d46' } }).png().toBuffer()
            let photo = await save('lampara restaurante.png', 'image/png', big)
            let notes = await save('medidas.txt', 'text/plain', Buffer.from(`Medidas: 20 cm ñ 🎄\n${'x'.repeat(AI_MAX_TEXT)}`))
            let archive = await save('copia.zip', 'application/octet-stream', Buffer.from('PK copia'))
            await save('privada.png', 'image/png', big, { uploadedById: luis.id, visibility: 'restricted' })

            let image = (await rpc('tools/call', { name: 'ver_archivo', arguments: { id: photo.id } })).body.result
            expect(JSON.parse(image.content[0].text)).toEqual({ id: photo.id, name: 'lampara restaurante.png', type: 'image/png', bytes: big.length })
            expect(image.content[1].type).toBe('image')
            expect(image.content[1].mimeType).toBe('image/webp')
            let size = await sharp(Buffer.from(image.content[1].data, 'base64')).metadata()
            expect([size.width, size.height]).toEqual([AI_IMAGE_SIDE, AI_IMAGE_SIDE / 4])

            let text = (await rpc('tools/call', { name: 'ver_archivo', arguments: { id: notes.id } })).body.result
            expect(JSON.parse(text.content[0].text).recortado).toBe(`${'Medidas: 20 cm ñ 🎄\n'.length} caracteres más`)
            expect(text.content[1].text.startsWith('Medidas: 20 cm ñ 🎄\n')).toBeTrue()
            expect(text.content[1].text.length).toBe(AI_MAX_TEXT)

            expect(JSON.parse((await callTool('ver_archivo', { id: archive.id })).text).mensaje).toBe('Este tipo de archivo no se puede ver ni leer')
            expect(await callTool('ver_archivo', { id: 999 })).toEqual({ text: 'El archivo no existe', isError: true })
            let hidden = (await StoredFile.findOne({ where: { name: 'privada.png' } }))!
            expect(await callTool('ver_archivo', { id: hidden.id })).toEqual({ text: 'El archivo no existe', isError: true })

            let list = JSON.parse((await callTool('listar_archivos', { ordenar_por: 'name' })).text)
            expect(list.files.map((file: { name: string }) => file.name)).toEqual(['copia.zip', 'lampara restaurante.png', 'medidas.txt'])
            expect(JSON.parse((await callTool('listar_archivos', { filtros: { type: 'image/png' } })).text).files.length).toBe(1)
        } finally {
            await rm(resolve(UPLOADS_FOLDER_PATH, folder), { recursive: true, force: true })
        }
    })

    it("Answers errors without breaking", async () => {
        expect(await callTool('ver_archivo', { id: 999 })).toEqual({ text: 'El archivo no existe', isError: true })
        expect((await callTool('ver_archivo', { id: 'uno' })).isError).toBeTrue()

        let { body } = await rpc('tools/call', { name: 'borrar_todo', arguments: {} })
        expect(body.error ?? body.result.isError).toBeTruthy()
    })

    it("Rejects ids that are not a positive whole number", async () => {
        let file = await storedFile('notas.txt')
        let wrong: unknown[] = [0, -1, 1.5, String(file.id), `${file.id} OR 1=1`, null, true, [file.id], 2 ** 53, 1e308, Number.MAX_SAFE_INTEGER]
        for (const id of wrong) {
            expect((await callTool('ver_archivo', { id })).isError).withContext(JSON.stringify(id)).toBeTrue()
        }
        expect((await callTool('ver_archivo')).isError).toBeTrue()
        expect(await callTool('ver_archivo', { id: file.id + 1 })).toEqual({ text: 'El archivo no existe', isError: true })
    })

    it("Rejects arguments that are not an object", async () => {
        for (const args of ['texto', ['texto'], 5]) {
            let { body } = await rpc('tools/call', { name: 'ver_archivo', arguments: args })
            expect(body.error ?? body.result.isError).withContext(JSON.stringify(args)).toBeTruthy()
        }
    })

    it("Logs one line per use, with only the known arguments", async () => {
        await callTool('ver_archivo', { id: 999, admin: true, userId: 99 })
        await callTool('listar_archivos', { id: 1, sql: 'DROP TABLE files' })

        let lines = readFileSync(AiLog.filePath, 'utf-8').split('\n').filter(line => line !== '')
        let log = lines.map(line => JSON.parse(line))
        expect(log.map(entry => [entry.userId, entry.tool, entry.args])).toEqual([
            [user.id, 'ver_archivo', { id: 999 }],
            [user.id, 'listar_archivos', {}],
        ])
    })

    it("Accepts only valid access tokens of existing users", async () => {
        AiAuth.settings = { clientId: 'claude', clientSecret: 'secreto', origin: 'https://www.epistemai.test' }
        let request = AiAuth.checkAuthorize({
            response_type: 'code', client_id: 'claude', redirect_uri: AiAuth.REDIRECT_URIS[0], code_challenge: 'c'.repeat(43), code_challenge_method: 'S256',
        }, 'https://www.epistemai.test/hash/mcp')!
        AiAuth.grants.clear()
        let code = new URL(AiAuth.approve(request, user.id)).searchParams.get('code')!
        AiAuth.codes.get(code)!.codeChallenge = (await import('crypto')).createHash('sha256').update('v'.repeat(43)).digest('base64url')
        let tokens = AiAuth.exchangeCode(code, request.redirectUri, 'v'.repeat(43), null)!

        let info = await AiMcpController.verifyAccessToken(tokens.access_token)
        expect((info.extra!.user as User).id).toBe(user.id)
        expect(info.resource?.toString()).toBe('https://www.epistemai.test/hash/mcp')
        // el mensaje va en la cabecera WWW-Authenticate, que solo admite ASCII
        await expectAsync(AiMcpController.verifyAccessToken('inventado')).toBeRejectedWith(jasmine.objectContaining({ message: 'Invalid token' }))

        await user.destroy()
        await expectAsync(AiMcpController.verifyAccessToken(tokens.access_token)).toBeRejected()
        AiAuth.settings = null
    })
})
