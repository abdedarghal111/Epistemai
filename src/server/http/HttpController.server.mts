/**
 * Controlador del servidor HTTP: configura express, recibe cada petición y decide quién la atiende (el controlador de
 * su url en el registro de rutas, @see /src/web/routes.server.mts, o los ficheros estáticos de dist/frontend).
 */
import express, { Express, NextFunction, Request, Response } from 'express'
import http from 'http'
import https from 'https'
import { createHash } from 'crypto'
import { isUtf8 } from 'buffer'
import { existsSync, globSync, readFileSync } from 'fs'
import { extname, posix, resolve } from 'path'
import helmet from 'helmet'
import { FRONTEND_DIST_PATH, NOT_FOUND_PAGE_FILE_PATH } from '@server/core/paths.server.mjs'
import { SessionController } from '@server/auth/SessionController.server.mjs'
import { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import { Logger } from '@server/core/Logger.server.mjs'
import { RequestQueue } from '@server/core/RequestQueue.server.mjs'
import { ModelError } from '@server/database/ModelError.server.mjs'
import { getGlobalDotEnvInstance } from '@server/utils/DotEnvManager.server.mjs'
import type { Controller, ControllerResponse } from '@server/http/Controller.server.mjs'
import { UploadController } from '@server/http/UploadController.server.mjs'
import { ROUTES } from '@src/web/routes.server.mjs'

// la HttpRequest que se crea para cada petición
declare global {
    namespace Express {
        interface Request {
            httpRequest: HttpRequest
        }
    }
}

export class HttpController {
    /** Los ficheros .html que se sirven por su url con la extensión. */
    static readonly HTML_FILES: string[] = []

    /** Las conexiones abiertas a la vez como máximo. */
    static readonly MAX_CONNECTIONS = 10000
    /** Lo máximo que puede estar una conexión sin tráfico, en milisegundos. */
    static readonly IDLE_TIMEOUT_MS = 10 * 1000
    /** El tamaño máximo de un cuerpo JSON, en bytes. */
    static readonly MAX_JSON_BYTES = 100 * 1024

    /** La aplicación de express (se crea de nuevo en cada init). */
    static app: Express
    /** El servidor que la sirve, HTTP o HTTPS (se crea de nuevo en cada init). */
    static server: http.Server

    /**
     * Inicia el servidor: comprueba la web compilada, crea la aplicación y aplica toda la configuración en orden.
     *
     * Sin certificado, la sirve por HTTP en HTTP_SERVER_HOST:HTTP_SERVER_PORT; con él, por HTTPS en
     * HTTP_SERVER_HOST:HTTPS_SERVER_PORT.
     *
     * @param certificate - El certificado y su clave, en PEM
     */
    static async init(certificate?: { cert: string, key: string }) {
        let dotenv = await getGlobalDotEnvInstance()
        let trustProxy = await dotenv.getBoolean('TRUST_PROXY')
        let host = await dotenv.getString('HTTP_SERVER_HOST')

        // la web compilada
        if (!existsSync(FRONTEND_DIST_PATH) || !existsSync(NOT_FOUND_PAGE_FILE_PATH)) {
            throw new Error('FATAL: La web no está compilada', {
                cause: `No existe ${NOT_FOUND_PAGE_FILE_PATH}, ejecuta "pnpm run build" (o "pnpm run dev") antes de arrancar el servidor`
            })
        }

        if (!SessionController.initialized) {
            throw new Error('FATAL: Sesiones sin iniciar', {
                cause: 'Hay que llamar a SessionController.init() antes de HttpController.init()'
            })
        }

        HttpController.app = express()
        // las rutas de la API, solo tal cual: con sus minúsculas y sin barra final
        HttpController.app.set('case sensitive routing', true)
        HttpController.app.set('strict routing', true)
        // con TRUST_PROXY, la IP, el protocolo y el dominio salen de las cabeceras X-Forwarded-* del proxy anterior
        if (trustProxy) {
            HttpController.app.set('trust proxy', 1)
        }

        // la configuración, en el orden que sigue cada petición
        HttpController.setupRequests()
        HttpController.setupSecurity()
        if (certificate) {
            await HttpController.setupHostname()
        }
        HttpController.setupBody()
        HttpController.setupControllers()
        HttpController.setupWeb()
        HttpController.setupNotFound()
        HttpController.setupErrors()

        Logger.info('Iniciando el servidor HTTP')
        if (trustProxy) {
            Logger.info('TRUST_PROXY activado: se usan las cabeceras X-Forwarded-* del proxy', 2)
        }

        // lo máximo que tardan en llegar las cabeceras y la petición entera (con la subida de archivos), comprobado
        // cada medio segundo
        let timeouts = { headersTimeout: 5 * 1000, requestTimeout: 5 * 60 * 1000, connectionsCheckingInterval: 500 }
        if (certificate) {
            let httpsPort = await dotenv.getInt('HTTPS_SERVER_PORT')
            HttpController.server = https.createServer({ ...certificate, ...timeouts, handshakeTimeout: 5 * 1000 }, HttpController.app)
            HttpController.server.maxConnections = HttpController.MAX_CONNECTIONS
            HttpController.server.timeout = HttpController.IDLE_TIMEOUT_MS
            await HttpController.listen(HttpController.server, httpsPort, host)
            Logger.success(`Servidor HTTPS iniciado correctamente en https://${host}:${httpsPort}`, 2)
        } else {
            let port = await dotenv.getInt('HTTP_SERVER_PORT')
            HttpController.server = http.createServer(timeouts, HttpController.app)
            HttpController.server.maxConnections = HttpController.MAX_CONNECTIONS
            HttpController.server.timeout = HttpController.IDLE_TIMEOUT_MS
            await HttpController.listen(HttpController.server, port, host)
            Logger.success(`Servidor HTTP iniciado correctamente en http://${host}:${port}`, 2)
        }
    }

    /**
     * Pone un servidor a escuchar
     *
     * @param server - El servidor
     * @param port - El puerto
     * @param host - La IP
     */
    static listen(server: http.Server, port: number, host: string) {
        return new Promise<void>((resolve, reject) => {
            server.once('error', reject)
            server.listen(port, host, resolve)
        })
    }

    /**
     * Cambia el certificado del servidor HTTPS sin reiniciarlo
     *
     * @param certificate - El certificado y su clave, en PEM
     */
    static setCertificate(certificate: { cert: string, key: string }) {
        if (HttpController.server instanceof https.Server) {
            HttpController.server.setSecureContext(certificate)
        }
    }

    /**
     * Detiene el servidor: deja de aceptar peticiones y espera a que terminen las que están en curso (se vuelve a arrancar con init)
     */
    static async stop() {
        await new Promise<void>((resolve, reject) => {
            HttpController.server.close((error) => error ? reject(error) : resolve())
        })
        Logger.info('Servidor HTTP detenido')
    }

    /**
     * Seguridad: sin X-Powered-By, las cabeceras de helmet (con HSTS), Permissions-Policy y el bloqueo de las peticiones
     * que modifican datos desde otra web (CSRF)
     */
    static setupSecurity() {
        let app = HttpController.app
        app.disable('x-powered-by')

        // solo se indica lo que cambia respecto a los valores por defecto de helmet
        app.use(
            helmet({
                contentSecurityPolicy: {
                    directives: {
                        frameAncestors: ["'none'"],
                        // los scripts de la web y los pocos que Astro deja en línea (p. ej. el que monta las islas)
                        scriptSrc: ["'self'", ...HttpController.inlineScriptHashes()],
                        styleSrc: ["'self'", "'unsafe-inline'"],
                        fontSrc: ["'self'"],
                        upgradeInsecureRequests: null,
                    },
                },
                xFrameOptions: { action: 'deny' },
            })
        )
        // la web no usa la cámara, el micrófono, la ubicación ni el pago
        app.use((req, res, next) => {
            res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
            next()
        })

        // CSRF: el navegador indica en Sec-Fetch-Site desde dónde sale la petición; si otra web intenta enviar
        // un POST, PUT, PATCH o DELETE (p. ej. un formulario oculto que cierra la sesión), se rechaza
        app.use((req, res, next) => {
            let site = req.headers['sec-fetch-site']
            let readOnly = req.method === 'GET' || req.method === 'HEAD'
            let sameSite = site === undefined || site === 'same-origin' || site === 'none'
            if (!readOnly && !sameSite) {
                return res.status(403).json({ message: 'Petición desde otro sitio no permitida' })
            }
            next()
        })
    }

    /**
     * Los hashes (para la CSP) de los scripts en línea de las páginas que ha generado Astro: solo esos exactamente
     *
     * @returns Cada hash como 'sha256-...' (con comillas)
     */
    static inlineScriptHashes(): string[] {
        let hashes = new Set<string>()
        for (let file of globSync('**/*.html', { cwd: FRONTEND_DIST_PATH })) {
            let html = readFileSync(resolve(FRONTEND_DIST_PATH, file), 'utf-8')
            // los <script> sin src y que se ejecutan (los de datos, como application/ld+json, no cuentan)
            for (let [, attributes, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
                if (code!.length > 0 && !/\bsrc=/.test(attributes!) && !/type="application\/(ld\+)?json"/.test(attributes!)) {
                    hashes.add(`'sha256-${createHash('sha256').update(code!).digest('base64')}'`)
                }
            }
        }
        return [...hashes]
    }

    /**
     * Peticiones: crea la HttpRequest de cada una
     */
    static setupRequests() {
        HttpController.app.use((req, res, next) => {
            req.httpRequest = new HttpRequest(req, res)
            next()
        })
    }

    /**
     * Dominio: redirige (301) a www. + SERVER_HOSTNAME lo que llega con otro nombre
     */
    static async setupHostname() {
        let dotenv = await getGlobalDotEnvInstance()
        let hostname = `www.${(await dotenv.getString('SERVER_HOSTNAME')).toLowerCase()}`
        let httpsPort = await dotenv.getInt('HTTPS_SERVER_PORT')
        let origin = `https://${hostname}${httpsPort === 443 ? '' : `:${httpsPort}`}`
        // se compara la cabecera Host entera (el dominio, con o sin su puerto) y no req.hostname, que la corta en los
        // dos puntos y daría por bueno un Host como "www.dominio:443@otro.com"
        let hosts = [hostname, `${hostname}:${httpsPort}`]
        HttpController.app.use((req, res, next) => {
            if (!hosts.includes(req.headers.host?.toLowerCase() ?? '')) {
                return res.redirect(301, `${origin}${req.originalUrl}`)
            }
            next()
        })
    }

    /**
     * Cuerpo: responde 404 a OPTIONS (desvelaría los métodos de cada ruta) y convierte el cuerpo en request.body
     * (JSON con Content-Type: application/json; en el POST de una ruta con UploadController, un Buffer con los tipos y
     * el tamaño de su upload, solo si la petición puede entrar en la ruta; en el POST de una ruta con formBody, también
     * el formulario; cualquier otro cuerpo queda sin leer). Un JSON o un formulario que no está en UTF-8 da 400.
     */
    static setupBody() {
        let app = HttpController.app
        app.options(/.*/, (req) => {
            req.httpRequest.notFound()
        })

        for (const [url, RouteController] of Object.entries(ROUTES)) {
            if (RouteController.prototype instanceof UploadController) {
                let { types, limit } = (RouteController as typeof UploadController).upload
                app.post(url, HttpController.admit(RouteController as typeof UploadController),HttpController.limitBody(limit), express.raw({ type: [...types], limit }))
            }
            if (RouteController.formBody) {
                let limit = HttpController.MAX_JSON_BYTES
                app.post(url, HttpController.limitBody(limit), express.urlencoded({ extended: false, limit, verify: HttpController.checkUtf8 }))
            }
        }
        app.use(HttpController.limitBody(HttpController.MAX_JSON_BYTES), express.json({ limit: HttpController.MAX_JSON_BYTES, verify: HttpController.checkUtf8 }))
    }

    /**
     * Comprueba que un cuerpo de texto (JSON o formulario) está en UTF-8 válido
     *
     * @param req - La petición
     * @param res - La respuesta
     * @param body - Los bytes del cuerpo
     * @throws Error con estado 400 si no es UTF-8 válido (se responde 400 sin leerlo)
     */
    static checkUtf8(req: Request, res: Response, body: Buffer) {
        if (!isUtf8(body)) {
            throw Object.assign(new Error('El cuerpo no está en UTF-8'), { status: 400 })
        }
    }

    /**
     * Middleware que responde 413 y cierra la conexión, sin leer el cuerpo, si su Content-Length pasa del límite (si
     * el cuerpo ya se ha leído, no hace nada)
     *
     * @param limit - El tamaño máximo del cuerpo, en bytes
     */
    static limitBody(limit: number) {
        return (req: Request, res: Response, next: NextFunction) => {
            if (req.body === undefined && Number(req.headers['content-length']) > limit) {
                res.set('Connection', 'close')
                return next(Object.assign(new Error('Cuerpo demasiado grande'), { status: 413 }))
            }
            next()
        }
    }

    /**
     * Middleware que carga la sesión de la petición y responde 404 si no puede subir un archivo a una ruta
     *
     * @param route - El controlador de la ruta
     */
    static admit(route: typeof UploadController) {
        return async (req: Request, res: Response, next: NextFunction) => {
            await SessionController.load(req.httpRequest)
            if (!route.admitsUpload(req.httpRequest)) {
                return req.httpRequest.notFound()
            }
            next()
        }
    }

    /**
     * Controladores: cada petición a una url de ROUTES, con el cuerpo ya recibido, espera su turno en la cola (@see
     * RequestQueue), carga su sesión (si no se ha cargado ya), la atiende una instancia nueva de su controlador y se
     * envía lo que este responda
     */
    static setupControllers() {
        for (const [url, RouteController] of Object.entries(ROUTES)) {
            HttpController.app.all(url, RequestQueue.middleware, async (req: Request) => {
                let request = req.httpRequest
                if (request.user === null) {
                    await SessionController.load(request)
                }
                let response = await new RouteController(request).run()
                HttpController.send(request, response)
            })
        }
    }

    /**
     * Envía lo que ha respondido un controlador
     *
     * @param request - La petición
     * @param response - Lo que ha respondido su controlador
     */
    static send(request: HttpRequest, response: ControllerResponse) {
        switch (response.kind) {
            case 'page':
                request.res.set('Cache-Control', 'no-store')
                request.page(response.file)
                break
            case 'json':
                // las respuestas de la API no se guardan en caché
                request.res.set('Cache-Control', 'no-store')
                request.json(response.status, response.data)
                break
            case 'redirect':
                request.redirect(response.url)
                break
            case 'file':
                request.res.set('Cache-Control', 'no-store')
                // el archivo abierto como página no ejecuta nada ni carga otros recursos
                request.res.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox")
                let alTerminar = (error?: Error) => {
                    if (error && !request.res.headersSent) {
                        request.notFound()
                    }
                }
                if (response.type) {
                    request.res.sendFile(response.path, { headers: { 'Content-Type': response.type } }, alTerminar)
                } else {
                    request.res.download(response.path, response.name, alTerminar)
                }
                break
            case 'sent':
                break
            case 'notFound':
                request.notFound()
                break
        }
    }

    /**
     * Los ficheros estáticos de la web que genera Astro (dist/frontend): el CSS, el JS y las fotos de /assets, las
     * fuentes y los iconos; el CSS y el JS, comprimidos si el navegador lo acepta. Las páginas (.html) no se sirven
     * aquí, salvo HTML_FILES: las sirven sus controladores del registro de rutas.
     */
    static setupWeb() {
        let app = HttpController.app
        let web = FRONTEND_DIST_PATH

        app.use((req, res, next) => {
            // solo urls limpias: express.static descodifica y normaliza la ruta, así que sin esto /%2e%2e o
            // /users%2Ehtml llegarían a otros ficheros
            let path = req.path
            if (path.includes('%') || posix.normalize(path) !== path) {
                return req.httpRequest.notFound()
            }

            // ninguna página ni fichero comprimido por su url, salvo HTML_FILES
            if (/\.(html|br|gz)$/.test(path) && !HttpController.HTML_FILES.includes(path)) {
                return req.httpRequest.notFound()
            }
            next()
        })

        // el CSS, el JS y las fotos llevan hash en el nombre: el navegador los puede guardar para siempre
        app.use('/assets', HttpController.compressed(resolve(web, 'assets')), express.static(resolve(web, 'assets'), { immutable: true, maxAge: '1y' }))
        // HTML_FILES se comprueban en cada visita; el resto (fuentes, iconos...) se guarda una semana
        app.use(HttpController.compressed(web), express.static(web, {
            index: false,
            redirect: false,
            setHeaders: (res, file) => {
                if (!/\.html(\.br|\.gz)?$/.test(file)) {
                    res.set('Cache-Control', 'public, max-age=604800')
                }
            },
        }))
    }

    /**
     * Middleware que envía la versión comprimida al compilar (.br o .gz) de un HTML, CSS o JS, la mejor que acepte el
     * navegador; el fichero lo envía después express.static
     *
     * @param dir - La carpeta de los ficheros
     */
    static compressed(dir: string) {
        return (req: Request, res: Response, next: NextFunction) => {
            if (req.method !== 'GET' && req.method !== 'HEAD') {
                return next()
            }

            let file = req.path
            if (!/^(\/[\w.-]+)+\.(html|css|js)$/.test(file) || file.includes('..')) {
                return next()
            }
            res.vary('Accept-Encoding')

            let encoding = req.acceptsEncodings('br', 'gzip')
            if (!encoding) {
                return next()
            }
            let compressedFile = `${file}.${encoding === 'br' ? 'br' : 'gz'}`
            if (!existsSync(resolve(dir, `.${compressedFile}`))) {
                return next()
            }

            // el tipo del fichero original, no el del comprimido
            res.type(extname(file))
            res.set('Content-Encoding', encoding)
            req.url = compressedFile
            next()
        }
    }

    /**
     * 404: lo que no ha atendido nadie (la página 404, o JSON si se pidió JSON)
     */
    static setupNotFound() {
        HttpController.app.use((req) => {
            req.httpRequest.notFound()
        })
    }

    /**
     * Errores: los 4xx se responden sin registrarlos, los demás se registran y dan 500; nunca se manda la traza
     */
    static setupErrors() {
        HttpController.app.use((err: Error & { status?: number }, req: Request, res: Response, next: NextFunction) => {
            if (res.headersSent) {
                return next(err)
            }

            if (err instanceof ModelError) {
                return res.status(err.status).json({ message: err.message })
            }

            if (err.status !== undefined && err.status >= 400 && err.status < 500) {
                return res.status(err.status).json({ message: 'Petición no válida' })
            }

            Logger.logError(err, 'SERVER ERROR', `${req.method} ${req.httpRequest.path} · ${req.httpRequest.user?.username ?? 'sin sesión'}`)
            res.status(500).json({ message: 'Error interno del servidor' })
        })
    }
}

export default HttpController
