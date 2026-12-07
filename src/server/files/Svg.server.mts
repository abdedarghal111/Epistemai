/**
 * Limpieza y comprobación de los SVG subidos: cleanSvg lee el XML y lo vuelve a escribir solo con los elementos, los
 * atributos y los valores de dibujo de una lista blanca, y hasForbidden busca en un SVG lo que no puede llevar.
 */

/** El espacio de nombres de SVG. */
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** El espacio de nombres de XLink. */
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink'

/** El espacio de nombres de XML, declarado siempre con el prefijo xml. */
const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace'

/** Los elementos de SVG que se conservan. */
const ELEMENTS = new Set([
    'svg', 'g', 'defs', 'symbol', 'use', 'switch', 'title', 'desc', 'view', 'style',
    'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'image',
    'text', 'tspan', 'textPath',
    'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
    'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix',
    'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB',
    'feFuncG', 'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset',
    'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence',
    'animate', 'animateMotion', 'animateTransform', 'mpath', 'set',
])

/** Los elementos que se quitan conservando su contenido. */
const UNWRAPPED = new Set(['a'])

/** Los elementos de animación. */
const ANIMATIONS = new Set(['animate', 'animateMotion', 'animateTransform', 'set'])

/** Los atributos sin espacio de nombres que se conservan, además de href y de los aria-*. */
const ATTRIBUTES = new Set([
    // Generales
    'id', 'class', 'style', 'lang', 'role', 'focusable', 'version', 'baseProfile', 'type', 'media',
    'requiredFeatures', 'requiredExtensions', 'systemLanguage',
    // Geometría y coordenadas
    'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'fr', 'width', 'height', 'd',
    'points', 'pathLength', 'viewBox', 'preserveAspectRatio', 'transform', 'enable-background',
    // Degradados, patrones, recortes, máscaras y marcadores
    'offset', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'patternUnits', 'patternContentUnits',
    'patternTransform', 'clipPathUnits', 'maskUnits', 'maskContentUnits', 'markerUnits', 'markerWidth',
    'markerHeight', 'refX', 'refY', 'orient',
    // Texto
    'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'startOffset', 'method', 'spacing', 'side', 'path',
    // Filtros
    'filterUnits', 'primitiveUnits', 'in', 'in2', 'result', 'stdDeviation', 'edgeMode', 'mode',
    'operator', 'k1', 'k2', 'k3', 'k4', 'values', 'tableValues', 'slope', 'intercept', 'amplitude', 'exponent',
    'order', 'kernelMatrix', 'divisor', 'bias', 'targetX', 'targetY', 'kernelUnitLength', 'preserveAlpha',
    'surfaceScale', 'diffuseConstant', 'specularConstant', 'specularExponent', 'scale', 'xChannelSelector',
    'yChannelSelector', 'radius', 'baseFrequency', 'numOctaves', 'seed', 'stitchTiles', 'azimuth', 'elevation',
    'z', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'limitingConeAngle',
    // Animaciones
    'attributeName', 'attributeType', 'begin', 'dur', 'end', 'min', 'max', 'restart', 'repeatCount', 'repeatDur',
    'calcMode', 'keyTimes', 'keySplines', 'keyPoints', 'from', 'to', 'by', 'additive', 'accumulate', 'origin',
    // Propiedades de presentación
    'alignment-baseline', 'baseline-shift', 'clip', 'clip-path', 'clip-rule', 'color', 'color-interpolation',
    'color-interpolation-filters', 'color-profile', 'color-rendering', 'cursor', 'direction', 'display',
    'dominant-baseline', 'fill', 'fill-opacity', 'fill-rule', 'filter', 'flood-color', 'flood-opacity', 'font',
    'font-family', 'font-feature-settings', 'font-kerning', 'font-size', 'font-size-adjust', 'font-stretch',
    'font-style', 'font-variant', 'font-weight', 'glyph-orientation-horizontal', 'glyph-orientation-vertical',
    'image-rendering', 'isolation', 'kerning', 'letter-spacing', 'lighting-color', 'marker', 'marker-end',
    'marker-mid', 'marker-start', 'mask', 'mask-type', 'mix-blend-mode', 'opacity', 'overflow', 'paint-order',
    'pointer-events', 'shape-rendering', 'solid-color', 'solid-opacity', 'stop-color', 'stop-opacity', 'stroke',
    'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
    'stroke-opacity', 'stroke-width', 'text-anchor', 'text-decoration', 'text-rendering', 'transform-box',
    'transform-origin', 'unicode-bidi', 'vector-effect', 'visibility', 'white-space', 'word-spacing',
    'writing-mode',
])

