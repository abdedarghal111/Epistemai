/**
 * Tests de la preparación de los archivos subidos: las imágenes se rehacen en WebP orientadas y sin metadatos, los SVG
 * se rehacen con solo sus piezas de dibujo y se comprueba después que no llevan código ni enlaces a otros sitios, y el
 * resto se acepta solo con una extensión permitida y un contenido que cuadra con ella.
 */
import sharp from 'sharp'
import { readdirSync, readFileSync } from 'fs'
import { resolve } from 'path'
import { gzipSync } from 'zlib'
import { TEST_FILES_DIR_PATH } from '@server/core/paths.server.mjs'
import { checkSvg, imagePreview, imageToWebp, prepareAttachment, UploadError, withExtension } from '@server/files/Uploads.server.mjs'
import { hasForbidden } from '@server/files/Svg.server.mjs'

/** La carpeta de los SVG de ataque, con una carpeta por técnica; los que empiezan por «rechazo-» se tienen que rechazar. */
const ATTACK_FILES = resolve(TEST_FILES_DIR_PATH, 'Uploads', 'svg')

/** Las técnicas de los SVG de ataque que no se reconocen por lo que llevan escrito, sino por lo que cuesta dibujarlos. */
const COST_TECHNIQUES = ['dos']

/** Lo que delata que un ataque de los archivos sigue en un SVG limpio. */
const FILE_DANGER = /script|alert|cookie|atob|eval|fetch|location|atacante|169\.254|localhost|127\.0\.0\.1|10\.0\.0|192\.168|\[::1\]|passwd|shadow|win\.ini|hostname|servidor|gopher|ftp:|jar:|file:|foreignObject|iframe|\b(form|meta|embed|object|button|input|handler|listener|include|target|download)\b|import|expression|behavior|binding|<!|<\?|\son[a-z]+\s*=|data:(?!image\/png)/i

/**
 * Los SVG de ataque de ATTACK_FILES
 */
function attackFiles(): { technique: string, name: string, content: string }[] {
    return readdirSync(ATTACK_FILES).flatMap(technique => readdirSync(resolve(ATTACK_FILES, technique)).map(name => ({
        technique,
        name,
        content: readFileSync(resolve(ATTACK_FILES, technique, name), 'utf-8'),
    })))
}

/**
 * Un SVG de 40×20 con un contenido
 */
