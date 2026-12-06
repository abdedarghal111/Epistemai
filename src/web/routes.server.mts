/**
 * Registro de las rutas del portal: cada url con la clase del controlador que la atiende (@see Controller). Solo se
 * sirven las urls de esta lista; las demás páginas y rutas dan 404, igual que una que no existe.
 *
 * Cada ruta está en la carpeta de su url dentro de routes/: su controlador en route.server.mts y, en las páginas, su
 * vista en page.astro (p. ej. routes/files/ y routes/api/files/).
 */
import type { Controller } from '@server/http/Controller.server.mjs'
import { RootPage } from '@routes/route.server.mjs'
import { LoginPage } from '@routes/login/route.server.mjs'
import { HomePage } from '@routes/home/route.server.mjs'
import { LoginController } from '@routes/api/login/route.server.mjs'
import { LogoutController } from '@routes/api/logout/route.server.mjs'
import { AccountController } from '@routes/api/account/route.server.mjs'
import { LOGIN_API_URL, LOGIN_URL, LOGOUT_API_URL } from '@lib/api/LoginApi.mjs'
import { ACCOUNT_API_URL } from '@lib/api/AccountApi.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'

/** Las páginas: url -> controlador. */
const PAGES: Record<string, typeof Controller> = {
    '/': RootPage,
    [LOGIN_URL]: LoginPage,
    [HOME_URL]: HomePage,
}

/** La API: url -> controlador. */
const API: Record<string, typeof Controller> = {
    [LOGIN_API_URL]: LoginController,
    [LOGOUT_API_URL]: LogoutController,
    [ACCOUNT_API_URL]: AccountController,
}

/** Todas las rutas que se sirven: url -> controlador. */
export const ROUTES: Record<string, typeof Controller> = { ...PAGES, ...API }
