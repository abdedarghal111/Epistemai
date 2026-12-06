/**
 * Cliente ACME (RFC 8555): pide a Let's Encrypt, o al servidor ACME del directorio que se le indique, un certificado
 * para unos dominios, validado con el reto http-01.
 *
 * Cada petición va firmada con la clave de la cuenta (JWS, RS256) y lleva el último nonce que ha dado el servidor.
 */
import axios, { type AxiosInstance, type AxiosResponse } from 'axios'
import crypto, { type KeyObject } from 'crypto'
import https from 'https'
import forge from 'node-forge'
import { promisify } from 'util'
import { Logger } from '@server/core/Logger.server.mjs'

/** Un certificado: la cadena y su clave privada, en PEM. */
export interface AcmeCertificate {
    cert: string
    key: string
}

/** Las url del servidor ACME que se usan, de su directorio. */
interface AcmeDirectory {
    newNonce: string
    newAccount: string
    newOrder: string
}

/** Un objeto del servidor ACME con estado (autorización, orden...). */
interface AcmeStatus {
    status: string
    [field: string]: unknown
}

export class AcmeClient {
    /** Cuántas veces se consulta el estado de una autorización o de una orden antes de darla por fallida. */
    static readonly MAX_POLLS = 30
    /** Los milisegundos entre consultas del estado. */
    static readonly POLL_INTERVAL_MS = 2000
    /** Cuántas veces se repite una petición que el servidor rechaza por el nonce (badNonce). */
    static readonly MAX_NONCE_RETRIES = 3
    /** El tamaño máximo de una respuesta del servidor ACME, en bytes. */
    static readonly MAX_RESPONSE_BYTES = 1024 * 1024
    /** Lo máximo que tarda en obtenerse un certificado, en milisegundos. */
    static readonly MAX_DURATION_MS = 2 * 60 * 1000

    /** El cliente HTTP, con la CA del servidor ACME si se le ha dado. */
    readonly http: AxiosInstance
    /** La url del directorio del servidor ACME. */
    readonly directoryUrl: string
    /** El origen del directorio (ej: "https://acme-v02.api.letsencrypt.org"), el único al que se hacen peticiones. */
    readonly origin: string
    /** La clave privada de la cuenta. */
    readonly accountKey: KeyObject
    /** Las url del directorio (las carga obtainCertificate). */
    directory: AcmeDirectory | null = null
    /** El último nonce que ha dado el servidor. */
    nonce = ''
    /** La url de la cuenta (kid), cuando ya está registrada. */
    accountUrl = ''

    /**
     * @param directoryUrl - La url del directorio del servidor ACME
     * @param accountKey - La clave privada RSA de la cuenta
     * @param caCert - La CA del servidor ACME en PEM (sin ella, las del sistema)
     * @throws Error si el directorio no es https
     */
    constructor(directoryUrl: string, accountKey: KeyObject, caCert?: string) {
        let directory = new URL(directoryUrl)
        if (directory.protocol !== 'https:') {
            throw new Error('FATAL: Directorio ACME sin https', {
                cause: `ACME_DIRECTORY_URL (${directoryUrl}) tiene que empezar por https://`
            })
        }
        this.directoryUrl = directoryUrl
        this.origin = directory.origin
        this.accountKey = accountKey
        this.http = axios.create({
            httpsAgent: caCert ? new https.Agent({ ca: caCert }) : undefined,
            timeout: 30 * 1000,
            maxRedirects: 0,
            maxContentLength: AcmeClient.MAX_RESPONSE_BYTES,
            maxBodyLength: AcmeClient.MAX_RESPONSE_BYTES,
        })
    }

    /**
     * Comprueba que una url del servidor ACME es del mismo origen que su directorio
     *
     * @param url - La url
     * @returns La url
     * @throws Error si es de otro origen
     */
    checkUrl(url: string): string {
        if (new URL(url).origin !== this.origin) {
            throw new Error('FATAL: Url ACME de otro origen', {
                cause: `El servidor ACME ha dado ${JSON.stringify(url)}, que no es de ${this.origin}`
            })
        }
        return url
    }