/** Los valores máximos de los atributos de los filtros que más cuestan de dibujar. */
const LIMITS: Record<string, number> = { numOctaves: 10, radius: 100, order: 10 }

/** Los atributos del espacio de nombres de XML que se conservan. */
const XML_ATTRIBUTES = new Set(['space', 'lang'])

/** Las direcciones que admite un href: un elemento del propio SVG o una imagen en data:. */
const ALLOWED_HREF = /^\s*(#|data:image\/(png|jpeg|gif|webp)[;,])/i

/** Los valores de attributeName de una animación que crean eventos o enlaces. */
const FORBIDDEN_ANIMATION = /^\s*(on|([\w.-]+:)?href\s*$)/i

/**
 * Lo que no puede llevar un SVG: código (con o sin prefijo de espacio de nombres), contenido de otro tipo, entidades,
 * un DOCTYPE, instrucciones de proceso, eventos, animaciones de eventos o de enlaces, direcciones que ejecutan algo,
 * expresiones de CSS y enlaces o recursos de otros sitios (solo se admiten los internos, #…, y las imágenes en data:)
 */
const SVG_FORBIDDEN = [
    /<\s*([\w.-]+:)?(script|foreignobject|iframe|embed|object|handler|listener|include)\b/i,
    /<!\s*(entity|doctype)|<\?/i,
    /[\s"'/]on[a-z]+\s*=/i,
    /attributename\s*=\s*["']?\s*(on|([\w.-]+:)?href)/i,
    /(javascript|vbscript|livescript):/i,
    /data:(?!image\/(png|jpeg|gif|webp)[;,])/i,
    /\b(href|src)\s*=\s*["']?(?![#"']|data:image\/)/i,
    /url\(\s*["']?(?![#"']|data:image\/)/i,
    /@import|expression\s*\(|behavior\s*:|-moz-binding/i,
]

/** Los esquemas de dirección que ejecutan algo, buscados sin espacios. */
const FORBIDDEN_SCHEMES = /(javascript|vbscript|livescript):/i

/** Las entidades predefinidas de XML. */
const PREDEFINED_ENTITIES: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

/** La profundidad máxima de los elementos. */
const MAX_DEPTH = 200

/** El número máximo de caracteres que pueden añadir las entidades propias de un SVG. */
const MAX_EXPANSION = 1_000_000

/** El número máximo de elementos que se dibujan, contando cada copia de los que se usan desde otros (con href). */
const MAX_INSTANCES = 1_000_000

/** La profundidad máxima de los elementos contando las referencias de unos a otros. */
const MAX_REFERENCE_DEPTH = 1000

/** Un nombre de XML (solo con caracteres ASCII). */
const NAME = '[A-Za-z_][\\w.:-]*'

/** El principio de un DOCTYPE, con su identificador externo. */
const DOCTYPE = new RegExp(`<!DOCTYPE\\s+${NAME}(?:\\s+(?:PUBLIC\\s+(?:"[^"]*"|'[^']*')\\s+(?:"[^"]*"|'[^']*')|SYSTEM\\s+(?:"[^"]*"|'[^']*')))?\\s*`, 'y')

/** Una entidad interna de un DOCTYPE. */
const ENTITY = new RegExp(`<!ENTITY\\s+(${NAME})\\s+(?:"([^"]*)"|'([^']*)')\\s*>`, 'y')

/** El nombre de una etiqueta de apertura. */
const START_TAG = new RegExp(`<(${NAME})`, 'y')

/** Un atributo de una etiqueta. */
const ATTRIBUTE = new RegExp(`(${NAME})\\s*=\\s*(?:"([^"<]*)"|'([^'<]*)')`, 'y')

/** Una etiqueta de cierre. */
const END_TAG = new RegExp(`</(${NAME})\\s*>`, 'y')

/** Un elemento leído de un XML, con sus nombres tal como se escribieron y sus valores ya decodificados. */
interface XmlElement {
    name: string
    attributes: [string, string][]
    children: (XmlElement | string)[]
}

/** Las entidades propias de un XML y los caracteres que todavía pueden añadir. */
interface Entities {
    values: Map<string, string>
    budget: number
}

/**
 * Busca en un SVG lo que no puede llevar (SVG_FORBIDDEN), con sus referencias de caracteres decodificadas, y los
 * esquemas que ejecutan algo aunque estén partidos con espacios
 *
 * @param text - El SVG o un trozo de él
 * @returns Si lleva algo prohibido
 */
export function hasForbidden(text: string): boolean {
    let decoded = decodeReferences(text)
    return SVG_FORBIDDEN.some(pattern => pattern.test(decoded)) || FORBIDDEN_SCHEMES.test(decoded.replace(/[\s\0]+/g, ''))
}

/**
 * Un texto con sus referencias de caracteres de XML cambiadas por los caracteres (p. ej. «&#106;» por «j»)
 */
function decodeReferences(text: string): string {
    let character = (code: number, reference: string) => code <= 0x10ffff ? String.fromCodePoint(code) : reference
    return text
        .replace(/&#x([0-9a-f]+);?/gi, (reference, hex: string) => character(parseInt(hex, 16), reference))
        .replace(/&#(\d+);?/g, (reference, decimal: string) => character(parseInt(decimal, 10), reference))
        .replace(/&colon;/gi, ':')
        .replace(/&(tab|newline);/gi, ' ')
}

/**
 * Rehace un SVG con solo lo de las listas blancas: los elementos de ELEMENTS del espacio de nombres de SVG (los de
 * UNWRAPPED, sin la etiqueta pero con su contenido), sus atributos de ATTRIBUTES, href y xlink:href hacia el propio SVG o
 * una imagen en data:, xml:space y xml:lang, y los textos. Quita lo que lleve algo de hasForbidden, las animaciones de
 * eventos o de enlaces, los valores de los filtros por encima de LIMITS, los comentarios, las instrucciones de proceso
 * y el DOCTYPE, con sus entidades ya sustituidas
 *
 * @param text - El SVG
 * @returns El SVG limpio, o null si no es un XML válido cuya raíz es un svg, o dibuja más de MAX_INSTANCES elementos
 */
export function cleanSvg(text: string): string | null {
    let root = parseXml(text.replace(/^﻿/, '').replace(/\r\n?/g, '\n'))
    if (root === null || instancesOf(root) === null) {
        return null
    }
    let scope = namespacesOf(root, new Map([['xml', XML_NAMESPACE]]))
    if (!isSvgElement(root.name, scope, 'svg')) {
        return null
    }
    let usesXlink = { value: false }
    let attributes = cleanAttributes(root, scope, usesXlink)
    let content = cleanChildren(root, scope, usesXlink)
    let xlink = usesXlink.value ? ` xmlns:xlink="${XLINK_NAMESPACE}"` : ''
    return `<svg xmlns="${SVG_NAMESPACE}"${xlink}${attributes}>${content}</svg>`
}

/**
 * Los elementos que dibuja un XML: cada elemento cuenta una vez más las de su contenido y, si tiene un href a un id del
 * propio XML, las del elemento al que apunta
 *
 * @param root - El elemento raíz
 * @returns El número de elementos, o null si pasa de MAX_INSTANCES o de MAX_REFERENCE_DEPTH, o las referencias forman
 * un ciclo
 */
function instancesOf(root: XmlElement): number | null {
    let byId = new Map<string, XmlElement>()
    let pending = [root]
    for (let element = pending.pop(); element !== undefined; element = pending.pop()) {
        let id = element.attributes.find(([name]) => name === 'id')?.[1]
        if (id !== undefined && !byId.has(id)) {
            byId.set(id, element)
        }
        pending.push(...element.children.filter(child => typeof child !== 'string'))
    }
    let counted = new Map<XmlElement, number>()
    let counting = new Set<XmlElement>()
    let count = (element: XmlElement, depth: number): number | null => {
        let known = counted.get(element)
        if (known !== undefined) {
            return known
        }
        if (counting.has(element) || depth > MAX_REFERENCE_DEPTH) {
            return null
        }
        counting.add(element)
        let total = 1
        let href = element.attributes.find(([name]) => name === 'href' || name.endsWith(':href'))?.[1].trim()
        let referenced = href?.startsWith('#') ? byId.get(href.slice(1)) : undefined
        for (const child of [...element.children, ...(referenced ? [referenced] : [])]) {
            let instances = typeof child === 'string' ? 0 : count(child, depth + 1)
            if (instances === null) {
                return null
            }
            total += instances
            if (total > MAX_INSTANCES) {
                return null
            }
        }
        counting.delete(element)
        counted.set(element, total)
        return total
    }
    return count(root, 0)
}

/**
 * Lee un XML: sus elementos, atributos y textos, sin los comentarios, las instrucciones de proceso ni el DOCTYPE
 *
 * @param text - El XML
 * @returns Su elemento raíz, o null si no es un XML válido o pasa de MAX_DEPTH o de MAX_EXPANSION
 */
function parseXml(text: string): XmlElement | null {
    let entities: Entities = { values: new Map(), budget: MAX_EXPANSION }
    let root: XmlElement | null = null
    let stack: XmlElement[] = []
    let position = 0
    while (position < text.length) {
        let parent = stack[stack.length - 1]
        if (text.startsWith('<!--', position)) {
            let end = text.indexOf('-->', position + 4)
            if (end < 0) {
                return null
            }
            position = end + 3
        } else if (text.startsWith('<![CDATA[', position)) {
            let end = text.indexOf(']]>', position + 9)
            if (end < 0 || parent === undefined) {
                return null
            }
            parent.children.push(text.slice(position + 9, end))
            position = end + 3
        } else if (text.startsWith('<?', position)) {
            let end = text.indexOf('?>', position + 2)
            if (end < 0) {
                return null
            }
            position = end + 2
        } else if (text.startsWith('<!DOCTYPE', position)) {
            if (root !== null) {
                return null
            }
            let end = parseDoctype(text, position, entities)
            if (end === null) {
                return null
            }
            position = end
        } else if (text.startsWith('</', position)) {
            END_TAG.lastIndex = position
            let match = END_TAG.exec(text)
            if (match === null || parent === undefined || match[1] !== parent.name) {
                return null
            }
            stack.pop()
            position = END_TAG.lastIndex
        } else if (text[position] === '<') {
            let tag = parseStartTag(text, position, entities)
            if (tag === null || (parent === undefined && root !== null)) {
                return null
            }
            if (parent === undefined) {
                root = tag.element
            } else {
                parent.children.push(tag.element)
            }
            if (!tag.empty) {
                stack.push(tag.element)
                if (stack.length > MAX_DEPTH) {
                    return null
                }
            }
            position = tag.end
        } else {
            let end = text.indexOf('<', position)
            end = end < 0 ? text.length : end
            let raw = text.slice(position, end)
            if (parent === undefined) {
                if (raw.trim() !== '') {
                    return null
                }
            } else {
                let decoded = decodeXml(raw, entities)
                if (decoded === null) {
                    return null
                }
                parent.children.push(decoded)
            }
            position = end
        }
    }
    return stack.length === 0 ? root : null
}

/**
 * Lee un DOCTYPE y guarda sus entidades internas (con un texto sin etiquetas ni otras entidades)
 *
 * @param text - El XML
 * @param position - Dónde empieza el DOCTYPE
 * @param entities - Donde se guardan las entidades
 * @returns Dónde acaba, o null si no es válido o declara algo que no sea una entidad interna
 */
function parseDoctype(text: string, position: number, entities: Entities): number | null {
    DOCTYPE.lastIndex = position
    if (DOCTYPE.exec(text) === null) {
        return null
    }
    position = DOCTYPE.lastIndex
    if (text[position] === '[') {
        position++
        while (text[position] !== ']') {
            ENTITY.lastIndex = position
            let entity = ENTITY.exec(text)
            if (/\s/.test(text[position] ?? '')) {
                position++
            } else if (text.startsWith('<!--', position)) {
                let end = text.indexOf('-->', position + 4)
                if (end < 0) {
                    return null
                }
                position = end + 3
            } else if (entity !== null) {
                let value = decodeXml(entity[2] ?? entity[3]!, { values: new Map(), budget: 0 })
                if (value === null || value.includes('<')) {
                    return null
                }
                if (!entities.values.has(entity[1]!)) {
                    entities.values.set(entity[1]!, value)
                }
                position = ENTITY.lastIndex
            } else {
                return null
            }
        }
        position++
        while (/\s/.test(text[position] ?? '')) {
            position++
        }
    }
    return text[position] === '>' ? position + 1 : null
}

/**
 * Lee una etiqueta de apertura con sus atributos (separados por espacios, entre comillas y sin repetirse)
 *
 * @param text - El XML
 * @param position - Dónde empieza la etiqueta
 * @param entities - Las entidades del XML
 * @returns El elemento, si se cierra en la misma etiqueta y dónde acaba, o null si no es válida
 */
function parseStartTag(text: string, position: number, entities: Entities): { element: XmlElement, empty: boolean, end: number } | null {
    START_TAG.lastIndex = position
    let name = START_TAG.exec(text)
    if (name === null) {
        return null
    }
    let element: XmlElement = { name: name[1]!, attributes: [], children: [] }
    position = START_TAG.lastIndex
    while (position < text.length) {
        let start = position
        while (/\s/.test(text[position] ?? '')) {
            position++
        }
        if (text.startsWith('/>', position)) {
            return { element, empty: true, end: position + 2 }
        }
        if (text[position] === '>') {
            return { element, empty: false, end: position + 1 }
        }
        ATTRIBUTE.lastIndex = position
        let attribute = ATTRIBUTE.exec(text)
        if (position === start || attribute === null) {
            return null
        }
        let attributeName = attribute[1]!
        let value = decodeXml(attribute[2] ?? attribute[3]!, entities)
        if (value === null || element.attributes.some(([other]) => other === attributeName)) {
            return null
        }
        element.attributes.push([attributeName, value])
        position = ATTRIBUTE.lastIndex
    }
    return null
}

/**
 * Un texto de XML con sus referencias (de caracteres, predefinidas y entidades propias) cambiadas por su texto
 *
 * @param raw - El texto tal como está escrito
 * @param entities - Las entidades propias, cuyo texto se resta de lo que todavía pueden añadir
 * @returns El texto, o null si lleva un & suelto, una referencia desconocida o a un carácter que no admite XML, o pasa
 * de lo que pueden añadir las entidades
 */
function decodeXml(raw: string, entities: Entities): string | null {
    let failed = false
    let decoded = raw.replace(/&([^;&]*);?/g, (reference, body: string) => {
        let value: string | undefined
        let numeric = /^#(x[0-9a-f]+|\d+)$/i.exec(body)
        if (!reference.endsWith(';')) {
            value = undefined
        } else if (numeric !== null) {
            let digits = numeric[1]!
            let code = /^x/i.test(digits) ? parseInt(digits.slice(1), 16) : parseInt(digits, 10)
            value = isXmlCharacter(code) ? String.fromCodePoint(code) : undefined
        } else if (Object.hasOwn(PREDEFINED_ENTITIES, body)) {
            value = PREDEFINED_ENTITIES[body]
        } else {
            value = entities.values.get(body)
            entities.budget -= value?.length ?? 0
        }
        if (value === undefined || entities.budget < 0) {
            failed = true
            return ''
        }
        return value
    })
    return failed ? null : decoded
}

/**
 * Si un carácter es de los que admite XML
 */
function isXmlCharacter(code: number): boolean {
    return code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)
}

/**
 * Los espacios de nombres de un elemento: los de fuera más los que declara con xmlns y xmlns:prefijo
 *
 * @param element - El elemento
 * @param outer - Los espacios de nombres de fuera, por prefijo ('' el de por defecto)
 */
function namespacesOf(element: XmlElement, outer: Map<string, string>): Map<string, string> {
    let declared = element.attributes.filter(([name]) => name === 'xmlns' || name.startsWith('xmlns:'))
    if (declared.length === 0) {
        return outer
    }
    let scope = new Map(outer)
    for (const [name, value] of declared) {
        scope.set(name === 'xmlns' ? '' : name.slice(6), value)
    }
    return scope
}

/**
 * El prefijo y el nombre local de un nombre de XML
 */
function splitName(name: string): [string, string] {
    let colon = name.indexOf(':')
    return colon < 0 ? ['', name] : [name.slice(0, colon), name.slice(colon + 1)]
}

/**
 * Si un nombre de elemento es del espacio de nombres de SVG y, si se da, tiene un nombre local
 */
function isSvgElement(name: string, scope: Map<string, string>, local?: string): boolean {
    let [prefix, localName] = splitName(name)
    return scope.get(prefix) === SVG_NAMESPACE && (local === undefined || localName === local)
}

/**
 * Los atributos de un elemento que se conservan, ya escritos (con un espacio delante de cada uno)
 *
 * @param element - El elemento
 * @param scope - Sus espacios de nombres
 * @param usesXlink - Se marca si se conserva un xlink:href
 */
function cleanAttributes(element: XmlElement, scope: Map<string, string>, usesXlink: { value: boolean }): string {
    let output = ''
    for (const [name, value] of element.attributes) {
        let [prefix, local] = splitName(name)
        let namespace = prefix === '' ? '' : scope.get(prefix)
        let written: string | null = null
        if (namespace === '' && (ATTRIBUTES.has(local) || local === 'href' || local.startsWith('aria-'))) {
            written = local
        } else if (namespace === XLINK_NAMESPACE && local === 'href') {
            written = 'xlink:href'
        } else if (namespace === XML_NAMESPACE && XML_ATTRIBUTES.has(local)) {
            written = `xml:${local}`
        }
        let limit = written === local && Object.hasOwn(LIMITS, local) ? LIMITS[local] : undefined
        let overLimit = limit !== undefined && (value.match(/[\d.]+(e[+-]?\d+)?/gi) ?? []).some(number => Number(number) > limit)
        if (written === null || overLimit || (local === 'href' && !ALLOWED_HREF.test(value)) || hasForbidden(` ${written}="${value}"`)) {
            continue
        }
        usesXlink.value ||= written === 'xlink:href'
        output += ` ${written}="${escapeAttribute(value)}"`
    }
    return output
}

/**
 * El contenido de un elemento que se conserva, ya escrito: sus textos sin nada de hasForbidden y sus elementos limpios
 *
 * @param element - El elemento
 * @param scope - Sus espacios de nombres
 * @param usesXlink - Se marca si se conserva un xlink:href
 */
function cleanChildren(element: XmlElement, scope: Map<string, string>, usesXlink: { value: boolean }): string {
    let output = ''
    for (const child of element.children) {
        if (typeof child === 'string') {
            output += hasForbidden(child) ? '' : escapeText(child)
        } else {
            output += cleanElement(child, scope, usesXlink)
        }
    }
    return output
}

/**
 * Un elemento limpio, ya escrito: vacío si no es de ELEMENTS o es una animación de eventos o de enlaces, solo su
 * contenido si es de UNWRAPPED, y sin el texto de un style que lleva algo de hasForbidden
 *
 * @param element - El elemento
 * @param outer - Los espacios de nombres de fuera
 * @param usesXlink - Se marca si se conserva un xlink:href
 */
function cleanElement(element: XmlElement, outer: Map<string, string>, usesXlink: { value: boolean }): string {
    let scope = namespacesOf(element, outer)
    if (!isSvgElement(element.name, scope)) {
        return ''
    }
    let local = splitName(element.name)[1]
    if (UNWRAPPED.has(local)) {
        return cleanChildren(element, scope, usesXlink)
    }
    let animated = element.attributes.find(([name]) => name === 'attributeName')?.[1]
    if (!ELEMENTS.has(local) || (ANIMATIONS.has(local) && animated !== undefined && FORBIDDEN_ANIMATION.test(animated))) {
        return ''
    }
    let attributes = cleanAttributes(element, scope, usesXlink)
    let content: string
    if (local === 'style') {
        let css = element.children.filter(child => typeof child === 'string').join('')
        content = hasForbidden(css) ? '' : escapeText(css)
    } else {
        content = cleanChildren(element, scope, usesXlink)
    }
    return content === '' ? `<${local}${attributes}/>` : `<${local}${attributes}>${content}</${local}>`
}

/**
 * Un texto escrito para ir dentro de un elemento de XML
 */
function escapeText(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Un texto escrito para ir entre comillas dobles en un atributo de XML
 */
function escapeAttribute(text: string): string {
    return escapeText(text).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;')
}
