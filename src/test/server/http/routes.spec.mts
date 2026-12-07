/**
 * Tests del registro de rutas y de los permisos de los tipos de controlador: quién entra en cada ruta y qué rutas
 * reciben archivos y de quién; y de la comprobación de que los cuerpos llegan en UTF-8.
 */
import type { Request, Response } from "express"
import { ROUTES } from "@src/web/routes.server.mjs"
import { HttpController } from "@server/http/HttpController.server.mjs"
import { PageController } from "@server/http/PageController.server.mjs"
import { UploadController } from "@server/http/UploadController.server.mjs"
import type { HttpRequest } from "@server/http/HttpRequest.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { AiAuth } from "@server/ai/AiAuth.server.mjs"
import { AiUploads } from "@server/ai/AiUploads.server.mjs"
import { callController } from "@server/http/callController.server.mjs"
import { LOGIN_URL } from "@lib/api/LoginApi.mjs"
import { HOME_URL } from "@lib/api/HomeApi.mjs"
import { AI_AUTHORIZE_URL, AI_PROPOSAL_URL, AI_UPLOAD_API_URL } from "@lib/api/AiApi.mjs"
import { USERS_API_URL, USERS_URL } from "@lib/api/UsersApi.mjs"
import { ERRORS_API_URL, ERRORS_URL } from "@lib/api/ErrorsApi.mjs"
import { LOGIN_ATTEMPTS_API_URL } from "@lib/api/LoginAttemptsApi.mjs"
import { FILE_DOWNLOAD_API_URL, FILE_LINKS_API_URL, FILES_API_URL, PUBLIC_FILE_URL } from "@lib/api/FilesApi.mjs"

describe("Routes tests", () => {
    let editor = { role: 'editor' } as User
    let admin = { role: 'admin' } as User

    it("Serves every page only with a session, except the login and the pages of the AI", () => {
        let withoutSession = [LOGIN_URL, AI_AUTHORIZE_URL, AI_PROPOSAL_URL]
        for (const [url, route] of Object.entries(ROUTES)) {
            if (route.prototype instanceof PageController && !withoutSession.includes(url)) {
                expect(route.admits(null)).withContext(url).toBeFalse()
            }
        }
        for (const url of withoutSession) {
            expect(ROUTES[url]!.admits(null)).withContext(url).toBeTrue()
        }
    })

    it("Takes to the login the pages that need a session, and from the login to the home with one", async () => {
        expect(await callController(ROUTES[HOME_URL]!, { method: 'GET' })).toEqual({ kind: 'redirect', url: LOGIN_URL })
        expect(await callController(ROUTES[USERS_URL]!, { method: 'GET' })).toEqual({ kind: 'redirect', url: LOGIN_URL })
        expect(await callController(ROUTES[USERS_URL]!, { method: 'GET', user: editor })).toEqual({ kind: 'notFound' })
        expect(await callController(ROUTES[LOGIN_URL]!, { method: 'GET', user: editor })).toEqual({ kind: 'redirect', url: HOME_URL })
    })

    it("Serves the users and errors pages and apis only to admins", () => {
        for (const url of [USERS_URL, USERS_API_URL, ERRORS_URL, ERRORS_API_URL, LOGIN_ATTEMPTS_API_URL]) {
            expect(ROUTES[url]!.admits(editor)).withContext(url).toBeFalse()
            expect(ROUTES[url]!.admits(admin)).withContext(url).toBeTrue()
        }
    })

    it("Serves the file apis with a session and the links without one", () => {
        for (const url of [FILES_API_URL, FILE_DOWNLOAD_API_URL, FILE_LINKS_API_URL]) {
            expect(ROUTES[url]!.admits(null)).withContext(url).toBeFalse()
            expect(ROUTES[url]!.admits(editor)).withContext(url).toBeTrue()
        }
        expect(ROUTES[`${PUBLIC_FILE_URL}/:token`]!.admits(null)).toBeTrue()
    })

    it("Gives every page a view", () => {
        for (const [url, route] of Object.entries(ROUTES)) {
            if (route.prototype instanceof PageController && url !== '/') {
                expect((route as typeof PageController).view).withContext(url).not.toBe('')
            }
        }
    })

    it("Receives files only in the upload routes, and only with a session or with an unused upload link of the AI", () => {
        let uploads = Object.entries(ROUTES).filter(([, route]) => route.prototype instanceof UploadController).map(([url]) => url)
        expect(uploads).toEqual(jasmine.arrayWithExactContents([FILES_API_URL, AI_UPLOAD_API_URL]))
        let request = (user: User | null, id: string) => ({ user, req: { query: { id } } }) as unknown as HttpRequest
        AiAuth.settings = { clientId: 'claude', clientSecret: 'secreto', origin: 'https://www.epistemai.test' }
        let id = AiUploads.create(1, 'foto.png')!
        for (const url of uploads.filter(url => url !== AI_UPLOAD_API_URL)) {
            let route = ROUTES[url] as typeof UploadController
            expect([route.admitsUpload(request(null, id)), route.admitsUpload(request(editor, ''))]).withContext(url).toEqual([false, true])
        }
        let ai = ROUTES[AI_UPLOAD_API_URL] as typeof UploadController
        expect([ai.admitsUpload(request(null, id)), ai.admitsUpload(request(editor, 'otro')), ai.admitsUpload(request(null, ''))]).toEqual([true, false, false])
        AiAuth.settings = null
        expect(ai.admitsUpload(request(null, id))).toBeFalse()
        AiUploads.uploads.clear()
    })

    it("Rejects with a 400 the bodies that are not UTF-8 and accepts the ones that are", () => {
        let check = (bytes: Buffer) => HttpController.checkUtf8({} as Request, {} as Response, bytes)
        for (const bytes of [Buffer.from([0x4C, 0xE1, 0x6D, 0x70]), Buffer.from('{"name":"L\xe1mparas"}', 'latin1'), Buffer.from([0xF0, 0x9F, 0x8E])]) {
            expect(() => check(bytes)).withContext(bytes.toString('hex')).toThrow(jasmine.objectContaining({ status: 400 }))
        }
        for (const body of ['{"name":"Lámparas 12,50 € 🎄"}', 'name=L%C3%A1mparas', '']) {
            expect(() => check(Buffer.from(body, 'utf-8'))).withContext(body).not.toThrow()
        }
    })
})