    /**
     * Pide un certificado para unos dominios: registra la cuenta, crea la orden, cumple los retos http-01 y descarga
     * el certificado
     *
     * @param domains - Los dominios del certificado
     * @param challenges - Donde se publica el reto (token -> key authorization) para que lo sirva el puerto HTTP
     * @returns El certificado y su clave
     */
    async obtainCertificate(domains: string[], challenges: Map<string, string>): Promise<AcmeCertificate> {
        // todas las peticiones se cancelan pasado MAX_DURATION_MS
        this.http.defaults.signal = AbortSignal.timeout(AcmeClient.MAX_DURATION_MS)
        let directory = (await this.http.get(this.directoryUrl)).data
        this.directory = { newNonce: directory.newNonce, newAccount: directory.newAccount, newOrder: directory.newOrder }
        await this.newNonce()

        Logger.log('Registrando la cuenta ACME', 2)
        let account = await this.post(this.directory.newAccount, { termsOfServiceAgreed: true }, true)
        this.accountUrl = String(account.headers['location'])

        Logger.log(`Creando la orden del certificado para ${domains.join(', ')}`, 2)
        let identifiers = domains.map((domain) => ({ type: 'dns', value: domain }))
        let order = await this.post(this.directory.newOrder, { identifiers })
        let orderUrl = String(order.headers['location'])
        let finalizeUrl = String(order.data.finalize)

        for (let authorizationUrl of (order.data.authorizations as unknown[]).map(String)) {
            let authorization = (await this.post(authorizationUrl, '')).data
            if (authorization.status === 'valid') {
                Logger.log(`Autorización de ${authorization.identifier?.value} aún vigente, sin reto`, 2)
            } else {
                await this.solveHttpChallenge(authorizationUrl, authorization, challenges)
            }
        }

        Logger.log('Enviando la solicitud del certificado (CSR)', 2)
        await this.poll(orderUrl, 'ready')
        let { csr, key } = await AcmeClient.createCsr(domains)
        await this.post(finalizeUrl, { csr })
        let finished = await this.poll(orderUrl, 'valid')

        Logger.log('Descargando el certificado', 2)
        let cert = await this.post(String(finished.certificate), '')
        return { cert: String(cert.data), key }
    }

    /**
     * Cumple el reto http-01 de una autorización: el servidor ACME pide
     * http://<dominio>/.well-known/acme-challenge/<token>
     *
     * @param authorizationUrl - La url de la autorización
     * @param authorization - La autorización
     * @param challenges - Donde se publica el reto (token -> key authorization)
     */
    async solveHttpChallenge(authorizationUrl: string, authorization: AcmeStatus, challenges: Map<string, string>) {
        let challenge = (authorization.challenges as { type: string, token: string, url: string }[])
            .find((challenge) => challenge.type === 'http-01')
        if (!challenge) {
            throw new Error('FATAL: ACME sin reto http-01', {
                cause: `La autorización ${JSON.stringify(authorizationUrl)} no ofrece el reto http-01`
            })
        }

        Logger.log('Cumpliendo el reto http-01', 2)
        challenges.set(challenge.token, AcmeClient.keyAuthorization(challenge.token, this.accountKey))
        try {
            await this.post(challenge.url, {})
            await this.poll(authorizationUrl, 'valid')
        } finally {
            challenges.delete(challenge.token)
        }
    }

    /**
     * Pide un nonce nuevo al servidor
     */
    async newNonce() {
        let response = await this.http.head(this.checkUrl(this.directory!.newNonce))
        this.nonce = String(response.headers['replay-nonce'])
    }

    /**
     * Consulta el estado de un objeto (autorización u orden) hasta que llega al esperado
     *
     * @param url - La url del objeto
     * @param expected - El estado que se espera
     * @returns El objeto con ese estado
     * @throws Error si pasa a "invalid" o no llega a tiempo
     */
    async poll(url: string, expected: string): Promise<AcmeStatus> {
        for (let i = 0; i < AcmeClient.MAX_POLLS; i++) {
            let object: AcmeStatus = (await this.post(url, '')).data
            if (object.status === expected) {
                return object
            }
            if (object.status === 'invalid') {
                throw new Error('FATAL: ACME inválido', {
                    cause: `${JSON.stringify(url)} ha pasado a "invalid": ${JSON.stringify(object)}`
                })
            }
            await new Promise((resolve) => setTimeout(resolve, AcmeClient.POLL_INTERVAL_MS))
        }
        throw new Error('FATAL: ACME sin respuesta', {
            cause: `${JSON.stringify(url)} no ha llegado a "${expected}" tras ${AcmeClient.MAX_POLLS} consultas`
        })
    }

