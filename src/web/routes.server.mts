/**
 * Registro de las rutas del portal: cada url con la clase del controlador que la atiende (@see Controller). Solo se
 * sirven las urls de esta lista; las demás páginas y rutas dan 404, igual que una que no existe.
 *
 * Cada ruta está en la carpeta de su url dentro de routes/: su controlador en route.server.mts y, en las páginas, su
 * vista en page.astro (p. ej. routes/files/ y routes/api/files/).
 */
import type { Controller } from '@server/http/Controller.server.mjs'
import { RootPage } from '@routes/route.server.mjs'

/** Las páginas: url -> controlador. */
const PAGES: Record<string, typeof Controller> = {
    '/': RootPage,
}

/** Todas las rutas que se sirven: url -> controlador. */
export const ROUTES: Record<string, typeof Controller> = { ...PAGES }
