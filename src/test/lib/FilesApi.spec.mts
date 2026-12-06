/**
 * Tests de la biblioteca de archivos (FilesApi): la limpieza de los nombres de los archivos (cleanAttachmentName).
 */
import { cleanAttachmentName } from '@lib/api/FilesApi.mjs'

describe('FilesApi', () => {
    describe('cleanAttachmentName', () => {
        it('deja igual los nombres normales', () => {
            for (let name of ['plano.pdf', 'Prueba final (v2).txt', 'año 2026 - diseño.md', '.gitignore']) {
                expect(cleanAttachmentName(name)).toBe(name)
            }
        })

        it('quita las carpetas', () => {
            expect(cleanAttachmentName('../../etc/passwd')).toBe('passwd')
            expect(cleanAttachmentName('C:\\Users\\yo\\plano.pdf')).toBe('plano.pdf')
            expect(cleanAttachmentName('carpeta/')).toBeNull()
            expect(cleanAttachmentName('..')).toBe('..')
        })

        it('quita los caracteres que no admiten los nombres de archivo', () => {
            expect(cleanAttachmentName('a<b>c:d"e|f?g*h.txt')).toBe('abcdefgh.txt')
            expect(cleanAttachmentName('<script>.html')).toBe('script.html')
        })

        it('quita los saltos de línea, los de control y los que disfrazan la extensión', () => {
            expect(cleanAttachmentName('a\r\nContent-Type: text.txt')).toBe('a Content-Type text.txt')
            expect(cleanAttachmentName('fac\u0000tura.pdf')).toBe('factura.pdf')
            expect(cleanAttachmentName('factura\u202Efdp.exe')).toBe('facturafdp.exe')
        })

        it('rechaza lo que no es un texto o queda vacío', () => {
            expect(cleanAttachmentName(['a.pdf'])).toBeNull()
            expect(cleanAttachmentName(undefined)).toBeNull()
            expect(cleanAttachmentName('\u202E\u200B')).toBeNull()
            expect(cleanAttachmentName('"*?"')).toBeNull()
        })
    })
})
