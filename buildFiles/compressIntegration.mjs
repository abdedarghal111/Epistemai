/**
 * Integración de Astro: guarda junto a cada HTML, CSS y JS de la web compilada su versión comprimida (.br y .gz) al
 * terminar el build
 *
 * Se comprimen al compilar, con la máxima compresión, para que el servidor solo tenga que enviarlas
 * (@see /src/server/http/HttpController.server.mts, compressed).
 */
import { globSync, readFileSync, writeFileSync } from 'fs'
import { fileURLToPath } from 'url'
import { brotliCompressSync, constants, gzipSync } from 'zlib'

/**
 * @returns la integración, se usa en /astro.config.mjs
 */
export function compress() {
    return {
        name: 'compress',
        hooks: {
            'astro:build:done': ({ dir, logger }) => {
                const files = globSync('**/*.{html,css,js}', { cwd: fileURLToPath(dir), withFileTypes: true })
                    .filter(file => file.isFile())
                    .map(file => `${file.parentPath}/${file.name}`)
                for (const file of files) {
                    const content = readFileSync(file)
                    writeFileSync(`${file}.br`, brotliCompressSync(content, {
                        params: {
                            [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
                            [constants.BROTLI_PARAM_SIZE_HINT]: content.length,
                        }
                    }))
                    writeFileSync(`${file}.gz`, gzipSync(content, { level: 9 }))
                }
                logger.info(`${files.length} ficheros HTML, CSS y JS comprimidos (.br y .gz)`)
            },
        },
    }
}