function SVG(content: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="20" viewBox="0 0 40 20">${content}</svg>`
}

/**
 * Una foto JPEG de 40×20 con EXIF (girada 90° y con un texto de copyright)
 */
async function photoWithExif(): Promise<Buffer> {
    return sharp({ create: { width: 40, height: 20, channels: 3, background: '#2f5d46' } })
        .withExif({ IFD0: { Copyright: 'Epistemai' } })
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer()
}

/**
 * Los píxeles de un SVG dibujado con sharp
 */
async function pixels(svg: string): Promise<Buffer> {
    return sharp(Buffer.from(svg)).raw().toBuffer()
}

/**
 * Un SVG subido como adjunto, ya preparado
 *
 * @returns Su texto, o null si se rechaza con un UploadError
 */
async function prepared(content: string): Promise<string | null> {
    try {
        return (await prepareAttachment(Buffer.from(content), 'plano.svg')).data.toString()
    } catch (error) {
        if (error instanceof UploadError) {
            return null
        }
        throw error
    }
}

/** Lo que delata que un ataque sigue en un SVG limpio. */
const DANGER = /alert|msgbox|ejemplo\.com|passwd|win\.ini|script|iframe|foreignObject|include|import|expression|behavior|binding|srcdoc|<!|<\?|\son[a-z]+\s*=|data:(?!image\/png)/i

/** Un SVG de Illustrator, con sus entidades en el DOCTYPE. */
const ILLUSTRATOR = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generator: Adobe Illustrator 27.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
	<!ENTITY ns_svg "http://www.w3.org/2000/svg">
	<!ENTITY ns_xlink "http://www.w3.org/1999/xlink">
]>
<svg version="1.1" xmlns="&ns_svg;" xmlns:xlink="&ns_xlink;" x="0px" y="0px" width="40px" height="20px" viewBox="0 0 40 20" enable-background="new 0 0 40 20" xml:space="preserve">
<style type="text/css">
	.st0{fill:#2F5D46;}
	.st1{fill:none;stroke:#FFFFFF;stroke-width:0.5;}
</style>
<rect class="st0" width="40" height="20"/>
<path class="st1" d="M2,18 L20,2 L38,18"/>
</svg>
`

/** Un SVG de Inkscape, con sus metadatos y los datos del editor. */
const INKSCAPE = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Created with Inkscape (http://www.inkscape.org/) -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:cc="http://creativecommons.org/ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" width="40" height="20" viewBox="0 0 40 20" version="1.1" id="svg1" inkscape:version="1.3 (0e150ed, 2023-07-21)" sodipodi:docname="plano.svg">
<sodipodi:namedview id="namedview1" pagecolor="#ffffff" bordercolor="#000000" inkscape:zoom="1" inkscape:current-layer="layer1"/>
<metadata id="metadata1"><rdf:RDF><cc:Work rdf:about=""><dc:creator><cc:Agent><dc:title>Ana Pérez</dc:title></cc:Agent></dc:creator><cc:license rdf:resource="http://creativecommons.org/licenses/by/4.0/"/></cc:Work></rdf:RDF></metadata>
<defs id="defs1"><linearGradient id="g1" inkscape:collect="always"><stop style="stop-color:#2f5d46;stop-opacity:1" offset="0" id="stop1"/><stop style="stop-color:#e3eee6;stop-opacity:1" offset="1" id="stop2"/></linearGradient></defs>
<g inkscape:label="Capa 1" inkscape:groupmode="layer" id="layer1"><path d="M 0,0 H 40 V 20 Z" style="fill:url(#g1);stroke:none" id="path1" sodipodi:nodetypes="cccc"/><text xml:space="preserve" style="font-size:4px;font-family:sans-serif" x="2" y="16" id="text1"><tspan sodipodi:role="line" x="2" y="16" id="tspan1">Pieza 1</tspan></text></g>
</svg>
`

/** Un SVG con todas las clases de piezas de dibujo. */
const DRAWING = SVG(`<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox" spreadMethod="pad"><stop offset="0" stop-color="#2f5d46" stop-opacity="1"/><stop offset="1" stop-color="#e3eee6"/></linearGradient>
<radialGradient id="rg" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#9a3b2a"/><stop offset="1" stop-color="#f7e6e0"/></radialGradient>
<pattern id="p" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0L4 4" stroke="#2a2620" stroke-width="0.5"/></pattern>
<clipPath id="c"><circle cx="20" cy="10" r="9"/></clipPath>
<mask id="m"><rect width="40" height="20" fill="#fff"/><circle cx="30" cy="10" r="3" fill="#000"/></mask>
<marker id="k" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0 0L4 2L0 4z" fill="#2d4e7a"/></marker>
<filter id="f" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur in="SourceAlpha" stdDeviation="0.5" result="b"/><feOffset in="b" dx="0.5" dy="0.5" result="o"/><feFlood flood-color="#2a2620" flood-opacity="0.4"/><feComposite in2="o" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<symbol id="s" viewBox="0 0 10 10"><polygon points="5,0 10,10 0,10" fill="#7a5410"/></symbol>
</defs>
<rect width="40" height="20" fill="url(#g)"/>
<g clip-path="url(#c)" mask="url(#m)"><rect width="40" height="20" fill="url(#p)"/></g>
<ellipse cx="8" cy="10" rx="4" ry="3" fill="url(#rg)" filter="url(#f)"/>
<polyline points="2,18 10,14 18,18" fill="none" stroke="#2d4e7a" marker-end="url(#k)"/>
<line x1="20" y1="2" x2="38" y2="2" stroke="#2a2620" stroke-dasharray="2 1" stroke-linecap="round"/>
<use href="#s" x="30" y="10" width="8" height="8"/><use xlink:href="#s" x="30" y="2" width="6" height="6" transform="rotate(10 33 5)"/>
<image x="36" y="16" width="2" height="2" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="/>
<text x="2" y="8" font-family="sans-serif" font-size="4" xml:space="preserve">Ø 20 <tspan dx="1" font-weight="bold">mm</tspan> &amp; 0,15 &lt; 1</text>
<rect x="1" y="1" width="2" height="2" style="fill: url('#g'); stroke: #2a2620"><animate attributeName="x" from="1" to="5" dur="2s" repeatCount="indefinite"/></rect>
<switch><g systemLanguage="es" aria-label="Plano"><title>Plano</title><desc>Pieza de prueba</desc></g></switch>`)

/** Ataques reales contra los SVG: código, eventos, enlaces y recursos de otros sitios, CSS y trucos de XML. */
const ATTACKS: [string, string][] = [
    // código y eventos
    ['script', SVG('<script>alert(1)</script>')],
    ['script en mayúsculas', SVG('<SCRIPT >alert(1)</SCRIPT>')],
    ['script en CDATA', SVG('<script><![CDATA[alert(1)]]></script>')],
    ['script con href a data', SVG('<script href="data:text/javascript,alert(1)"/>')],
    ['script con prefijo', '<x:svg xmlns:x="http://www.w3.org/2000/svg"><x:script>alert(1)</x:script></x:svg>'],
    ['script con prefijo svg', SVG('<svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script>')],
    ['script de XHTML', SVG('<html:script xmlns:html="http://www.w3.org/1999/xhtml">alert(1)</html:script>')],
    ['foreignObject con HTML', SVG('<foreignObject width="10" height="10"><body xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></body></foreignObject>')],
    ['iframe', SVG('<iframe src="https://ejemplo.com"/>')],
    ['iframe con srcdoc', SVG('<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"/>')],
    ['XInclude de un fichero', SVG('<xi:include xmlns:xi="http://www.w3.org/2001/XInclude" parse="text" href="file:///etc/passwd"/>')],
    ['onload en la raíz', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'],
    ['evento', SVG('<rect onload="alert(1)"/>')],
    ['evento con salto de línea y mayúsculas', SVG('<rect\n\tOnMouseOver\n=\n"alert(1)"/>')],
    ['onbegin de una animación', SVG('<animate onbegin="alert(1)" attributeName="x" dur="1s"/>')],
    ['onend de un set', SVG('<set onend="alert(1)" attributeName="x" to="1" dur="1s"/>')],
    ['discard con onbegin', SVG('<discard onbegin="alert(1)"/>')],
    ['evento escondido en otro atributo', SVG('<text font-family="x onload=alert(1)">x</text>')],
    // animaciones que crean eventos o enlaces
    ['set de un evento', SVG('<set attributeName="onmouseover" to="alert(1)"/>')],
    ['animate de un evento', SVG('<animate attributeName="onclick" values="alert(1)"/>')],
    ['set de href', SVG('<a><set attributeName="href" to="https://ejemplo.com"/><text>x</text></a>')],
    ['animate de xlink:href', SVG('<a><animate attributeName="xlink:href" values="javascript:alert(1)"/><text>x</text></a>')],
    ['set de href con prefijo raro', SVG('<a><set attributeName="foo:href" to="https://ejemplo.com"/><text>x</text></a>')],
    ['values de animate', SVG('<animate attributeName="x" values="javascript:alert(1)"/>')],
    // direcciones javascript: escondidas
    ['enlace javascript', SVG('<a href="javascript:alert(1)"><text>x</text></a>')],
    ['entidad decimal', SVG('<a href="&#106;avascript:alert(1)"><text>x</text></a>')],
    ['entidad decimal con ceros', SVG('<a href="&#0000106;&#0000097;vascript:alert(1)"><text>x</text></a>')],
    ['entidad hexadecimal y dos puntos como entidad', SVG('<a href="&#x6A;avascript&#58;alert(1)"><text>x</text></a>')],
    ['tabulador dentro', SVG('<a href="java\tscript:alert(1)"><text>x</text></a>')],
    ['tabulador como entidad', SVG('<a href="jav&#x09;ascript:alert(1)"><text>x</text></a>')],
    ['espacios delante', SVG('<a href="   javascript:alert(1)"><text>x</text></a>')],
    ['vbscript', SVG('<a href="vbscript:msgbox(1)"><text>x</text></a>')],
    ['enlace a otro sitio', SVG('<a xlink:href="https://ejemplo.com"><text>x</text></a>')],
    // recursos de otros sitios
    ['image remota', SVG('<image href="https://ejemplo.com/rastreo.png"/>')],
    ['image con protocolo relativo', SVG('<image href="//ejemplo.com/rastreo.png"/>')],
    ['image con xlink', SVG('<image xlink:href="https://ejemplo.com/rastreo.png"/>')],
    ['feImage remota', SVG('<filter id="f"><feImage href="https://ejemplo.com/a.png"/></filter>')],
    ['use de otro SVG', SVG('<use href="https://ejemplo.com/iconos.svg#a"/>')],
    ['use de un fichero', SVG('<use href="otro.svg#a"/>')],
    ['use de un SVG en data', SVG('<use href="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+#x"/>')],
    ['image de un SVG en data', SVG('<image href="data:image/svg+xml;base64,PHN2Zz4="/>')],
    ['image de un HTML en data', SVG('<image href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="/>')],
    ['fichero local', SVG('<image href="file:///C:/Windows/win.ini"/>')],
    // CSS
    ['fondo remoto en style', SVG('<rect style="fill: url(https://ejemplo.com/a.svg#b)"/>')],
    ['relleno remoto', SVG('<rect fill="url(https://ejemplo.com/a.svg#b)"/>')],
    ['import en style', SVG('<style>@import url("https://ejemplo.com/a.css");</style>')],
    ['import con entidades', SVG('<style>&#64;import "https://ejemplo.com/a.css";</style>')],
    ['import en CDATA', SVG('<style><![CDATA[@import "https://ejemplo.com/a.css";]]></style>')],
    ['fuente remota', SVG('<style>@font-face { font-family: a; src: url(https://ejemplo.com/a.woff) }</style>')],
    ['expression de IE', SVG('<rect style="width: expression(alert(1))"/>')],
    ['behavior de IE', SVG('<rect style="behavior: url(#x)"/>')],
    ['moz-binding', SVG('<rect style="-moz-binding: url(#x)"/>')],
    // XML
    ['entidad interna', `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa">]>${SVG('<text>&a;</text>')}`],
    ['entidades que se multiplican', `<!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]>${SVG('<text>&b;</text>')}`],
    ['entidad externa', `<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]>${SVG('<text>&x;</text>')}`],
    ['entidad de parámetro', `<!DOCTYPE svg [<!ENTITY % x SYSTEM "https://ejemplo.com/a.dtd"> %x;]>${SVG('')}`],
    ['entidad con script', `<!DOCTYPE svg [<!ENTITY s "<script>alert(1)</script>">]>${SVG('&s;')}`],
    ['DOCTYPE con espacios', `<! DOCTYPE svg>${SVG('')}`],
    ['hoja XSLT', `<?xml-stylesheet type="text/xsl" href="https://ejemplo.com/a.xsl"?>${SVG('')}`],
    // XML mal formado, que cada lector puede entender de una forma
    ['barra antes del evento', '<svg xmlns="http://www.w3.org/2000/svg"/onload="alert(1)"/>'],
    ['evento pegado a la comilla', SVG('<rect x="1"onclick="alert(1)"/>')],
    ['atributo sin comillas', SVG('<image xlink:href=//ejemplo.com/rastreo.png />')],
    ['etiqueta dentro de un atributo', SVG('<image href="data:text/html,<script>alert(1)</script>"/>')],
    ['atributo repetido', SVG('<a href="#a" href="javascript:alert(1)"><text>x</text></a>')],
    ['comentario sin cerrar', SVG('<!-- <script>alert(1)</script>')],
    ['etiqueta sin cerrar', SVG('<g><script>alert(1)</script>')],
]

/**
 * Un ataque de ATTACKS por su nombre
 */
function attack(name: string): string {
    return ATTACKS.find(([other]) => other === name)![1]
}

describe("Uploads tests", () => {
    it("Turns a photo into a WebP without its metadata", async () => {
        let webp = await imageToWebp(await photoWithExif())
        let metadata = await sharp(webp!).metadata()
        expect(metadata.format).toBe('webp')
        expect(metadata.exif).toBeUndefined()
        expect(metadata.orientation).toBeUndefined()
    })

    it("Applies the orientation of the photo before removing it", async () => {
        let metadata = await sharp((await imageToWebp(await photoWithExif()))!).metadata()
        expect([metadata.width, metadata.height]).toEqual([20, 40])
    })

    it("Ignores what is not an image", async () => {
        expect(await imageToWebp(Buffer.from('notas de prueba\n'))).toBeNull()
    })

    it("Rejects a damaged image", async () => {
        let photo = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#000', noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).jpeg().toBuffer()
        await expectAsync(imageToWebp(photo.subarray(0, photo.length / 2))).toBeRejectedWithError(UploadError)
    })

    it("Saves an attached image as a WebP", async () => {
        let prepared = await prepareAttachment(await photoWithExif(), 'pieza.jpg')
        expect(prepared.name).toBe('pieza.webp')
        expect(prepared.type).toBe('image/webp')
    })

    it("Keeps the other allowed files as they are", async () => {
        let data = Buffer.from('%PDF-1.7\n')
        let prepared = await prepareAttachment(data, 'presupuesto.pdf')
        expect(prepared).toEqual({ data, name: 'presupuesto.pdf', type: 'application/octet-stream' })
    })

    it("Rejects the extensions that are not allowed", async () => {
        await expectAsync(prepareAttachment(Buffer.from('MZ'), 'programa.exe')).toBeRejectedWithError(UploadError)
        await expectAsync(prepareAttachment(Buffer.from('<svg/>'), 'logo.html')).toBeRejectedWithError(UploadError)
    })

    it("Keeps everything an SVG draws, pixel by pixel", async () => {
        let withHeader = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>\r\n<!-- Plano -->\r\n${SVG('<circle cx="20" cy="10" r="5" fill="#2f5d46"/>')}`
        let samples: [string, string][] = [['todas las piezas', DRAWING], ['Illustrator', ILLUSTRATOR], ['Inkscape', INKSCAPE], ['con cabecera', withHeader]]
        for (const [name, content] of samples) {
            let clean = await prepared(content)
            expect(clean).withContext(name).not.toBeNull()
            expect(await pixels(clean!)).withContext(name).toEqual(await pixels(content))
            expect(await prepared(clean!)).withContext(`${name}, limpio dos veces`).toBe(clean)
        }
        let attachment = await prepareAttachment(Buffer.from(DRAWING), 'PLANO.SVG')
        expect([attachment.name, attachment.type]).toEqual(['PLANO.SVG', 'image/svg+xml'])
    })

    it("Removes the comments, the metadata and the data of the editors", async () => {
        let clean = `${await prepared(ILLUSTRATOR)}${await prepared(INKSCAPE)}`
        expect(clean).not.toMatch(/<!|<\?|Generator|Inkscape|inkscape|sodipodi|metadata|rdf|Ana Pérez|creativecommons/)

        let handMade = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Hecho a mano -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="40" height="20" inkscape:version="1.3" data-autor="Ana"><metadata>Ana</metadata><a href="https://ejemplo.com"><text x="1" y="10" onclick="alert(1)">Hola &amp; adiós</text></a><use xlink:href="#t"/></svg>\n`
        expect(await prepared(handMade)).toBe('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="20"><text x="1" y="10">Hola &amp; adiós</text><use xlink:href="#t"/></svg>')
    })

    it("Cleans the real attacks: nothing dangerous comes out and the drawing stays", async () => {
        for (const [name, content] of ATTACKS) {
            let clean = await prepared(content)
            if (clean !== null) {
                expect(clean).withContext(name).not.toMatch(DANGER)
                expect(hasForbidden(clean)).withContext(name).toBeFalse()
                if (content.includes('<text>x</text>')) {
                    expect(clean).withContext(name).toContain('<text>x</text>')
                }
            }
        }
    })

    it("Rejects the SVG files that are not valid XML or abuse the entities", async () => {
        let deep = SVG(`${'<g>'.repeat(300)}${'</g>'.repeat(300)}`)
        let manyEntities = `<!DOCTYPE svg [<!ENTITY a "${'a'.repeat(1000)}">]>${SVG(`<text>${'&a;'.repeat(2000)}</text>`)}`
        let invalid: [string, string][] = [
            ['entidades que se multiplican', attack('entidades que se multiplican')],
            ['entidad externa', attack('entidad externa')],
            ['entidad de parámetro', attack('entidad de parámetro')],
            ['entidad con script', attack('entidad con script')],
            ['barra antes del evento', attack('barra antes del evento')],
            ['evento pegado a la comilla', attack('evento pegado a la comilla')],
            ['atributo sin comillas', attack('atributo sin comillas')],
            ['etiqueta dentro de un atributo', attack('etiqueta dentro de un atributo')],
            ['atributo repetido', attack('atributo repetido')],
            ['& suelto', SVG('<text>Pieza & tornillo</text>')],
            ['entidad desconocida', SVG('<text>&nbsp;</text>')],
            ['entidad con el nombre de una propiedad de los objetos', SVG('<text>&constructor;&__proto__;&toString;</text>')],
            ['use en ciclo', SVG('<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g>')],
            ['carácter que no admite XML', SVG('<text>&#1;</text>')],
            ['etiquetas cruzadas', SVG('<g><text>x</g></text>')],
            ['dos raíces', `${SVG('')}${SVG('')}`],
            ['raíz que no es un svg', '<html xmlns="http://www.w3.org/2000/svg"><rect/></html>'],
            ['svg sin su espacio de nombres', '<svg width="40" height="20"><rect width="40" height="20"/></svg>'],
            ['demasiado anidado', deep],
            ['entidades que añaden demasiado', manyEntities],
        ]
        for (const [name, content] of invalid) {
            await expectAsync(prepareAttachment(Buffer.from(content), 'plano.svg')).withContext(name).toBeRejectedWithError(UploadError, /no es válido/)
        }
    })

    it("Checks again the clean SVG and rejects what is only dangerous once put together", async () => {
        let split = SVG('<text>java<script>x</script>script:alert(1)</text>')
        await expectAsync(prepareAttachment(Buffer.from(split), 'plano.svg')).toBeRejectedWithError(UploadError, /código o enlaces/)
    })

    it("Cleans or rejects each SVG of the attack files, keeping the drawing and drawing it quickly", async () => {
        let files = attackFiles()
        expect(files.length).toBeGreaterThan(30)
        for (const { technique, name, content } of files) {
            let context = `${technique}/${name}`
            let clean = await prepared(content)
            if (name.startsWith('rechazo-')) {
                expect(clean).withContext(context).toBeNull()
                continue
            }
            expect(clean).withContext(context).toContain('id="dibujo"')
            expect(clean).withContext(context).not.toMatch(FILE_DANGER)
            expect(hasForbidden(clean!)).withContext(context).toBeFalse()
            let start = Date.now()
            expect(await imagePreview(Buffer.from(clean!), 800)).withContext(context).not.toBeNull()
            expect(Date.now() - start).withContext(context).toBeLessThan(2000)
        }
    })

    it("Rejects the attack files with the second filter alone, except the ones that only cost to draw", async () => {
        for (const { technique, name, content } of attackFiles().filter(file => !COST_TECHNIQUES.includes(file.technique))) {
            await expectAsync(checkSvg(Buffer.from(content))).withContext(`${technique}/${name}`).toBeRejectedWithError(UploadError)
        }
    })

    it("Removes the values of the filters that cost too much to draw", async () => {
        let clean = await prepared(readFileSync(resolve(ATTACK_FILES, 'dos', 'filtros-gigantes.svg'), 'utf-8'))
        expect(clean).not.toMatch(/numOctaves|radius|order|filterRes/)
        expect(clean).toContain('<feTurbulence baseFrequency="0.9" seed="1"/>')
        expect(await prepared(SVG('<filter id="f"><feTurbulence numOctaves="4"/><feMorphology radius="2 3"/><feConvolveMatrix order="3"/></filter>'))).toContain('<feTurbulence numOctaves="4"/><feMorphology radius="2 3"/><feConvolveMatrix order="3"/>')
    })

    it("Never reads on the server an SVG that has not been cleaned", async () => {
        let svg = Buffer.from(SVG('<image href="file:///etc/passwd" width="40" height="20"/>'))
        expect(await imageToWebp(svg)).toBeNull()
        expect(await imageToWebp(gzipSync(svg))).toBeNull()
        await expectAsync(prepareAttachment(svg, 'plano.png')).toBeRejectedWithError(UploadError, /imagen no es válida/)
        await expectAsync(prepareAttachment(gzipSync(svg), 'plano.png')).toBeRejectedWithError(UploadError, /imagen no es válida/)
        await expectAsync(prepareAttachment(gzipSync(svg), 'plano.svg')).toBeRejectedWithError(UploadError, /texto válido/)
    })

    it("Rejects the real attacks with the second filter alone", async () => {
        for (const [name, content] of ATTACKS) {
            await expectAsync(checkSvg(Buffer.from(content))).withContext(name).toBeRejectedWithError(UploadError)
        }
    })

    it("Rejects the SVG files that hide their content in another encoding", async () => {
        let attack = SVG('<script>alert(1)</script>')
        let utf16 = Buffer.from(attack, 'utf16le')
        let utf16WithBom = Buffer.concat([Buffer.from([0xff, 0xfe]), utf16])
        let utf7 = `<?xml version="1.0" encoding="UTF-7"?>${SVG('+ADw-script+AD4-alert(1)+ADw-/script+AD4-')}`
        let latin1 = `<?xml version="1.0" encoding='ISO-8859-1'?>${SVG('<text>Ñ</text>')}`
        let nul = SVG('<scr\u0000ipt>alert(1)</scr\u0000ipt>')
        for (const [name, data] of [['UTF-16 sin BOM', utf16], ['UTF-16 con BOM', utf16WithBom], ['UTF-7', Buffer.from(utf7)], ['Latin-1', Buffer.from(latin1)], ['carácter nulo', Buffer.from(nul)]] as const) {
            await expectAsync(prepareAttachment(data, 'ataque.svg')).withContext(name).toBeRejectedWithError(UploadError)
        }
        let declared = `<?xml version="1.0" encoding="utf-8"?>${SVG('<text>Ñ</text>')}`
        expect((await prepareAttachment(Buffer.from(declared), 'plano.svg')).type).toBe('image/svg+xml')
    })

    it("Rejects an SVG that is not text or not an SVG", async () => {
        await expectAsync(prepareAttachment(await photoWithExif(), 'foto.svg')).toBeResolved()
        await expectAsync(prepareAttachment(Buffer.from([0x3c, 0x73, 0x76, 0x67, 0xff, 0xfe]), 'plano.svg')).toBeRejectedWithError(UploadError, /texto válido/)
        await expectAsync(prepareAttachment(Buffer.from('<html><body>Hola</body></html>'), 'plano.svg')).toBeRejectedWithError(UploadError, /no es válido/)
        await expectAsync(prepareAttachment(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect'), 'plano.svg')).toBeRejectedWithError(UploadError, /no es válido/)
        await expectAsync(prepareAttachment(Buffer.from(''), 'plano.svg')).toBeRejectedWithError(UploadError)
    })

    it("Makes a small preview of an SVG", async () => {
        let preview = await imagePreview(Buffer.from(SVG('<rect width="40" height="20" fill="#2f5d46"/>')), 10)
        let metadata = await sharp(preview!).metadata()
        expect([metadata.format, metadata.width, metadata.height]).toEqual(['webp', 10, 5])
    })

    it("Rejects a file whose content does not match its extension", async () => {
        await expectAsync(prepareAttachment(Buffer.from('<html>'), 'presupuesto.pdf')).toBeRejectedWithError(UploadError)
        await expectAsync(prepareAttachment(Buffer.from('<html>'), 'pieza.png')).toBeRejectedWithError(UploadError)
    })

    it("Changes or adds the extension of a name", () => {
        expect(withExtension('pieza.jpg', 'webp')).toBe('pieza.webp')
        expect(withExtension('pieza', 'webp')).toBe('pieza.webp')
    })
})
