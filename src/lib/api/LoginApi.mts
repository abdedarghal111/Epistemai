/**
 * La ruta del inicio de sesión y los tipos de su API: lo que envía el formulario y lo que responde el servidor
 * (@see /src/web/routes/api/login/route.server.mts y /src/web/routes/login/page.astro).
 */

/** La página del inicio de sesión. */
export const LOGIN_URL = '/login'

/** La API del inicio de sesión. */
export const LOGIN_API_URL = '/api/login'

/** La API que cierra la sesión (DELETE). */
export const LOGOUT_API_URL = '/api/logout'

/** POST LOGIN_API_URL: inicia la sesión de un usuario. */
export namespace POSTLoginType {
    export interface client {
        username: string
        password: string
    }
    export interface server {
        message: string
        // a dónde ir con la sesión iniciada
        url?: string
    }
}