    /**
     * Envía una petición firmada (POST, o POST-as-GET con el payload vacío) y guarda el nonce de la respuesta; si el
     * servidor rechaza el nonce, la repite con el nuevo
     *
     * @param url - La url
     * @param payload - El contenido ('' para POST-as-GET)
     * @param useJwk - Si se firma con la clave pública en vez de con la url de la cuenta (solo newAccount)
     * @returns La respuesta
     */
    async post(url: string, payload: object | '', useJwk = false): Promise<AxiosResponse> {
        this.checkUrl(url)
        for (let retry = 0; ; retry++) {
            try {
                let response = await this.http.post(url, this.sign(url, payload, useJwk), {
                    headers: { 'Content-Type': 'application/jose+json' },
                })
                this.nonce = String(response.headers['replay-nonce'])
                return response
            } catch (error) {
                if (axios.isCancel(error)) {
                    throw new Error('FATAL: ACME sin respuesta', {
                        cause: `El certificado no se ha obtenido en ${AcmeClient.MAX_DURATION_MS / 1000} s`
                    })
                }
                if (!axios.isAxiosError(error) || !error.response) {
                    throw error
                }
                let problem = error.response.data
                if (error.response.headers['replay-nonce']) {
                    this.nonce = String(error.response.headers['replay-nonce'])
                }
                if (problem?.type === 'urn:ietf:params:acme:error:badNonce' && retry < AcmeClient.MAX_NONCE_RETRIES) {
                    continue
                }
                throw new Error('FATAL: Petición ACME rechazada', {
                    cause: `${JSON.stringify(url)} respondió ${error.response.status}: ${JSON.stringify(problem)}`
                })
            }
        }
    }

    /**
     * Firma una petición como JWS (RS256) con el nonce actual
     *
     * @param url - La url de la petición
     * @param payload - El contenido ('' para POST-as-GET)
     * @param useJwk - Si se identifica con la clave pública (jwk) en vez de con la url de la cuenta (kid)
     * @returns El cuerpo de la petición
     */
    sign(url: string, payload: object | '', useJwk: boolean) {
        let header: Record<string, unknown> = { alg: 'RS256', nonce: this.nonce, url }
        if (useJwk) {
            header.jwk = crypto.createPublicKey(this.accountKey).export({ format: 'jwk' })
        } else {
            header.kid = this.accountUrl
        }

        let protectedHeader = Buffer.from(JSON.stringify(header)).toString('base64url')
        let encodedPayload = payload === '' ? '' : Buffer.from(JSON.stringify(payload)).toString('base64url')
        let signature = crypto.sign('sha256', Buffer.from(`${protectedHeader}.${encodedPayload}`), this.accountKey)

        return { protected: protectedHeader, payload: encodedPayload, signature: signature.toString('base64url') }
    }

    /**
     * La respuesta al reto: token + "." + la huella (RFC 7638) de la clave pública de la cuenta
     *
     * @param token - El token del reto
     * @param accountKey - La clave privada de la cuenta
     */
    static keyAuthorization(token: string, accountKey: KeyObject): string {
        let jwk = crypto.createPublicKey(accountKey).export({ format: 'jwk' })
        // los campos obligatorios de una clave RSA, en orden alfabético
        let thumbprint = crypto.createHash('sha256').update(JSON.stringify({ e: jwk.e, kty: jwk.kty, n: jwk.n })).digest('base64url')
        return `${token}.${thumbprint}`
    }

    /**
     * Crea la clave del certificado y su solicitud (CSR) para unos dominios
     *
     * @param domains - Los dominios
     * @returns El CSR en DER y base64url, y la clave privada en PEM
     */
    static async createCsr(domains: string[]): Promise<{ csr: string, key: string }> {
        // la clave la genera node (en otro hilo) y forge solo firma el CSR
        let { privateKey, publicKey } = await promisify(crypto.generateKeyPair)('rsa', {
            modulusLength: 2048,
            privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
            publicKeyEncoding: { type: 'spki', format: 'pem' },
        })
        let csr = forge.pki.createCertificationRequest()
        csr.publicKey = forge.pki.publicKeyFromPem(publicKey)
        csr.setSubject([{ name: 'commonName', value: domains[0] }])
        csr.setAttributes([{
            name: 'extensionRequest',
            extensions: [{ name: 'subjectAltName', altNames: domains.map((domain) => ({ type: 2, value: domain })) }],
        }])
        csr.sign(forge.pki.privateKeyFromPem(privateKey), forge.md.sha256.create())

        let der = forge.asn1.toDer(forge.pki.certificationRequestToAsn1(csr)).getBytes()
        return { csr: Buffer.from(der, 'binary').toString('base64url'), key: privateKey }
    }
}
