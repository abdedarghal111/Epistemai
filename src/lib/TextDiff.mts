/**
 * Las diferencias entre dos textos, palabra a palabra: los trozos que siguen igual, los que se quitan y los que se
 * añaden, en orden, con la subsecuencia común más larga de sus palabras (y sus espacios).
 */

/** Un trozo de la comparación de dos textos. */
export interface TextDiffPart {
    kind: 'same' | 'removed' | 'added'
    text: string
}

/** Las celdas que se comparan como mucho; si hacen falta más, el texto cambia entero. */
const MAX_CELLS = 4_000_000

/**
 * Las diferencias entre dos textos, palabra a palabra
 *
 * @param before - El texto de ahora
 * @param after - El texto nuevo
 * @returns Los trozos en orden, con los contiguos del mismo tipo juntos
 */
export function textDiff(before: string, after: string): TextDiffPart[] {
    let a = before.split(/(\s+)/).filter(token => token !== '')
    let b = after.split(/(\s+)/).filter(token => token !== '')
    let start = 0
    while (start < a.length && start < b.length && a[start] === b[start]) {
        start++
    }
    let end = 0
    while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) {
        end++
    }
    let parts: TextDiffPart[] = []
    let push = (kind: TextDiffPart['kind'], text: string) => {
        let last = parts.at(-1)
        if (last !== undefined && last.kind === kind) {
            last.text += text
        } else if (text !== '') {
            parts.push({ kind, text })
        }
    }

    push('same', a.slice(0, start).join(''))
    let middleA = a.slice(start, a.length - end)
    let middleB = b.slice(start, b.length - end)
    if ((middleA.length + 1) * (middleB.length + 1) > MAX_CELLS) {
        push('removed', middleA.join(''))
        push('added', middleB.join(''))
    } else {
        // lengths[i][j]: la subsecuencia común más larga de middleA desde i y middleB desde j
        let width = middleB.length + 1
        let lengths = new Uint32Array((middleA.length + 1) * width)
        for (let i = middleA.length - 1; i >= 0; i--) {
            for (let j = middleB.length - 1; j >= 0; j--) {
                lengths[i * width + j] = middleA[i] === middleB[j]
                    ? lengths[(i + 1) * width + j + 1]! + 1
                    : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
            }
        }
        let i = 0
        let j = 0
        while (i < middleA.length && j < middleB.length) {
            if (middleA[i] === middleB[j]) {
                push('same', middleA[i]!)
                i++
                j++
            } else if (lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!) {
                push('removed', middleA[i]!)
                i++
            } else {
                push('added', middleB[j]!)
                j++
            }
        }
        push('removed', middleA.slice(i).join(''))
        push('added', middleB.slice(j).join(''))
    }
    push('same', a.slice(a.length - end).join(''))
    return parts
}
