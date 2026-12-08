/**
 * Tests del lector de Markdown de los documentos (parseMarkdown): los bloques, las piezas de texto, las direcciones
 * seguras, el HTML que se queda como texto, los textos mal cerrados, los anidamientos sin fin y lo que tarda con textos
 * enormes hechos para que vaya lento.
 */
import { MAX_DEPTH, parseInline, parseMarkdown, plainText, safeHref, type Block, type Inline } from '@lib/Markdown.mjs'

const UUID = '0b7f3c2e-9a41-4d6b-8c3e-5f1a2b3c4d5e'

/**
 * Un texto suelto
 */
function text(value: string): Inline {
    return { kind: 'text', text: value }
}

/**
 * Lo profundo que es un árbol de bloques y piezas
 */
function depthOf(value: unknown): number {
    if (Array.isArray(value)) {
        return value.reduce((max: number, item) => Math.max(max, depthOf(item)), 0)
    }
    if (typeof value === 'object' && value !== null) {
        let nested = ['children', 'items'].map(key => depthOf((value as Record<string, unknown>)[key]))
        return 1 + Math.max(0, ...nested)
    }
    return 0
}

describe('Markdown tests', () => {
    it('Reads the headings, the paragraphs and the rules', () => {
        expect(parseMarkdown('# Título\n\nUna línea\nque sigue  \ncon salto\\\nfinal\n\n---\n#etiqueta')).toEqual([
            { kind: 'heading', level: 1, children: [text('Título')] },
            { kind: 'paragraph', children: [text('Una línea que sigue'), { kind: 'break' }, text('con salto'), { kind: 'break' }, text('final')] },
            { kind: 'rule' },
            { kind: 'paragraph', children: [text('#etiqueta')] },
        ])
    })

    it('Reads the edges of the headings', () => {
        let heading = (line: string) => parseMarkdown(line)[0]
        expect(heading('## Medidas ##')).toEqual({ kind: 'heading', level: 2, children: [text('Medidas')] })
        expect(heading('### C# y F#')).toEqual({ kind: 'heading', level: 3, children: [text('C# y F#')] })
        expect(heading('#')).toEqual({ kind: 'heading', level: 1, children: [] })
        expect(heading('####### siete')).toEqual({ kind: 'paragraph', children: [text('####### siete')] })
        expect(heading('    # con sangría')!.kind).toBe('paragraph')
        expect(parseMarkdown('texto\n# título').map(block => block.kind)).toEqual(['paragraph', 'heading'])
    })

    it('Reads the lists, nested and numbered', () => {
        let blocks = parseMarkdown('- uno\n- dos\n  - dos y medio\n\n3. tres\n4. cuatro')
        expect(blocks.length).toBe(2)
        let list = blocks[0] as Extract<Block, { kind: 'list' }>
        expect(list.ordered).toBeFalse()
        expect(list.items.length).toBe(2)
        expect(list.items[1]![1]).toEqual({ kind: 'list', ordered: false, start: 1, items: [[{ kind: 'paragraph', children: [text('dos y medio')] }]] })
        expect(blocks[1]).toEqual(jasmine.objectContaining({ kind: 'list', ordered: true, start: 3 }))
    })

    it('Reads the edges of the lists', () => {
        // otra marca empieza otra lista; las líneas vacías entre elementos no la cortan
        expect(parseMarkdown('- a\n+ b').map(block => block.kind)).toEqual(['list', 'list'])
        expect(parseMarkdown('1) a\n2. b').length).toBe(2)
        expect((parseMarkdown('- a\n\n\n- b')[0] as Extract<Block, { kind: 'list' }>).items.length).toBe(2)
        // un elemento vacío, un número que no es una marca, una línea perezosa y un bloque de código dentro
        expect(parseMarkdown('-')).toEqual([{ kind: 'list', ordered: false, start: 1, items: [[]] }])
        expect(parseMarkdown('1.5 kg de PLA')[0]!.kind).toBe('paragraph')
        expect(parseMarkdown('- primera\nsigue')).toEqual([{ kind: 'list', ordered: false, start: 1, items: [[{ kind: 'paragraph', children: [text('primera sigue')] }]] }])
        let code = parseMarkdown('- paso:\n\n  ```\n  G28\n  ```')[0] as Extract<Block, { kind: 'list' }>
        expect(code.items[0]![1]).toEqual({ kind: 'code', lang: '', text: 'G28' })
        expect(parseMarkdown('- - -')).toEqual([{ kind: 'rule' }])
    })

    it('Reads the quotes, the code and the tables', () => {
        let blocks = parseMarkdown('> citado\n> **fuerte**\n\n```ts\nlet x = <b>1</b>\n```\n\n| Medida | Valor |\n| :--- | ---: |\n| Ancho | 0,15 mm |\n| Alto \\| total |')
        expect(blocks[0]).toEqual({ kind: 'quote', children: [{ kind: 'paragraph', children: [text('citado '), { kind: 'strong', children: [text('fuerte')] }] }] })
        expect(blocks[1]).toEqual({ kind: 'code', lang: 'ts', text: 'let x = <b>1</b>' })
        expect(blocks[2]).toEqual({
            kind: 'table',
            align: ['left', 'right'],
            head: [[text('Medida')], [text('Valor')]],
            rows: [
                [[text('Ancho')], [text('0,15 mm')]],
                [[text('Alto | total')], []],
            ],
        })
    })

    it('Reads the edges of the code blocks, the quotes and the tables', () => {
        expect(parseMarkdown('````md\n```\ndentro\n```\n````')).toEqual([{ kind: 'code', lang: 'md', text: '```\ndentro\n```' }])
        expect(parseMarkdown('~~~\n# no es título\n~~~')).toEqual([{ kind: 'code', lang: '', text: '# no es título' }])
        expect(parseMarkdown('```js raro\nx\n```')[0]).toEqual({ kind: 'code', lang: 'js', text: 'x' })
        expect(parseMarkdown('```<script>\nx\n```')[0]).toEqual({ kind: 'code', lang: '', text: 'x' })
        expect(parseMarkdown('``` a`b\nx')[0]!.kind).toBe('paragraph')
        expect(parseMarkdown('> - a\n> - b')).toEqual([{ kind: 'quote', children: [{ kind: 'list', ordered: false, start: 1, items: [[{ kind: 'paragraph', children: [text('a')] }], [{ kind: 'paragraph', children: [text('b')] }]] }] }])
        expect(parseMarkdown('> > doble')).toEqual([{ kind: 'quote', children: [{ kind: 'quote', children: [{ kind: 'paragraph', children: [text('doble')] }] }] }])
        // sin | a los lados, con celdas de más o de menos, una línea sin | que acaba la tabla y una con | que no es una tabla
        expect(parseMarkdown('a | b\n--|--\n1 | 2 | 3\n| 4\nsolo')).toEqual([
            { kind: 'table', align: [null, null], head: [[text('a')], [text('b')]], rows: [[[text('1')], [text('2')]], [[text('4')], []]] },
            { kind: 'paragraph', children: [text('solo')] },
        ])
        expect(parseMarkdown('a | b\nsin separador')[0]!.kind).toBe('paragraph')
    })

    it('Reads the emphasis, the code and the escapes', () => {
        expect(parseInline('**negrita** y *cursiva*, ~~tachado~~, `a*b*c` y \\*literal\\*')).toEqual([
            { kind: 'strong', children: [text('negrita')] },
            text(' y '),
            { kind: 'em', children: [text('cursiva')] },
            text(', '),
            { kind: 'del', children: [text('tachado')] },
            text(', '),
            { kind: 'code', text: 'a*b*c' },
            text(' y *literal*'),
        ])
        expect(parseInline('snake_case_name y 2 * 3 * 4')).toEqual([text('snake_case_name y 2 * 3 * 4')])
        expect(parseInline('***las dos***')).toEqual([{ kind: 'em', children: [{ kind: 'strong', children: [text('las dos')] }] }])
    })

    it('Reads the edges of the emphasis and the code', () => {
        expect(parseInline('**sin cerrar')).toEqual([text('**sin cerrar')])
        expect(parseInline('*a **b** c*')).toEqual([{ kind: 'em', children: [text('a '), { kind: 'strong', children: [text('b')] }, text(' c')] }])
        // las marcas cruzadas se emparejan sin perder texto
        expect(plainText(parseInline('**a *b** c*'))).toBe('a b c')
        expect(parseInline('~tilde~ y ~~~tres~~~')).toEqual([text('~tilde~ y ~~~tres~~~')])
        expect(parseInline('_a_ y __b__')).toEqual([{ kind: 'em', children: [text('a')] }, text(' y '), { kind: 'strong', children: [text('b')] }])
        expect(parseInline('`` a`b ``')).toEqual([{ kind: 'code', text: 'a`b' }])
        expect(parseInline('`sin cerrar y `` doble')).toEqual([text('`sin cerrar y `` doble')])
        expect(parseInline('`**no** [es](/x)`')).toEqual([{ kind: 'code', text: '**no** [es](/x)' }])
        expect(parseInline('\\`no es código\\`')).toEqual([text('`no es código`')])
        expect(parseInline('\\a y \\')).toEqual([text('\\a y \\')])
    })

    it('Links only the safe addresses', () => {
        expect(parseInline('[web](https://ejemplo.com/a_(b)) y https://ejemplo.com/x.')).toEqual([
            { kind: 'link', href: 'https://ejemplo.com/a_(b)', children: [text('web')] },
            text(' y '),
            { kind: 'link', href: 'https://ejemplo.com/x', children: [text('https://ejemplo.com/x')] },
            text('.'),
        ])
        expect(parseInline('[mal](javascript:alert(1)) [otro](//fuera.com)')).toEqual([text('mal otro')])
        expect(safeHref('JAVASCRIPT:alert(1)')).toBeNull()
        expect(safeHref(' javascript:alert(1)')).toBeNull()
        expect(safeHref('data:text/html,x')).toBeNull()
        expect(safeHref('vbscript:x')).toBeNull()
        expect(safeHref('/\\fuera.com')).toBeNull()
        expect(safeHref('https:fuera.com')).toBeNull()
        expect(safeHref('/home')).toBe('/home')
        expect(safeHref(`adjunto:${UUID}`)).toBe(`adjunto:${UUID}`)
        expect(safeHref(`adjunto:${UUID.toUpperCase()}`)).toBeNull()
        expect(safeHref('adjunto:5')).toBeNull()
        expect(safeHref(`documento:${UUID}`)).toBe(`documento:${UUID}`)
        expect(safeHref(`documento:${UUID.toUpperCase()}`)).toBeNull()
        expect(safeHref('documento:5')).toBeNull()
    })

    it('Reads the citations of the linked documents as links, also many times in a line', () => {
        let link = { kind: 'link', href: `documento:${UUID}` }
        expect(parseInline(`Ver [las holguras](documento:${UUID}) y [otra vez](documento:${UUID}).`)).toEqual([
            text('Ver '), { ...link, children: [text('las holguras')] } as Inline, text(' y '), { ...link, children: [text('otra vez')] } as Inline, text('.'),
        ])
        expect(parseInline(`![no es imagen](documento:${UUID})`)).toEqual([{ ...link, children: [text('no es imagen')] } as Inline])
    })

    it('Reads the edges of the links', () => {
        expect(parseInline('[a [b] c](/x "título")')).toEqual([{ kind: 'link', href: '/x', children: [text('a [b] c')] }])
        expect(parseInline('[a](<con espacio>)')).toEqual([text('a')])
        expect(parseInline('[a](</ruta con espacio>)')).toEqual([{ kind: 'link', href: '/ruta con espacio', children: [text('a')] }])
        expect(parseInline('\\[a](/x)')).toEqual([text('[a](/x)')])
        expect(parseInline('[sin destino] y [roto](/x')).toEqual([text('[sin destino] y [roto](/x')])
        expect(parseInline('(https://ejemplo.com/x)')).toEqual([text('('), { kind: 'link', href: 'https://ejemplo.com/x', children: [text('https://ejemplo.com/x')] }, text(')')])
        expect(parseInline('HTTPS://EJEMPLO.COM y ahttps://no.es')).toEqual([{ kind: 'link', href: 'HTTPS://EJEMPLO.COM', children: [text('HTTPS://EJEMPLO.COM')] }, text(' y ahttps://no.es')])
        expect(parseInline('<mailto:ana@ejemplo.com>')).toEqual([{ kind: 'link', href: 'mailto:ana@ejemplo.com', children: [text('ana@ejemplo.com')] }])
        expect(parseInline('**[fuerte](/x)**')).toEqual([{ kind: 'strong', children: [{ kind: 'link', href: '/x', children: [text('fuerte')] }] }])
        expect(parseInline('[**dentro**](/x)')).toEqual([{ kind: 'link', href: '/x', children: [{ kind: 'strong', children: [text('dentro')] }] }])
    })

    it('Shows only the images of the attachments', () => {
        expect(parseInline(`![La pieza](adjunto:${UUID} "foto")`)).toEqual([{ kind: 'image', src: `adjunto:${UUID}`, alt: 'La pieza' }])
        expect(parseInline(`![**negrita** y \`código\`](adjunto:${UUID})`)).toEqual([{ kind: 'image', src: `adjunto:${UUID}`, alt: 'negrita y código' }])
        expect(parseInline('![fuera](https://ejemplo.com/a.png)')).toEqual([{ kind: 'link', href: 'https://ejemplo.com/a.png', children: [text('fuera')] }])
        expect(parseInline('![](https://ejemplo.com/a.png)')).toEqual([{ kind: 'link', href: 'https://ejemplo.com/a.png', children: [text('https://ejemplo.com/a.png')] }])
        expect(parseInline('![mal](javascript:x)')).toEqual([text('mal')])
    })

    it('Keeps the HTML as text', () => {
        let source = '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<a href="javascript:x">a</a>'
        let texts = parseMarkdown(source).map(block => block.kind === 'paragraph' ? plainText(block.children) : '')
        expect(texts).toEqual(['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:x">a</a>'])
    })

    it('Reads any line ending, tabs, emojis and very long words', () => {
        let long = 'a'.repeat(10_000)
        expect(parseMarkdown('# Uno\r\n\r\n- dos\r- tres')).toEqual(parseMarkdown('# Uno\n\n- dos\n- tres'))
        expect(parseMarkdown('-\tcon tabulador')[0]!.kind).toBe('list')
        expect(parseMarkdown(`🎄 **ñandú** ${long}`)).toEqual([{ kind: 'paragraph', children: [text('🎄 '), { kind: 'strong', children: [text('ñandú')] }, text(` ${long}`)] }])
        expect(parseMarkdown('')).toEqual([])
        expect(parseMarkdown('   \n\n\t\n')).toEqual([])
        expect(parseMarkdown('```\nsin cerrar')).toEqual([{ kind: 'code', lang: '', text: 'sin cerrar' }])
    })

    it('Reads the nesting past the limit as text', () => {
        let quotes = parseMarkdown(`${'> '.repeat(5000)}fondo`)
        expect(depthOf(quotes)).toBeLessThanOrEqual(MAX_DEPTH + 2)
        expect(JSON.stringify(quotes)).toContain('fondo')

        let lists = parseMarkdown(Array.from({ length: 500 }, (_, index) => `${' '.repeat(index * 2)}- nivel ${index}`).join('\n'))
        expect(depthOf(lists)).toBeLessThanOrEqual(2 * MAX_DEPTH + 2)

        let emphasis = parseInline(`${'*a '.repeat(5000)}fin`)
        expect(depthOf(emphasis)).toBeLessThanOrEqual(MAX_DEPTH + 1)
        expect(plainText(emphasis)).toBe(`${'*a '.repeat(5000)}fin`)

        let links = parseInline(`${'[a'.repeat(2000)}${'](/x)'.repeat(2000)}`)
        expect(depthOf(links)).toBeLessThanOrEqual(MAX_DEPTH + 1)
    })

    it('Reads huge texts made to be slow in little time', () => {
        let size = 200_000
        let repeat = (piece: string) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size)
        let texts = [
            repeat('*a '), repeat('_a '), repeat('**a '), repeat('a* '), repeat('*a _b **c ~~d '), repeat('*'), repeat('~~a '),
            repeat('[a '), repeat('![a '), repeat('[a](b) '), repeat('[a](b '), repeat('`a '), repeat('`` ` '), repeat('https://a.com/'),
            repeat('<https://a '), repeat('- a\n'), repeat('> a\n'), repeat('a  \n'), repeat('\\'), repeat('```\n'), repeat('1|2\n'),
            '[a](' + '('.repeat(size), '# ' + ' '.repeat(size) + 'x', '# a' + ' #'.repeat(size / 2), '```' + 'a'.repeat(size) + '`',
            '- '.repeat(size / 2) + 'x', '|a|\n' + '|-'.repeat(size / 2) + 'x', '- a\n' + '\n'.repeat(size) + '  b',
            '['.repeat(size / 2) + ']'.repeat(size / 2) + '(x)',
        ]
        for (const [index, source] of texts.entries()) {
            let start = Date.now()
            expect(() => parseMarkdown(source)).withContext(`texto ${index}`).not.toThrow()
            expect(Date.now() - start).withContext(`texto ${index}`).toBeLessThan(1000)
        }
    })
})
