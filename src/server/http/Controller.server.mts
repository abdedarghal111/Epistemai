/**
 * Plantilla de los controladores de las rutas (@see /src/web/routes.server.mts), en dos partes:
 *  - La estática, de la ruta: si exige sesión o el rol admin (admits()).
 *  - La instancia, de cada petición: HttpController crea una por petición y llama a run(), que decide qué
 *    responder y lo devuelve (@see ControllerResponse); HttpController es quien lo envía.
 *
 * Por defecto, todos los métodos responden 404, igual que una ruta que no existe. Cada tipo de controlador hereda de
 * esta clase (@see PageController, ApiController y UploadController) y cada controlador, de su tipo, sobrescribiendo
 * lo que necesite: requiresSession, requiresAdmin, allowed() o los métodos HTTP que atiende.
 */
import type { HttpRequest } from '@server/http/HttpRequest.server.mjs'
import type { User } from '@server/database/models/User.server.mjs'

/** Lo que responde un controlador; HttpController lo envía. */
export type ControllerResponse =
    | { kind: 'page', file: string }
    | { kind: 'json', status: number, data: unknown }
    | { kind: 'redirect', url: string }
    | { kind: 'file', path: string, name: string, type?: string }
    // el controlador ya ha enviado la respuesta él mismo
    | { kind: 'sent' }
    | { kind: 'notFound' }

/** Método HTTP que puede atender un controlador. */
type Method = typeof Controller.METHODS[number]

export class Controller {
    /** Métodos HTTP que puede atender un controlador (el resto da 404). */
    static readonly METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

    /** Exige sesión iniciada en toda la ruta (sin ella, la ruta da 404). */
    static readonly requiresSession: boolean = false

    /** Exige sesión de un usuario con el rol admin en toda la ruta (si no, la ruta da 404). */
    static readonly requiresAdmin: boolean = false

    /** Lee el cuerpo de sus POST como formulario (application/x-www-form-urlencoded) además de como JSON. */
    static readonly formBody: boolean = false

    /** La petición que atiende esta instancia. */
    readonly request: HttpRequest

    /**
     * @param request - La petición que atiende
     */
    constructor(request: HttpRequest) {
        this.request = request
    }

    /**
     * Si un usuario puede entrar en la ruta según requiresSession y requiresAdmin
     *
     * @param user - El usuario con la sesión iniciada, o null
     */
    static admits(user: User | null): boolean {
        if (this.requiresAdmin) {
            return user?.role === 'admin'
        }
        return !this.requiresSession || user !== null
    }

    /** La parte estática del controlador concreto (requiresSession...). */
    get route(): typeof Controller {
        return this.constructor as typeof Controller
    }

    /**
     * Atiende la petición: comprueba si puede entrar y la pasa al método de la clase de su método HTTP
     *
     * @returns Lo que hay que responder
     */
    async run(): Promise<ControllerResponse> {
        if (!(await this.allowed())) {
            return this.notFound()
        }

        // las respuestas privadas no se guardan en caché
        if (this.route.requiresSession || this.route.requiresAdmin) {
            this.request.res.set('Cache-Control', 'no-store')
        }

        let method = this.request.method as Method
        if (!Controller.METHODS.includes(method)) {
            return this.notFound()
        }
        return await this[method]()
    }

    /**
     * Si la petición puede entrar en la ruta: por defecto, lo que diga admits() con su usuario
     *
     * @returns true si puede entrar; si no, la ruta da 404
     */
    async allowed(): Promise<boolean> {
        return this.route.admits(this.request.user)
    }

    /**
     * Atiende un GET
     */
    async GET(): Promise<ControllerResponse> {
        return this.notFound()
    }

    /**
     * Atiende un HEAD: por defecto, lo mismo que GET (express envía solo las cabeceras)
     */
    async HEAD(): Promise<ControllerResponse> {
        return this.GET()
    }

    /**
     * Atiende un POST
     */
    async POST(): Promise<ControllerResponse> {
        return this.notFound()
    }

    /**
     * Atiende un PUT
     */
    async PUT(): Promise<ControllerResponse> {
        return this.notFound()
    }

    /**
     * Atiende un PATCH
     */
    async PATCH(): Promise<ControllerResponse> {
        return this.notFound()
    }

    /**
     * Atiende un DELETE
     */
    async DELETE(): Promise<ControllerResponse> {
        return this.notFound()
    }

    /**
     * Redirige a otra url (303)
     *
     * @param url - La url de destino
     */
    redirect(url: string): ControllerResponse {
        return { kind: 'redirect', url }
    }

    /**
     * 404, igual que una ruta que no existe
     */
    notFound(): ControllerResponse {
        return { kind: 'notFound' }
    }
}
