/**
 * Preparación de los archivos subidos antes de guardarlos: reconoce las imágenes por su contenido y las rehace en
 * WebP sin pérdida con sharp (orientadas y sin metadatos), y comprueba la extensión y el contenido del resto.
 */
import sharp from 'sharp'
import { ATTACHMENT_EXTENSIONS } from '@lib/api/FilesApi.mjs'

/** Los formatos de imagen, tal como los detecta sharp, que se rehacen en WebP. */
const IMAGE_FORMATS = ['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff']

/** Las extensiones de imagen: un archivo con ellas tiene que ser una imagen válida. */
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'tif', 'tiff']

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
 * Rehace una imagen en WebP sin pérdida: aplica su orientación, la pasa a sRGB y le quita todos los metadatos
 *
 * @param data - El contenido del archivo
 * @returns El WebP, o null si el contenido no es una imagen de IMAGE_FORMATS
 * @throws UploadError si es una imagen pero está dañada o es demasiado grande
 */
export async function imageToWebp(data: Buffer): Promise<Buffer | null> {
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
        if (format === undefined || !IMAGE_FORMATS.includes(format)) {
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
 * Prepara un archivo adjunto: las imágenes se rehacen en WebP, y el resto se guarda tal cual si su extensión está
 * permitida y su contenido empieza como el de esa extensión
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

    let signature = SIGNATURES[extension]
    if (signature && !signature.bytes.every((byte, index) => data[signature.offset + index] === byte)) {
        throw new UploadError(`El contenido no es el de un archivo .${extension}`)
    }
    return { data, name, type: 'application/octet-stream' }
}
