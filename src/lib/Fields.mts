/**
 * Las comprobaciones de los campos que llegan a la API, las mismas en la web y en el servidor: objetos, textos, enteros
 * e ids.
 */

/**
 * Si unos datos son un objeto
 */
export function isObject(data: unknown): data is Record<string, unknown> {
    return typeof data === 'object' && data !== null
}

/**
 * Los caracteres que se quitan de los textos: los de control (salvo el tabulador y el salto de línea), los sustitutos
 * sueltos, los invisibles, los de relleno y los que cambian el sentido del texto.
 */
const HIDDEN_CHARS = /[\x00-\x08\x0B-\x1F\x7F-\x9F\p{Cs}\u{AD}\u{61C}\u{115F}\u{1160}\u{17B4}\u{17B5}\u{180E}\u{200B}\u{200E}\u{200F}\u{202A}-\u{202E}\u{2060}-\u{2064}\u{2066}-\u{206F}\u{3164}\u{FEFF}\u{FFA0}\u{FFF9}-\u{FFFB}\u{E0001}]/gu

/** Las marcas que siguen a otras cuatro seguidas (p. ej. tildes apiladas). */
const EXTRA_MARKS = /(\p{M}{4})\p{M}+/gu

/** Los separadores de línea y de párrafo de Unicode. */
const LINE_SEPARATORS = /[\u{2028}\u{2029}]/gu

/** El carácter de sustitución (�), que deja un texto mal codificado en el lugar de cada letra que no se pudo leer. */
const REPLACEMENT_CHAR = '\u{FFFD}'

/**
 * Un texto limpio: sin los caracteres de HIDDEN_CHARS, en forma NFC, con cuatro marcas seguidas como máximo, sin
 * espacios a los lados y, si es de una línea, con cada grupo de espacios convertido en un espacio
 *
 * @param value - El valor recibido
 * @param max - El largo máximo
 * @param min - El largo mínimo (1: obligatorio)
 * @param multiline - Si admite saltos de línea y tabuladores
 * @returns El texto, o null si no es un texto, lleva el carácter de sustitución (mal codificado) o su largo no está
 * entre el mínimo y el máximo
 */
export function text(value: unknown, max: number, min = 0, multiline = false): string | null {
    if (typeof value !== 'string' || value.includes(REPLACEMENT_CHAR)) {
        return null
    }
    let clean = value.replace(HIDDEN_CHARS, '').normalize('NFC').replace(EXTRA_MARKS, '$1')
    if (multiline) {
        clean = clean.replace(LINE_SEPARATORS, '\n')
    } else {
        clean = clean.replace(/\s+/gu, ' ')
    }
    clean = clean.trim()
    return clean.length >= min && clean.length <= max ? clean : null
}

/**
 * Si un valor es un entero entre un mínimo y un máximo
 */
export function integer(value: unknown, min: number, max: number): value is number {
    return Number.isInteger(value) && (value as number) >= min && (value as number) <= max
}

/**
 * Si un valor es un id: un entero positivo
 */
export function id(value: unknown): value is number {
    return integer(value, 1, Number.MAX_SAFE_INTEGER)
}
