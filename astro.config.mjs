/**
 * Compilación de la web con Astro: `astro build` (lo lanzan `pnpm run build` y `pnpm run dev`)
 *
 * La web (src/web) se genera entera como HTML estático en dist/frontend, que sirve el servidor
 * (@see /src/server/http/HttpController.server.mts). Solo lo que lleva client:* (las islas de Svelte) y los <script> de las páginas
 * llevan JS, en /assets.
 *
 * @see /buildFiles/routesIntegration.mjs y /buildFiles/compressIntegration.mjs
 */
import { defineConfig } from 'astro/config'
import svelte from '@astrojs/svelte'
import tailwindcss from '@tailwindcss/vite'
import { resolve } from 'path'
import { OUT_PATH, SRC_PATH } from './buildFiles/shared/paths.mjs'
import { resolveAliases } from './buildFiles/shared/resolveAliases.mjs'
import { replacementConstants } from './buildFiles/shared/replacementDefineConstants.mjs'
import { compress } from './buildFiles/compressIntegration.mjs'
import { routes } from './buildFiles/routesIntegration.mjs'

export default defineConfig({
    srcDir: resolve(SRC_PATH, 'web'),
    publicDir: resolve(SRC_PATH, 'web', 'public'),
    outDir: resolve(OUT_PATH, 'frontend'),
    // urls sin barra final: /aviso-legal -> aviso-legal.html
    trailingSlash: 'never',
    build: {
        format: 'file',
        // el CSS en su fichero (lo comparten todas las páginas y el navegador lo guarda en caché)
        inlineStylesheets: 'never',
        // la carpeta del CSS, el JS y las fotos
        assets: 'assets',
    },
    devToolbar: { enabled: false },
    integrations: [routes(), svelte(), compress()],
    vite: {
        plugins: [tailwindcss()],
        resolve: { alias: resolveAliases(SRC_PATH) },
        define: replacementConstants,
        build: {
            // ningún JS en línea (la CSP solo permite los scripts de la propia web)
            assetsInlineLimit: 0,
            // el CSS y las fotos, nombrados solo por su hash
            rolldownOptions: {
                output: {
                    assetFileNames: 'assets/[hash][extname]',
                },
            },
        },
        environments: {
            // el JS del navegador, nombrado solo por su hash
            client: {
                build: {
                    rolldownOptions: {
                        output: {
                            entryFileNames: 'assets/[hash].js',
                            chunkFileNames: 'assets/[hash].js',
                            assetFileNames: 'assets/[hash][extname]',
                        },
                    },
                },
            },
        },
    },
})
