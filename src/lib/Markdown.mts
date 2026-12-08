/**
 * El lector de Markdown de los documentos: convierte el texto en un árbol de bloques y de piezas de texto (@see Block e
 * Inline) que la web pinta con sus propios elementos (@see /src/web/components/Markdown.svelte), sin HTML. Admite
 * títulos, párrafos, listas (también anidadas y numeradas), citas, bloques de código, tablas, líneas de separación,
 * negrita, cursiva, tachado, código, enlaces (también a los adjuntos y a los documentos enlazados), enlaces sueltos e
 * imágenes. El HTML del texto se queda como texto, y solo
 * se enlazan las direcciones seguras (@see safeHref). Lee cualquier texto en un tiempo proporcional a su largo, y los
 * anidamientos pasados de MAX_DEPTH se leen como texto.
 */
import { ATTACHMENT_SCHEME, isUuid, LINK_SCHEME } from '@lib/api/DocumentsApi.mjs'

/** Una pieza de texto dentro de un bloque. */
export type Inline =
    | { kind: 'text', text: string }
    | { kind: 'strong' | 'em' | 'del', children: Inline[] }
    | { kind: 'code', text: string }
    | { kind: 'link', href: string, children: Inline[] }
    | { kind: 'image', src: string, alt: string }
    | { kind: 'break' }

/** La alineación de una columna de una tabla (null: la de por defecto). */
export type Align = 'left' | 'center' | 'right' | null

/** Un bloque del texto. */
export type Block =
    | { kind: 'heading', level: number, children: Inline[] }
    | { kind: 'paragraph', children: Inline[] }
    | { kind: 'list', ordered: boolean, start: number, items: Block[][] }
    | { kind: 'quote', children: Block[] }
    | { kind: 'code', lang: string, text: string }
    | { kind: 'table', align: Align[], head: Inline[][], rows: Inline[][][] }
    | { kind: 'rule' }

/** Los niveles que se anidan como mucho: citas y listas, y negritas, cursivas, tachados y enlaces. */
export const MAX_DEPTH = 12

/** La apertura de un bloque de código: tres o más ` o ~, y lo que sigue. */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** El comienzo de un título: de una a seis #, y un espacio o el final. */
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]|$)/

/** Una línea de separación: tres o más -, * o _. */
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/

/** Una línea de una cita. */
const QUOTE = /^ {0,3}>[ \t]?/

/** Un elemento de una lista: la sangría, la marca (-, *, + o un número con . o )) y el texto. */
const ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+(.*))?$/

/** La línea que separa la cabecera de una tabla de sus filas. */
const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/

/** Los signos que se pueden escapar con \. */
const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/

/** Una dirección suelta en el texto, desde una posición. */
const BARE_URL = /https?:\/\/[^\s<>]*[^\s<>.,;:!?"')\]*_~]/iy

/** Un enlace entre < y >, desde una posición. */
const AUTOLINK = /<((?:https?:\/\/|mailto:)[^\s<>]+)>/iy

/** El título de un enlace tras su dirección, desde una posición. */
const LINK_TITLE = /\s+(?:"[^"]*"|'[^']*'|\([^)]*\))/y

/** Una letra o un número. */
const WORD = /[\p{L}\p{N}]/u

/** Un espacio en blanco. */
const SPACE = /\s/

/**
 * La dirección de un enlace o una imagen, si es segura: http, https y mailto, las rutas del propio portal (/… sin // ni /\),
 * las anclas (#…), los adjuntos (adjunto:UUID) y los documentos enlazados (documento:UUID)
 *
 * @param url - La dirección
 * @returns La dirección, o null si no es segura
 */
export function safeHref(url: string): string | null {
    let href = url.trim()
    if (/^(https?:\/\/|mailto:)/i.test(href) || /^\/(?![/\\])/.test(href) || href.startsWith('#')) {
        return href
    }
    for (const scheme of [ATTACHMENT_SCHEME, LINK_SCHEME]) {
        if (href.startsWith(scheme) && isUuid(href.slice(scheme.length))) {
            return href
        }
    }
    return null
}

/**
 * El UUID del enlace a un documento al que lleva una dirección
 *
 * @param href - La dirección
 * @returns El UUID, o null si no lleva a un documento enlazado
 */
export function documentLinkOf(href: string): string | null {
    return href.startsWith(LINK_SCHEME) ? href.slice(LINK_SCHEME.length) : null
}

/**
 * El UUID del adjunto al que lleva una dirección
 *
 * @param href - La dirección
 * @returns El UUID, o null si no lleva a un adjunto
 */
export function attachmentOf(href: string): string | null {
    return href.startsWith(ATTACHMENT_SCHEME) ? href.slice(ATTACHMENT_SCHEME.length) : null
}

/**
 * Lee un texto en Markdown
 *
 * @param source - El texto
 * @returns Sus bloques
 */
export function parseMarkdown(source: string): Block[] {
    return parseBlocks(source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), 0)
}

