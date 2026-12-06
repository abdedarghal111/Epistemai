/**
 * Controlador ACME: se asegura de que hay un certificado de Let's Encrypt para SERVER_HOSTNAME y su www en
 * local_data/https y, si no hay, no es de los dominios o le quedan menos de RENEW_BEFORE_MS, pide uno nuevo
 * (@see AcmeClient). Con el servidor encendido lo revisa un cron cada CHECK_INTERVAL_MS (@see CronController).
 *
 * Levanta su propio servidor en el puerto HTTP: responde el reto http-01 y redirige todo lo demás a HTTPS.
 */
import crypto from 'crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import http from 'http'
import { ACME_ACCOUNT_KEY_FILE_PATH, HTTPS_FOLDER_PATH, SERVER_CRT_FILE_PATH, SERVER_KEY_FILE_PATH } from '@server/core/paths.server.mjs'
import { Logger } from '@server/core/Logger.server.mjs'
import { CronController } from '@server/core/CronController.server.mjs'
import { getGlobalDotEnvInstance } from '@server/utils/DotEnvManager.server.mjs'
import { AcmeClient, type AcmeCertificate } from '@server/acme/AcmeClient.server.mjs'

/** La ruta del reto http-01. */
const CHALLENGE_PATH = '/.well-known/acme-challenge/'

export class AcmeController {
    /** Cuánto antes de caducar se renueva el certificado. */
    static readonly RENEW_BEFORE_MS = 30 * 24 * 60 * 60 * 1000
    /** Cada cuánto se revisa el certificado con el servidor encendido. */
    static readonly CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000

    /** Los retos en curso: token -> key authorization. */
    static readonly challenges = new Map<string, string>()
    /** El dominio de la web (www. + SERVER_HOSTNAME). */
    static domain = ''
    /** Los dominios del certificado. */
    static domains: string[] = []
    /** La url a la que se redirige el puerto HTTP, sin la ruta (ej: "https://www.example.com"). */
    static httpsOrigin = ''
    /** Lo máximo que tarda en llegar una petición al puerto HTTP, en milisegundos. */
    static readonly TIMEOUT_MS = 5 * 1000
    /** Las conexiones abiertas a la vez como máximo en el puerto HTTP. */
    static readonly MAX_CONNECTIONS = 2000
    /** El nombre del cron que revisa el certificado. */
    static readonly CRON_NAME = 'Renovación del certificado HTTPS'

    /** El servidor del puerto HTTP. */
    static server: http.Server | null = null

