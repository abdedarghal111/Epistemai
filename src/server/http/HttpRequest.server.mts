/**
 * Petición HTTP: envuelve la petición y la respuesta de express con lo básico de cada petición.
 *
 * HttpController crea una por petición en req.httpRequest.
 */
import type { Request, Response } from 'express'
import type { User } from '@server/database/models/User.server.mjs'
import { CookieParser, type SendCookie } from '@server/auth/CookieParser.mjs'
import { NOT_FOUND_PAGE_FILE_PATH } from '@server/core/paths.server.mjs'

export class HttpRequest {
    /** La petición de express. */
    readonly req: Request
    /** La respuesta de express. */
    readonly res: Response
    /** Las cookies recibidas. */
    readonly cookies: CookieParser
    /** El usuario con la sesión iniciada, o null (se carga en las rutas con controlador). */
    user: User | null = null
    /** El id de la sesión de la cookie, si su firma es válida, o null (lo carga SessionController). */
    sessionId: string | null = null

    /**
     * @param req - La petición de express
     * @param res - La respuesta de express
     */
    constructor(req: Request, res: Response) {
        this.req = req
        this.res = res
        this.cookies = new CookieParser(req.headers.cookie)
    }

    /** El método HTTP (GET, POST...). */
    get method(): string {
        return this.req.method
    }

    /** La ruta pedida completa, sin la query (ej: "/aviso-legal" o "/favicon.ico"). */
    get path(): string {
        // originalUrl, porque req.path pierde el prefijo dentro de app.use('/landing', ...)
        return new URL(this.req.originalUrl, 'http://localhost').pathname
    }

    /** La IP del cliente. */
    get ip(): string {
        return this.req.ip ?? ''
    }

    /** El cuerpo parseado (JSON o formulario), sin validar. */
    get body(): unknown {
        return this.req.body
    }

    /** Si pide JSON en vez de HTML (cabecera Accept). */
    get wantsJson(): boolean {
        return this.req.accepts(['html', 'json']) === 'json'
    }

    /**
     * Responde JSON con un estado
     *
     * @param status - El estado HTTP
     * @param data - Los datos a enviar
     */
    json(status: number, data: unknown) {
        this.res.status(status).json(data)
    }

    /**
     * Responde un mensaje en JSON ({ message })
     *
     * @param status - El estado HTTP
     * @param message - El mensaje
     */
    message(status: number, message: string) {
        this.json(status, { message })
    }

    /**
     * Responde 404, igual que una ruta que no existe: la página 404 (comprimida si el navegador lo acepta) o, si pidió
     * JSON, el mensaje
     */
    notFound() {
        if (this.wantsJson) {
            return this.message(404, 'No encontrado')
        }
        this.page(NOT_FOUND_PAGE_FILE_PATH, 404)
    }

    /**
     * Responde una página generada por Astro, en su versión comprimida (.br o .gz) si el navegador lo acepta
     *
     * @param file - La ruta del fichero .html
     * @param status - El estado HTTP
     */
    page(file: string, status = 200) {
        let res = this.res.status(status).vary('Accept-Encoding')
        let encoding = this.req.acceptsEncodings('br', 'gzip')
        if (!encoding) {
            return res.sendFile(file)
        }
        // el tipo del fichero original, no el del comprimido
        res.type('html').set('Content-Encoding', encoding)
        res.sendFile(`${file}.${encoding === 'br' ? 'br' : 'gz'}`)
    }

    /**
     * Redirige a otra url (303)
     *
     * @param url - La url de destino
     */
    redirect(url: string) {
        this.res.redirect(303, url)
    }

    /**
     * Añade una cookie a la respuesta
     *
     * @param cookie - La cookie a enviar
     */
    setCookie(cookie: SendCookie) {
        this.res.append('Set-Cookie', cookie.toString())
    }
}
