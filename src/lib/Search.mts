/**
 * La búsqueda por texto, la misma en la web y en el servidor: compara los textos sin tildes ni mayúsculas y con las
 * formas equivalentes de cada letra unificadas.
 */

/**
 * Un texto en minúsculas, sin tildes y con las formas equivalentes de cada letra unificadas (p. ej. «Ｌ» como «l»),
 * para buscar
 *
 * @param text - El texto
 */
export function plain(text: string): string {
    return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Si unos textos llevan, entre todos, cada palabra de una búsqueda
 *
 * @param search - Lo que se busca
 * @param texts - Los textos en los que se busca
 */
export function matches(search: string, texts: string[]): boolean {
    let haystack = plain(texts.join('\n'))
    return plain(search).split(/\s+/).filter(Boolean).every(word => haystack.includes(word))
}
