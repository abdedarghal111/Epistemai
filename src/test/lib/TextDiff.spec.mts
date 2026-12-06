/**
 * Tests de las diferencias entre dos textos palabra a palabra (textDiff).
 */
import { textDiff } from "@lib/TextDiff.mjs"

describe("TextDiff tests", () => {
    it("Marks the words that are removed and added, and keeps the rest", () => {
        expect(textDiff('Medidas: 20 cm de alto', 'Medidas: 25 cm de alto y rojo')).toEqual([
            { kind: 'same', text: 'Medidas: ' },
            { kind: 'removed', text: '20' },
            { kind: 'added', text: '25' },
            { kind: 'same', text: ' cm de alto' },
            { kind: 'added', text: ' y rojo' },
        ])
        expect(textDiff('Uno\ndos', 'Uno\ndos')).toEqual([{ kind: 'same', text: 'Uno\ndos' }])
        expect(textDiff('', 'Nuevo')).toEqual([{ kind: 'added', text: 'Nuevo' }])
        expect(textDiff('Viejo', '')).toEqual([{ kind: 'removed', text: 'Viejo' }])
    })

    it("Rebuilds both texts from its parts, even very long ones", () => {
        let before = `${'palabra '.repeat(3000)}fin 🎄`
        let after = `inicio ${'palabra '.repeat(2500)}otra ${'palabra '.repeat(400)}`
        for (const [a, b] of [[before, after], [after, before], ['a b c', 'c b a']]) {
            let parts = textDiff(a!, b!)
            expect(parts.filter(part => part.kind !== 'added').map(part => part.text).join('')).toBe(a!)
            expect(parts.filter(part => part.kind !== 'removed').map(part => part.text).join('')).toBe(b!)
        }
    })
})
