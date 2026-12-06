/**
 * Controlador de una página de la web: por defecto exige sesión (sin ella, lleva al inicio de sesión) y su GET responde
 * la vista que ha generado Astro (@see Controller). Cada página declara en view el nombre de su fichero en dist/frontend
 * (sin .html) y sobrescribe lo que necesite, como requiresSession o GET.
 */
import { resolve } from 'path'
import { Controller, type ControllerResponse } from '@server/http/Controller.server.mjs'
import { FRONTEND_DIST_PATH } from '@server/core/paths.server.mjs'
import { LOGIN_URL } from '@lib/api/LoginApi.mjs'

export type { ControllerResponse }

export class PageController extends Controller {
    static override readonly requiresSession: boolean = true

    /** El nombre del fichero de la vista en dist/frontend, sin .html (p. ej. files). */
    static readonly view: string = ''

    /** La parte estática del controlador concreto (requiresSession, view...). */
    override get route(): typeof PageController {
        return this.constructor as typeof PageController
    }

    /**
     * Atiende la petición: sin sesión en una página que la exige, lleva al inicio de sesión
     */
    override async run(): Promise<ControllerResponse> {
        if ((this.route.requiresSession || this.route.requiresAdmin) && this.request.user === null) {
            return this.redirect(LOGIN_URL)
        }
        return super.run()
    }

    /**
     * Responde la vista de la página
     */
    override async GET(): Promise<ControllerResponse> {
        return this.view()
    }

    /**
     * Una vista generada por Astro
     *
     * @param name - El nombre de su fichero, sin .html (por defecto, el de la página)
     */
    view(name: string = this.route.view): ControllerResponse {
        return { kind: 'page', file: resolve(FRONTEND_DIST_PATH, `${name}.html`) }
    }
}
