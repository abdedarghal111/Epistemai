/**
 * Preparación de los archivos subidos antes de guardarlos: reconoce las imágenes por su contenido y las rehace en
 * WebP sin pérdida con sharp (orientadas y sin metadatos), rehace los SVG con solo sus piezas de dibujo y comprueba
 * después que no llevan código ni enlaces a otros sitios, y comprueba la extensión y el contenido del resto.
 */
import sharp from 'sharp'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'
import { ATTACHMENT_EXTENSIONS } from '@lib/api/FilesApi.mjs'
import { cleanSvg, hasForbidden } from '@server/files/Svg.server.mjs'

/** La configuración de fontconfig con las fuentes de los textos de los SVG (la carpeta fonts). */
process.env.FONTCONFIG_FILE = resolve(dirname(fileURLToPath(import.meta.url)), 'fonts', 'fonts.conf')

/** Los formatos de imagen, tal como los detecta sharp, que se rehacen en WebP. */
const IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff']

/** Las extensiones de imagen: un archivo con ellas tiene que ser una imagen válida. */
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'tif', 'tiff']

/** Los formatos, tal como los detecta sharp, de los que se hace una copia reducida para verla. */
const PREVIEW_FORMATS = [...IMAGE_FORMATS, 'svg']

/** Los caracteres de control que no admite XML (todos menos el tabulador y los saltos de línea). */
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

/** La declaración de codificación de un XML que no es UTF-8. */
const OTHER_ENCODING = /<\?xml[^>]*encoding\s*=\s*["'](?!utf-8["'])/i

/** El número máximo de píxeles de una imagen (de todos sus fotogramas). */
const MAX_PIXELS = 100_000_000

/** Las firmas del principio del contenido de cada extensión que la tiene. */
const SIGNATURES: Record<string, { offset: number, bytes: number[] }> = {
    pdf: { offset: 0, bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
    zip: { offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04] },
    mp4: { offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
    mov: { offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
    webm: { offset: 0, bytes: [0x1a, 0x45, 0xdf, 0xa3] },
}

/** Las firmas del principio del contenido de los formatos de IMAGE_FORMATS (HEIF y AVIF, con la de mp4). */
const IMAGE_SIGNATURES: { offset: number, bytes: number[] }[] = [
    { offset: 0, bytes: [0xff, 0xd8, 0xff] },
    { offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
    { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] },
    { offset: 0, bytes: [0x47, 0x49, 0x46, 0x38] },
    { offset: 4, bytes: [0x66, 0x74, 0x79, 0x70] },
    { offset: 0, bytes: [0x49, 0x49, 0x2a, 0x00] },
    { offset: 0, bytes: [0x4d, 0x4d, 0x00, 0x2a] },
]

/** Un error de un archivo subido, con el mensaje para quien lo sube. */
export class UploadError extends Error {}

/** Un archivo listo para guardarlo. */
export interface PreparedUpload {
    data: Buffer
    name: string
    type: string
}

/**
 * La extensión de un nombre de archivo, en minúsculas
 *
 * @returns La extensión, o '' si no tiene
 */
export function extensionOf(name: string): string {
    let match = /\.([^.]+)$/.exec(name)
    return match ? match[1]!.toLowerCase() : ''
}

/**
 * Un nombre de archivo con su extensión cambiada (o añadida, si no tiene)
 */
export function withExtension(name: string, extension: string): string {
    return `${name.replace(/\.[^.]+$/, '')}.${extension}`
}

/**
 * Si un contenido empieza con una firma
 */
function hasSignature(data: Buffer, signature: { offset: number, bytes: number[] }): boolean {
    return signature.bytes.every((byte, index) => data[signature.offset + index] === byte)
}

/**
 * Rehace una imagen en WebP sin pérdida: aplica su orientación, la pasa a sRGB y le quita todos los metadatos. Solo
 * se lee con sharp el contenido que empieza con una firma de IMAGE_SIGNATURES
 *
 * @param data - El contenido del archivo
 * @returns El WebP, o null si el contenido no es una imagen de IMAGE_FORMATS
 * @throws UploadError si es una imagen pero está dañada o es demasiado grande
 */
export async function imageToWebp(data: Buffer): Promise<Buffer | null> {
    if (!IMAGE_SIGNATURES.some(signature => hasSignature(data, signature))) {
        return null
    }
    let format: string | undefined
    try {
        format = (await sharp(data).metadata()).format
    } catch {
        return null
    }
    if (format === undefined || !IMAGE_FORMATS.includes(format)) {
        return null
    }
    try {
        return await sharp(data, { animated: true, failOn: 'error', limitInputPixels: MAX_PIXELS })
            .autoOrient()
            .webp({ lossless: true })
            .toBuffer()
    } catch {
        throw new UploadError('La imagen está dañada o es demasiado grande')
    }
}

/**
 * Una copia reducida de una imagen para verla: en WebP, orientada y con el lado más largo de como mucho maxSide
 * píxeles (la primera imagen si es animada)
 *
 * @param data - El contenido del archivo
 * @param maxSide - El lado más largo
 * @returns El WebP, o null si el contenido no es una imagen de IMAGE_FORMATS o no se puede leer
 */
export async function imagePreview(data: Buffer, maxSide: number): Promise<Buffer | null> {
    try {
        let format = (await sharp(data).metadata()).format
        if (format === undefined || !PREVIEW_FORMATS.includes(format)) {
            return null
        }
        return await sharp(data, { failOn: 'error', limitInputPixels: MAX_PIXELS })
            .autoOrient()
            .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 80 })
            .toBuffer()
    } catch {
        return null
    }
}

/**
 * El texto de un SVG: UTF-8, sin caracteres de control ni otra codificación declarada
 *
 * @param data - El contenido del archivo
 * @throws UploadError si no es un texto así
 */
function svgText(data: Buffer): string {
    let text: string
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    } catch {
        throw new UploadError('El SVG no es un texto válido')
    }
    if (CONTROL_CHARACTERS.test(text) || OTHER_ENCODING.test(text)) {
        throw new UploadError('El SVG no es un texto válido')
    }
    return text
}

