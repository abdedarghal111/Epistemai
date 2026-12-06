/**
 * Tests del código de la web (src/web): que ningún texto se mete en la página como HTML y que los enlaces que abren
 * otra pestaña no le dan acceso a la página que los abre.
 */
import { globSync, readFileSync } from 'fs'
import { join } from 'path'

/** Los archivos de la web, con su ruta relativa y su contenido. */
const FILES = globSync('src/web/**/*.{svelte,astro,mts,ts}', { cwd: process.cwd() })
    .map(path => ({ path, code: readFileSync(join(process.cwd(), path), 'utf8') }))

describe('Markup tests', () => {
    it('Finds the files of the web', () => {
        expect(FILES.length).toBeGreaterThan(20)
    })

    it('Never puts a text into the page as HTML', () => {
        for (const { path, code } of FILES) {
            for (const unsafe of ['{@html', 'set:html', '.innerHTML', '.outerHTML', 'insertAdjacentHTML', 'document.write']) {
                expect(code.includes(unsafe)).withContext(`${path}: ${unsafe}`).toBeFalse()
            }
        }
    })

    it('Opens other tabs only with noopener', () => {
        for (const { path, code } of FILES) {
            for (const line of code.split('\n').filter(line => line.includes('_blank'))) {
                expect(line).withContext(path).toContain('noopener')
            }
        }
    })
})
