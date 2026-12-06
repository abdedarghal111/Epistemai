/**
 * Tests de la preparación de los archivos subidos: las imágenes se rehacen en WebP orientadas y sin metadatos, y el
 * resto se acepta solo con una extensión permitida y un contenido que cuadra con ella.
 */
import sharp from 'sharp'
import { imageToWebp, prepareAttachment, UploadError, withExtension } from '@server/files/Uploads.server.mjs'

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
        await expectAsync(prepareAttachment(Buffer.from('<svg/>'), 'logo.svg')).toBeRejectedWithError(UploadError)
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