    /**
     * Levanta el servidor del puerto HTTP (HTTP_SERVER_HOST:HTTP_SERVER_PORT) y se asegura de que hay un certificado
     * válido (si no, lo pide)
     */
    static async init() {
        let dotenv = await getGlobalDotEnvInstance()
        let port = await dotenv.getInt('HTTP_SERVER_PORT')
        let host = await dotenv.getString('HTTP_SERVER_HOST')
        let httpsPort = await dotenv.getInt('HTTPS_SERVER_PORT')
        let hostname = (await dotenv.getString('SERVER_HOSTNAME')).toLowerCase()
        AcmeController.domain = `www.${hostname}`
        AcmeController.domains = [AcmeController.domain, hostname]
        AcmeController.httpsOrigin = `https://${AcmeController.domain}${httpsPort === 443 ? '' : `:${httpsPort}`}`

        // la carpeta del certificado, solo para el usuario del servidor
        mkdirSync(HTTPS_FOLDER_PATH, { recursive: true })
        chmodSync(HTTPS_FOLDER_PATH, 0o700)

        Logger.info('Iniciando ACME')
        let server = http.createServer({
            headersTimeout: AcmeController.TIMEOUT_MS,
            requestTimeout: AcmeController.TIMEOUT_MS,
            connectionsCheckingInterval: 500,
            keepAliveTimeout: 2000,
        }, AcmeController.handleHttp)
        server.maxConnections = AcmeController.MAX_CONNECTIONS
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject)
            server.listen(port, host, resolve)
        })
        AcmeController.server = server
        Logger.success(`Reto de Let's Encrypt y redirección a HTTPS en http://${host}:${port}`, 2)

        try {
            if (await AcmeController.renewIfNeeded()) {
                Logger.success('Certificado HTTPS obtenido', 2)
            } else {
                Logger.success(`Certificado HTTPS vigente hasta el ${AcmeController.expiresAt()?.toLocaleString('es-ES')}`, 2)
            }
        } catch (error) {
            // si falla la renovación, se sigue con el certificado guardado mientras esté vigente
            let expiresAt = AcmeController.expiresAt()
            if (expiresAt === null || expiresAt.getTime() <= Date.now()) {
                throw error
            }
            Logger.logError(error as Error, 'CERTIFICADO')
            Logger.warn(`Certificado HTTPS sin renovar, se usa el actual (vigente hasta el ${expiresAt.toLocaleString('es-ES')})`, 2)
        }
    }

    /**
     * El certificado y su clave, en PEM
     */
    static read(): AcmeCertificate {
        return { cert: readFileSync(SERVER_CRT_FILE_PATH, 'utf-8'), key: readFileSync(SERVER_KEY_FILE_PATH, 'utf-8') }
    }

    /**
     * Cuándo caduca el certificado guardado
     *
     * @returns La fecha, o null si no hay certificado, no se puede leer, no está vigente, no es de los dominios o no es
     * de su clave
     */
    static expiresAt(): Date | null {
        if (!existsSync(SERVER_CRT_FILE_PATH) || !existsSync(SERVER_KEY_FILE_PATH)) {
            return null
        }
        try {
            let { cert, key } = AcmeController.read()
            return AcmeController.isValid(cert, key) ? new Date(new crypto.X509Certificate(cert).validTo) : null
        } catch {
            return null
        }
    }

    /**
     * Si un certificado está vigente, es de todos los dominios y es de esa clave
     *
     * @param cert - El certificado, en PEM
     * @param key - La clave privada, en PEM
     * @throws Error si alguno no se puede leer
     */
    static isValid(cert: string, key: string): boolean {
        let x509 = new crypto.X509Certificate(cert)
        let now = Date.now()
        return new Date(x509.validFrom).getTime() <= now && now < new Date(x509.validTo).getTime()
            && AcmeController.domains.every((domain) => x509.checkHost(domain) !== undefined)
            && x509.checkPrivateKey(crypto.createPrivateKey(key))
    }

    /**
     * Escribe archivos con permisos 600: primero todos en temporales y después los renombra
     *
     * @param files - La ruta de cada archivo y su contenido
     */
    static writeSecrets(files: Record<string, string>) {
        for (let [path, content] of Object.entries(files)) {
            writeFileSync(`${path}.tmp`, content, { mode: 0o600 })
            chmodSync(`${path}.tmp`, 0o600)
        }
        for (let path of Object.keys(files)) {
            renameSync(`${path}.tmp`, path)
        }
    }

    /**
     * Pide un certificado nuevo si no hay, no es de los dominios o caduca en menos de RENEW_BEFORE_MS
     *
     * @returns Si se ha pedido uno nuevo
     */
    static async renewIfNeeded(): Promise<boolean> {
        let expiresAt = AcmeController.expiresAt()
        if (expiresAt !== null && expiresAt.getTime() - Date.now() > AcmeController.RENEW_BEFORE_MS) {
            return false
        }

        let dotenv = await getGlobalDotEnvInstance()
        let directoryUrl = await dotenv.getString('ACME_DIRECTORY_URL')
        let caFile = await dotenv.getString('ACME_CA_FILE_PATH', true)

        let domains = AcmeController.domains.join(', ')
        Logger.warn(`Pidiendo un certificado para ${domains} a ${directoryUrl}`, 2)
        let client = new AcmeClient(directoryUrl, AcmeController.accountKey(), caFile ? readFileSync(caFile, 'utf-8') : undefined)
        let { cert, key } = await client.obtainCertificate(AcmeController.domains, AcmeController.challenges)

        if (!AcmeController.isValid(cert, key)) {
            throw new Error('FATAL: Certificado ACME no válido', {
                cause: `El certificado recibido no es de ${domains} o no es de su clave`
            })
        }
        AcmeController.writeSecrets({ [SERVER_KEY_FILE_PATH]: key, [SERVER_CRT_FILE_PATH]: cert })
        return true
    }

    /**
     * La clave de la cuenta ACME: la guardada o, la primera vez, una nueva
     */
    static accountKey(): crypto.KeyObject {
        if (!existsSync(ACME_ACCOUNT_KEY_FILE_PATH)) {
            let { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
            AcmeController.writeSecrets({ [ACME_ACCOUNT_KEY_FILE_PATH]: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string })
        }
        return crypto.createPrivateKey(readFileSync(ACME_ACCOUNT_KEY_FILE_PATH))
    }

    /**
     * Añade el cron que revisa el certificado cada CHECK_INTERVAL_MS y, si lo renueva, se lo pasa a onRenew
     *
     * @param onRenew - Recibe el certificado nuevo
     */
    static startRenewal(onRenew: (certificate: AcmeCertificate) => void) {
        CronController.add(AcmeController.CRON_NAME, AcmeController.CHECK_INTERVAL_MS, async () => {
            if (await AcmeController.renewIfNeeded()) {
                onRenew(AcmeController.read())
                Logger.success(`Certificado HTTPS renovado, vigente hasta el ${AcmeController.expiresAt()?.toLocaleString('es-ES')}`)
            }
        })
    }

    /**
     * Atiende el puerto HTTP: responde el reto de Let's Encrypt y redirige lo demás (301) a la misma ruta por HTTPS
     *
     * @param req - La petición
     * @param res - La respuesta
     */
    static handleHttp(req: http.IncomingMessage, res: http.ServerResponse) {
        let url = req.url ?? '/'
        if (url.startsWith(CHALLENGE_PATH)) {
            let keyAuthorization = AcmeController.challenges.get(url.slice(CHALLENGE_PATH.length))
            res.writeHead(keyAuthorization ? 200 : 404, { 'Content-Type': 'text/plain' })
            res.end(keyAuthorization ?? '')
            return
        }
        // la ruta pedida, o / si no es una ruta
        let path = url.startsWith('/') && !url.startsWith('//') ? url : '/'
        res.writeHead(301, { 'Location': `${AcmeController.httpsOrigin}${path}` })
        res.end()
    }
}