/**
 * Si una línea está vacía o solo tiene espacios
 */
function isBlank(line: string): boolean {
    return line.trim() === ''
}

/**
 * La sangría de una línea: los espacios del principio
 */
function indentOf(line: string): number {
    return line.length - line.trimStart().length
}

/**
 * La apertura de un bloque de código de una línea: sus marcas y su lenguaje (la primera palabra tras ellas, si solo
 * tiene letras, números y + # . _ -)
 *
 * @returns La apertura, o null si la línea no lo es (las de ` no pueden llevar ` detrás)
 */
function fenceOf(line: string): { marker: string, lang: string } | null {
    let match = FENCE.exec(line)
    if (match === null || (match[1]![0] === '`' && match[2]!.includes('`'))) {
        return null
    }
    let lang = match[2]!.trim().split(/\s/)[0]!
    return { marker: match[1]!, lang: /^[\w+#.-]*$/.test(lang) ? lang : '' }
}

/**
 * Si una línea cierra un bloque de código abierto con unas marcas: las mismas, al menos tantas, y nada más
 */
function closesFence(line: string, marker: string): boolean {
    let text = line.trim()
    return indentOf(line) <= 3 && text.length >= marker.length && [...text].every(char => char === marker[0])
}

/**
 * El texto de un título, sin las # de cierre
 *
 * @returns El texto, o null si la línea no es un título
 */
function headingOf(line: string): { level: number, text: string } | null {
    let match = HEADING.exec(line)
    if (match === null) {
        return null
    }
    let text = line.slice(match[0].length).trim()
    let end = text.length
    while (end > 0 && text[end - 1] === '#') {
        end--
    }
    if (end < text.length && (end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t')) {
        text = text.slice(0, end).trimEnd()
    }
    return { level: match[1]!.length, text }
}

/**
 * Si una línea empieza un bloque que corta un párrafo: un título, un bloque de código, una cita, una línea de
 * separación o un elemento de una lista
 */
function startsBlock(line: string): boolean {
    return HEADING.test(line) || fenceOf(line) !== null || QUOTE.test(line) || RULE.test(line) || ITEM.test(line)
}

/**
 * Lee los bloques de unas líneas
 *
 * @param lines - Las líneas
 * @param depth - Cuántas citas o listas las contienen (desde MAX_DEPTH, no se leen más citas ni listas)
 */
function parseBlocks(lines: string[], depth: number): Block[] {
    let nests = depth < MAX_DEPTH
    let blocks: Block[] = []
    let i = 0
    while (i < lines.length) {
        let line = lines[i]!
        if (isBlank(line)) {
            i++
            continue
        }

        let fence = fenceOf(line)
        if (fence !== null) {
            let code: string[] = []
            i++
            while (i < lines.length && !closesFence(lines[i]!, fence.marker)) {
                code.push(lines[i]!)
                i++
            }
            i++
            blocks.push({ kind: 'code', lang: fence.lang, text: code.join('\n') })
            continue
        }

        let heading = headingOf(line)
        if (heading !== null) {
            blocks.push({ kind: 'heading', level: heading.level, children: parseInline(heading.text) })
            i++
            continue
        }

        if (RULE.test(line)) {
            blocks.push({ kind: 'rule' })
            i++
            continue
        }

        if (nests && QUOTE.test(line)) {
            let quoted: string[] = []
            while (i < lines.length && QUOTE.test(lines[i]!)) {
                quoted.push(lines[i]!.replace(QUOTE, ''))
                i++
            }
            blocks.push({ kind: 'quote', children: parseBlocks(quoted, depth + 1) })
            continue
        }

        if (nests && ITEM.test(line)) {
            i = parseList(lines, i, blocks, depth)
            continue
        }

        if (line.includes('|') && i + 1 < lines.length && TABLE_DELIMITER.test(lines[i + 1]!)) {
            i = parseTable(lines, i, blocks)
            continue
        }

        let paragraph: string[] = []
        while (i < lines.length && !isBlank(lines[i]!) && (paragraph.length === 0 || !startsBlock(lines[i]!))) {
            paragraph.push(lines[i]!)
            i++
        }
        blocks.push({ kind: 'paragraph', children: parseInline(joinLines(paragraph)) })
    }
    return blocks
}

/**
 * Une las líneas de un párrafo: con un salto (\n) tras las que acaban en dos espacios o en \, y con un espacio tras las
 * demás
 */
function joinLines(lines: string[]): string {
    return lines.map((line, index) => {
        let text = line.trim()
        if (index === lines.length - 1) {
            return text
        }
        if (line.endsWith('  ') || (text.endsWith('\\') && !text.endsWith('\\\\'))) {
            return `${text.replace(/\\$/, '').trimEnd()}\n`
        }
        return `${text} `
    }).join('')
}

/**
 * Lee una lista que empieza en una línea y la añade a los bloques
 *
 * @param lines - Las líneas
 * @param start - La línea en la que empieza
 * @param blocks - Los bloques a los que se añade
 * @param depth - Cuántas citas o listas la contienen
 * @returns La línea siguiente a la lista
 */
function parseList(lines: string[], start: number, blocks: Block[], depth: number): number {
    let first = ITEM.exec(lines[start]!)!
    let ordered = /\d/.test(first[2]!)
    let delimiter = ordered ? first[2]!.slice(-1) : first[2]!
    let items: Block[][] = []
    let i = start
    while (i < lines.length) {
        let match = ITEM.exec(lines[i]!)
        if (match === null || RULE.test(lines[i]!)) {
            break
        }
        let marker = match[2]!
        if (/\d/.test(marker) !== ordered || (ordered ? marker.slice(-1) : marker) !== delimiter) {
            break
        }
        let spaces = match[3] === undefined ? 1 : indentOf(match[3])
        let indent = match[1]!.length + marker.length + (spaces > 4 ? 1 : spaces)
        let content = [match[4] ?? '']
        i++
        while (i < lines.length) {
            let line = lines[i]!
            if (isBlank(line)) {
                let next = i + 1
                while (next < lines.length && isBlank(lines[next]!)) {
                    next++
                }
                if (next < lines.length && indentOf(lines[next]!) >= indent) {
                    for (; i < next; i++) {
                        content.push('')
                    }
                    continue
                }
                break
            }
            if (indentOf(line) >= indent) {
                content.push(line.slice(indent))
            } else if (!startsBlock(line) && !isBlank(content.at(-1)!)) {
                content.push(line.trim())
            } else {
                break
            }
            i++
        }
        items.push(parseBlocks(content, depth + 1))
        // la lista sigue tras líneas vacías si la siguiente es otro elemento
        let next = i
        while (next < lines.length && isBlank(lines[next]!)) {
            next++
        }
        if (next > i && next < lines.length && ITEM.test(lines[next]!)) {
            i = next
        }
    }
    blocks.push({ kind: 'list', ordered, start: ordered ? Number(first[2]!.slice(0, -1)) : 1, items })
    return i
}

/**
 * Las celdas de una fila de una tabla, sin los | de los lados (un \| es un | dentro de la celda)
 */
function cells(line: string): string[] {
    let row = line.trim()
    if (row.startsWith('|')) {
        row = row.slice(1)
    }
    if (row.endsWith('|') && !row.endsWith('\\|')) {
        row = row.slice(0, -1)
    }
    return row.split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g, '|'))
}

/**
 * Lee una tabla que empieza en una línea y la añade a los bloques
 *
 * @param lines - Las líneas
 * @param start - La línea de la cabecera
 * @param blocks - Los bloques a los que se añade
 * @returns La línea siguiente a la tabla
 */
function parseTable(lines: string[], start: number, blocks: Block[]): number {
    let head = cells(lines[start]!)
    let align: Align[] = cells(lines[start + 1]!).map(cell => {
        let left = cell.startsWith(':')
        let right = cell.endsWith(':')
        return left && right ? 'center' : right ? 'right' : left ? 'left' : null
    })
    while (align.length < head.length) {
        align.push(null)
    }
    let rows: Inline[][][] = []
    let i = start + 2
    while (i < lines.length && !isBlank(lines[i]!) && lines[i]!.includes('|') && !startsBlock(lines[i]!)) {
        let row = cells(lines[i]!).slice(0, head.length)
        while (row.length < head.length) {
            row.push('')
        }
        rows.push(row.map(cell => parseInline(cell)))
        i++
    }
    blocks.push({ kind: 'table', align: align.slice(0, head.length), head: head.map(cell => parseInline(cell)), rows })
    return i
}

/**
 * Los corchetes de un texto que se cierran, de una pasada: la posición del ] de cada [ (sin los escapados)
 */
function bracketPairs(text: string): Map<number, number> {
    let pairs = new Map<number, number>()
    let open: number[] = []
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '\\') {
            i++
        } else if (text[i] === '[') {
            open.push(i)
        } else if (text[i] === ']' && open.length > 0) {
            pairs.set(open.pop()!, i)
        }
    }
    return pairs
}

