/**
 * Integración de Astro: añade como página cada page.astro de src/web/routes, con la url de su carpeta
 * (src/web/routes/files/page.astro -> /files, src/web/routes/[login]/page.astro -> /[login])
 *
 * Astro genera todas; el servidor solo sirve las del registro de rutas (@see /src/web/routes.server.mts).
 */
import { globSync } from 'fs'
import { dirname, resolve } from 'path'
import { SRC_PATH } from './shared/paths.mjs'

/** La carpeta de las rutas. */
const ROUTES_PATH = resolve(SRC_PATH, 'web', 'routes')

/**
 * @returns la integración, se usa en /astro.config.mjs
 */
export function routes() {
    return {
        name: 'routes',
        hooks: {
            'astro:config:setup': ({ injectRoute }) => {
                for (const file of globSync('**/page.astro', { cwd: ROUTES_PATH })) {
                    let folder = dirname(file).replace(/\\/g, '/')
                    injectRoute({
                        pattern: folder === '.' ? '/' : `/${folder}`,
                        entrypoint: resolve(ROUTES_PATH, file),
                    })
                }
            },
        },
    }
}