/**
 * Comprueba un SVG: un texto de svgText que no lleva nada de hasForbidden y que sharp reconoce como SVG
 *
 * @param data - El contenido del archivo
 * @throws UploadError si no es un SVG válido o lleva algo prohibido
 */
export async function checkSvg(data: Buffer): Promise<void> {
    if (hasForbidden(svgText(data))) {
        throw new UploadError('El SVG lleva código o enlaces a otros sitios, y no se puede subir')
    }
    let format: string | undefined
    try {
        format = (await sharp(data, { limitInputPixels: MAX_PIXELS }).metadata()).format
    } catch {
        format = undefined
    }
    if (format !== 'svg') {
        throw new UploadError('El SVG no es válido')
    }
}

/**
 * Prepara un SVG: lo rehace con cleanSvg y comprueba el resultado con checkSvg
 *
 * @param data - El contenido del archivo
 * @returns El SVG limpio
 * @throws UploadError si no es un SVG válido o el limpio no pasa checkSvg
 */
export async function prepareSvg(data: Buffer): Promise<Buffer> {
    let clean = cleanSvg(svgText(data))
    if (clean === null) {
        throw new UploadError('El SVG no es válido')
    }
    let cleanData = Buffer.from(clean)
    await checkSvg(cleanData)
    return cleanData
}

/**
 * Prepara un archivo adjunto: las imágenes se rehacen en WebP, los SVG se rehacen con prepareSvg, y el resto
 * se guarda tal cual si su extensión está permitida y su contenido empieza como el de esa extensión
 *
 * @param data - El contenido
 * @param name - El nombre con el que se subió (ya limpio)
 * @returns Lo que hay que guardar
 * @throws UploadError si no se puede guardar
 */
export async function prepareAttachment(data: Buffer, name: string): Promise<PreparedUpload> {
    let extension = extensionOf(name)
    if (!(ATTACHMENT_EXTENSIONS as readonly string[]).includes(extension)) {
        throw new UploadError(`No se pueden subir archivos .${extension || 'sin extensión'}`)
    }

    let webp = await imageToWebp(data)
    if (webp !== null) {
        return { data: webp, name: withExtension(name, 'webp'), type: 'image/webp' }
    }
    if (IMAGE_EXTENSIONS.includes(extension)) {
        throw new UploadError('La imagen no es válida')
    }
    if (extension === 'svg') {
        return { data: await prepareSvg(data), name, type: 'image/svg+xml' }
    }

    let signature = SIGNATURES[extension]
    if (signature && !hasSignature(data, signature)) {
        throw new UploadError(`El contenido no es el de un archivo .${extension}`)
    }
    return { data, name, type: 'application/octet-stream' }
}