/**
 * Lee el destino de un enlace o una imagen, «(dirección "título")», que empieza en una posición
 *
 * @returns La dirección y la posición siguiente al ), o null si no es un destino
 */
function destination(text: string, open: number): { url: string, end: number } | null {
    if (text[open] !== '(') {
        return null
    }
    let i = open + 1
    while (text[i] === ' ') {
        i++
    }
    let url = ''
    if (text[i] === '<') {
        let close = text.indexOf('>', i)
        let newline = text.indexOf('\n', i)
        if (close === -1 || (newline !== -1 && newline < close)) {
            return null
        }
        url = text.slice(i + 1, close)
        i = close + 1
    } else {
        let depth = 0
        let from = i
        while (i < text.length && !SPACE.test(text[i]!)) {
            if (text[i] === '(') {
                depth++
            } else if (text[i] === ')') {
                if (depth === 0) {
                    break
                }
                depth--
            }
            i++
        }
        url = text.slice(from, i)
    }
    LINK_TITLE.lastIndex = i
    if (LINK_TITLE.exec(text) !== null) {
        i = LINK_TITLE.lastIndex
    }
    while (text[i] === ' ') {
        i++
    }
    return text[i] === ')' ? { url, end: i + 1 } : null
}

/** Una serie de marcas de negrita, cursiva o tachado, mientras se leen las piezas de texto. */
interface Delimiter {
    kind: 'delimiter'
    char: string
    count: number
    canOpen: boolean
    canClose: boolean
}

