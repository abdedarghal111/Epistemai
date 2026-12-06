/**
 * Tests de las comprobaciones de Fields: la limpieza de los textos (text) y los enteros y los ids (integer e id).
 */
import { id, integer, text } from '@lib/Fields.mjs'

describe('Fields', () => {
    describe('text', () => {
        it('deja igual los textos normales, con tildes, símbolos, HTML y emojis', () => {
            let inputs = [
                'Tolerancia de 0,2 mm en PLA',
                'Ñandú, pingüino, acción: ¿qué? ¡sí!',
                'medidas < 5 cm & > 2 cm "exactas"',
                '<script>alert(1)</script>',
                'Precio: 12,50 € / 3 uds. (#4) @ana',
                '日本語 العربية עברית Ελληνικά',
                '👍 🏳️‍🌈 👨‍👩‍👧 🏴󠁧󠁢󠁳󠁣󠁴󠁿 1️⃣',
            ]
            for (let input of inputs) {
                expect(text(input, 500)).toBe(input)
            }
        })

        it('rechaza lo que no es un texto', () => {
            for (let input of [null, undefined, 1, true, {}, [], ['a'], { toString: () => 'a' }]) {
                expect(text(input, 100)).toBeNull()
            }
        })

        it('rechaza los textos mal codificados, con el carácter de sustitución', () => {
            let broken = [
                'L�mparas',
                Buffer.from([0x4C, 0xE1, 0x6D, 0x70]).toString('utf-8'),
                decodeURIComponent('%EF%BF%BD'),
                '�',
                `${'a'.repeat(50)}�`,
            ]
            for (let input of broken) {
                expect(text(input, 100)).withContext(JSON.stringify(input)).toBeNull()
                expect(text(input, 100, 0, true)).withContext(JSON.stringify(input)).toBeNull()
            }
            expect(text('Lámparas', 100)).toBe('Lámparas')
        })

        it('quita los caracteres de control', () => {
            expect(text('a\u0000b\u0007c\u001Bd\u007Fe\u0085f\u009Fg', 100)).toBe('abcdefg')
            expect(text('\u0000\u0001\u0002', 100, 1)).toBeNull()
        })

        it('quita los caracteres que cambian el sentido del texto', () => {
            expect(text('factura‮fdp.exe', 100)).toBe('facturafdp.exe')
            let bidi = '؜‎‏‪‫‬‭‮⁦⁧⁨⁩'
            expect(text(`a${bidi}b`, 100)).toBe('ab')
        })

        it('quita los caracteres invisibles y de relleno', () => {
            let hidden = '­ᅟᅠ឴឵᠎​⁠⁡⁢⁣⁤⁪⁯ㅤ﻿ﾠ￹￺￻\u{E0001}'
            expect(text(`a${hidden}b`, 100)).toBe('ab')
            expect(text(hidden, 100, 1)).toBeNull()
            expect(text('ㅤㅤㅤ', 100, 1)).toBeNull()
        })

        it('conserva las uniones de los emojis y de otras escrituras', () => {
            expect(text('👨‍👩‍👧', 100)).toBe('👨‍👩‍👧')
            expect(text('می‌خواهم', 100)).toBe('می‌خواهم')
        })

        it('quita los sustitutos sueltos', () => {
            expect(text('a\uD800b\uDFFFc', 100)).toBe('abc')
            expect(text('😀', 100)).toBe('😀')
        })

        it('pasa el texto a la forma NFC', () => {
            expect(text('José', 100)).toBe('José')
            expect(text('José', 4)).toBe('José')
        })

        it('deja como mucho cuatro marcas seguidas', () => {
            let zalgo = 'a' + '́̂̃̄̅̆̇̈'.repeat(10)
            expect(text(zalgo, 100)).toBe('á̂̃̄̅')
            expect(text('Việt Nam', 100)).toBe('Việt Nam')
        })

        it('en una línea, convierte cada grupo de espacios en un espacio', () => {
            expect(text('  a \n\r\n b\t\tc d  e  ', 100)).toBe('a b c d e')
        })

        it('en varias líneas, conserva los saltos de línea y los tabuladores', () => {
            expect(text('línea 1\r\nlínea 2\n\tsangría', 100, 0, true)).toBe('línea 1\nlínea 2\n\tsangría')
            expect(text('a b c', 100, 0, true)).toBe('a\nb\nc')
        })

        it('comprueba el largo después de limpiar', () => {
            expect(text('  ab  ', 2, 2)).toBe('ab')
            expect(text('abc', 2)).toBeNull()
            expect(text('a​​​', 1, 1)).toBe('a')
            expect(text('   ', 10, 1)).toBeNull()
            expect(text('', 10)).toBe('')
        })

        it('no se queda colgado con textos grandes', () => {
            let start = Date.now()
            text('á'.repeat(100_000) + '​'.repeat(100_000) + ' '.repeat(100_000), 1_000_000, 0)
            expect(Date.now() - start).toBeLessThan(1000)
        })
    })

    describe('integer e id', () => {
        it('aceptan solo los enteros dentro de su rango', () => {
            expect(integer(5, 1, 10)).toBeTrue()
            expect(integer(1, 1, 10) && integer(10, 1, 10)).toBeTrue()
            for (const wrong of [0, 11, 1.5, '5', NaN, Infinity, null, undefined, [5]]) {
                expect(integer(wrong, 1, 10)).withContext(JSON.stringify(wrong)).toBeFalse()
            }
        })

        it('acepta como id solo un entero positivo seguro', () => {
            expect(id(1)).toBeTrue()
            expect(id(Number.MAX_SAFE_INTEGER)).toBeTrue()
            for (const wrong of [0, -1, 1.5, '1', 2 ** 53, null, true]) {
                expect(id(wrong)).withContext(JSON.stringify(wrong)).toBeFalse()
            }
        })
    })
})