/**
 * Lee las piezas de texto de un bloque: escapes, código, imágenes, enlaces, enlaces sueltos, negrita, cursiva, tachado
 * y saltos de línea (\n)
 *
 * @param text - El texto del bloque
 * @param depth - Cuántos enlaces lo contienen
 */
export function parseInline(text: string, depth = 0): Inline[] {
    let tokens: (Inline | Delimiter)[] = []
    let buffer = ''
    let flush = () => {
        if (buffer !== '') {
            tokens.push({ kind: 'text', text: buffer })
            buffer = ''
        }
    }
    let push = (token: Inline | Delimiter) => {
        flush()
        tokens.push(token)
    }
    let brackets = bracketPairs(text)
    // las series de ` de cada largo que ya no tienen cierre más adelante
    let unclosedTicks = new Set<number>()

    let i = 0
    while (i < text.length) {
        let char = text[i]!

        if (char === '\\' && i + 1 < text.length && ESCAPABLE.test(text[i + 1]!)) {
            buffer += text[i + 1]
            i += 2
            continue
        }

        if (char === '\n') {
            push({ kind: 'break' })
            i++
            continue
        }

        if (char === '`') {
            let ticks = 1
            while (text[i + ticks] === '`') {
                ticks++
            }
            let close = unclosedTicks.has(ticks) ? -1 : closingTicks(text, i + ticks, ticks)
            if (close === -1) {
                unclosedTicks.add(ticks)
                buffer += '`'.repeat(ticks)
                i += ticks
                continue
            }
            let code = text.slice(i + ticks, close).replace(/\n/g, ' ')
            if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
                code = code.slice(1, -1)
            }
            push({ kind: 'code', text: code })
            i = close + ticks
            continue
        }

        let image = char === '!' && text[i + 1] === '['
        if ((image || char === '[') && depth < MAX_DEPTH) {
            let open = image ? i + 1 : i
            let close = brackets.get(open)
            let target = close === undefined ? null : destination(text, close + 1)
            if (target !== null) {
                let children = parseInline(text.slice(open + 1, close), depth + 1)
                let href = safeHref(target.url)
                if (image) {
                    let alt = plainText(children)
                    if (href !== null && attachmentOf(href) !== null) {
                        push({ kind: 'image', src: href, alt })
                    } else if (href !== null) {
                        push({ kind: 'link', href, children: [{ kind: 'text', text: alt || href }] })
                    } else {
                        buffer += alt
                    }
                } else if (href !== null) {
                    push({ kind: 'link', href, children })
                } else {
                    flush()
                    for (const child of children) {
                        tokens.push(child)
                    }
                }
                i = target.end
                continue
            }
        }

        if (char === '<') {
            AUTOLINK.lastIndex = i
            let auto = AUTOLINK.exec(text)
            if (auto !== null) {
                push({ kind: 'link', href: auto[1]!, children: [{ kind: 'text', text: auto[1]!.replace(/^mailto:/i, '') }] })
                i = AUTOLINK.lastIndex
                continue
            }
        }

        if ((char === 'h' || char === 'H') && !WORD.test(text[i - 1] ?? '')) {
            BARE_URL.lastIndex = i
            let bare = BARE_URL.exec(text)
            if (bare !== null) {
                push({ kind: 'link', href: bare[0], children: [{ kind: 'text', text: bare[0] }] })
                i = BARE_URL.lastIndex
                continue
            }
        }

        if (char === '*' || char === '_' || char === '~') {
            let count = 1
            while (text[i + count] === char) {
                count++
            }
            let before = text[i - 1] ?? ' '
            let after = text[i + count] ?? ' '
            let left = !SPACE.test(after)
            let right = !SPACE.test(before)
            if (char === '~' && count !== 2) {
                buffer += char.repeat(count)
            } else if (char === '_') {
                push({ kind: 'delimiter', char, count, canOpen: left && !WORD.test(before), canClose: right && !WORD.test(after) })
            } else {
                push({ kind: 'delimiter', char, count, canOpen: left, canClose: right })
            }
            i += count
            continue
        }

        buffer += char
        i++
    }
    flush()
    return mergeTexts(resolveEmphasis(tokens, depth))
}

/**
 * La posición de la serie de ` que cierra un código: la siguiente del mismo largo
 *
 * @returns Su posición, o -1 si no la hay
 */
function closingTicks(text: string, from: number, ticks: number): number {
    let i = text.indexOf('`', from)
    while (i !== -1) {
        let length = 1
        while (text[i + length] === '`') {
            length++
        }
        if (length === ticks) {
            return i
        }
        i = text.indexOf('`', i + length)
    }
    return -1
}

/**
 * Convierte las series de marcas en negritas, cursivas y tachados: cada una que puede cerrar se empareja con la
 * última abierta de su mismo signo (las abiertas que quedan en medio pasan a texto), con dos marcas si ambas las
 * tienen (negrita) o con una (cursiva); las que no se emparejan quedan como texto
 *
 * @param tokens - Las piezas y las series de marcas
 * @param depth - Cuántos enlaces las contienen
 */
function resolveEmphasis(tokens: (Inline | Delimiter)[], depth: number): Inline[] {
    let frames: { delimiter: Delimiter | null, nodes: Inline[] }[] = [{ delimiter: null, nodes: [] }]
    // cuántas series abiertas hay de cada signo
    let open = new Map<string, number>()

    let closeFrame = () => {
        let frame = frames.pop()!
        open.set(frame.delimiter!.char, open.get(frame.delimiter!.char)! - 1)
        let parent = frames.at(-1)!.nodes
        parent.push({ kind: 'text', text: frame.delimiter!.char.repeat(frame.delimiter!.count) })
        for (const node of frame.nodes) {
            parent.push(node)
        }
    }

    for (const token of tokens) {
        if (token.kind !== 'delimiter') {
            frames.at(-1)!.nodes.push(token)
            continue
        }
        let delimiter = { ...token }
        while (delimiter.count > 0 && delimiter.canClose && (open.get(delimiter.char) ?? 0) > 0) {
            while (frames.at(-1)!.delimiter!.char !== delimiter.char) {
                closeFrame()
            }
            let frame = frames.pop()!
            open.set(delimiter.char, open.get(delimiter.char)! - 1)
            let opener = frame.delimiter!
            let used = delimiter.char === '~' || (opener.count >= 2 && delimiter.count >= 2) ? 2 : 1
            let node: Inline = { kind: delimiter.char === '~' ? 'del' : used === 2 ? 'strong' : 'em', children: frame.nodes }
            opener.count -= used
            delimiter.count -= used
            if (opener.count > 0) {
                frames.push({ delimiter: opener, nodes: [node] })
                open.set(opener.char, open.get(opener.char)! + 1)
            } else {
                frames.at(-1)!.nodes.push(node)
            }
        }
        if (delimiter.count === 0) {
            continue
        }
        if (delimiter.canOpen && depth + frames.length <= MAX_DEPTH) {
            frames.push({ delimiter, nodes: [] })
            open.set(delimiter.char, (open.get(delimiter.char) ?? 0) + 1)
        } else {
            frames.at(-1)!.nodes.push({ kind: 'text', text: delimiter.char.repeat(delimiter.count) })
        }
    }
    while (frames.length > 1) {
        closeFrame()
    }
    return frames[0]!.nodes
}

/**
 * Une los textos seguidos de unas piezas, también dentro de las que tienen otras
 */
function mergeTexts(nodes: Inline[]): Inline[] {
    let merged: Inline[] = []
    for (const node of nodes) {
        let last = merged.at(-1)
        if (node.kind === 'text' && last?.kind === 'text') {
            merged[merged.length - 1] = { kind: 'text', text: last.text + node.text }
        } else if (node.kind === 'strong' || node.kind === 'em' || node.kind === 'del') {
            merged.push({ kind: node.kind, children: mergeTexts(node.children) })
        } else if (node.kind !== 'text' || node.text !== '') {
            merged.push(node)
        }
    }
    return merged
}

/**
 * El texto plano de unas piezas (p. ej. el texto alternativo de una imagen)
 *
 * @param nodes - Las piezas
 */
export function plainText(nodes: Inline[]): string {
    return nodes.map(node => {
        if (node.kind === 'text' || node.kind === 'code') {
            return node.text
        }
        if (node.kind === 'image') {
            return node.alt
        }
        if (node.kind === 'break') {
            return ' '
        }
        return plainText(node.children)
    }).join('')
}
