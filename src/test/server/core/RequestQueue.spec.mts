/**
 * Tests de RequestQueue (la cola que procesa las peticiones de una en una), con un servidor express de prueba.
 */
import express, { type Request, type Response } from 'express'
import { EventEmitter } from 'events'
import { connect, type AddressInfo, type Socket } from 'net'
import { Logger } from '@server/core/Logger.server.mjs'
import type { Server } from 'http'
import { RequestQueue } from '@server/core/RequestQueue.server.mjs'

/** Lo que tarda en procesarse la ruta /espera. */
const ESPERA_MS = 500

describe('RequestQueue tests', () => {
    let server: Server
    let url: string
    // el tiempo de procesado de cada petición respondida, por su url
    let procesado: Map<string, number>

    beforeAll(async () => {
        let app = express()
        app.use(RequestQueue.middleware)
        // desde que la petición sale de la cola hasta que termina su respuesta
        app.use((req, res, next) => {
            let inicio = Date.now()
            res.once('finish', () => procesado.set(req.originalUrl, Date.now() - inicio))
            next()
        })
        app.get('/espera', (req, res) => {
            setTimeout(() => res.send('ok'), ESPERA_MS)
        })
        app.get('/rapida', (req, res) => {
            res.send('ok')
        })
        // 5 MB, para un cliente que no los lee
        app.get('/grande', (req, res) => {
            res.send(Buffer.alloc(5 * 1024 * 1024))
        })
        await new Promise<void>((resolve) => {
            server = app.listen(0, '127.0.0.1', () => resolve())
        })
        url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })

    beforeEach(() => {
        procesado = new Map()
    })

    afterAll(async () => {
        server.closeAllConnections()
        await new Promise((resolve) => server.close(resolve))
    })

    /**
     * Pide una ruta y devuelve en cuántos milisegundos terminó, desde un momento dado
     */
    const pedir = async (ruta: string, desde: number) => {
        let respuesta = await fetch(url + ruta)
        await respuesta.text()
        return Date.now() - desde
    }

    it('Processes the requests one at a time', async () => {
        let inicio = Date.now()
        let tiempos = await Promise.all([1, 2, 3, 4].map((i) => pedir(`/espera?n=${i}`, inicio)))

        // terminan escalonadas, una cada ESPERA_MS
        tiempos.sort((a, b) => a - b)
        tiempos.forEach((tiempo, i) => {
            expect(tiempo).toBeGreaterThanOrEqual((i + 1) * ESPERA_MS - 10)
            expect(tiempo).toBeLessThan((i + 1) * ESPERA_MS + 150)
        })
        // y cada una guarda solo su procesado, sin la espera en la cola
        for (let i = 1; i <= 4; i++) {
            expect(procesado.get(`/espera?n=${i}`)).toBeGreaterThanOrEqual(ESPERA_MS - 10)
            expect(procesado.get(`/espera?n=${i}`)).toBeLessThan(ESPERA_MS + 100)
        }
    }, 10000)

    /**
     * Espera a que una petición recién enviada llegue al servidor
     */
    const llegar = () => new Promise((resolve) => setTimeout(resolve, 50))

    it('Lets the next request in when the current one is processed', async () => {
        let inicio = Date.now()
        let peticionEspera = pedir('/espera', inicio)
        await llegar()
        let [espera, rapida] = await Promise.all([peticionEspera, pedir('/rapida', inicio)])

        // la rápida espera a que se procese la de delante, y nada más
        expect(espera).toBeLessThan(ESPERA_MS + 150)
        expect(rapida).toBeGreaterThanOrEqual(ESPERA_MS - 10)
        expect(rapida).toBeLessThan(ESPERA_MS + 150)
        expect(procesado.get('/rapida')).toBeLessThan(50)
    }, 10000)

    it('Sends the responses outside the queue', async () => {
        // un cliente que pide 5 MB y no los lee: su respuesta se queda enviándose
        let socket: Socket = connect((server.address() as AddressInfo).port, '127.0.0.1')
        socket.pause()
        socket.write('GET /grande HTTP/1.1\r\nHost: localhost\r\n\r\n')
        await new Promise((resolve) => setTimeout(resolve, 100))

        let inicio = Date.now()
        let rapida = await pedir('/rapida', inicio)
        socket.destroy()

        expect(rapida).toBeLessThan(100)
    }, 10000)

    it('Warns about slow requests without their query', () => {
        let warnings: string[] = []
        spyOn(Logger, 'warn').and.callFake((message: string) => {
            warnings.push(message)
        })
        let res = Object.assign(new EventEmitter(), { writableFinished: true, statusCode: 200 })
        let req = { method: 'GET', originalUrl: '/hash/oauth?code=secreto&state=x', ip: '1.2.3.4', get: () => undefined }
        RequestQueue.warnSlow(req as unknown as Request, res as unknown as Response, Date.now())
        res.emit('close')

        expect(warnings.length).toBe(2)
        for (const warning of warnings) {
            expect(warning).toContain('GET /hash/oauth')
            expect(warning).not.toContain('secreto')
            expect(warning).not.toContain('?')
        }
    })

    it('Skips the requests closed while waiting', async () => {
        let inicio = Date.now()
        let espera = pedir('/espera', inicio)
        await llegar()
        // se cierra mientras espera detrás de /espera
        let cancelada = fetch(`${url}/espera?cancelada`, { signal: AbortSignal.timeout(100) }).catch(() => null)
        await llegar()
        let rapida = pedir('/rapida', inicio)

        expect(await cancelada).toBeNull()
        await espera
        // la rápida solo espera a la primera: la cancelada no se procesa
        expect(await rapida).toBeLessThan(ESPERA_MS + 150)
        expect(procesado.has('/espera?cancelada')).toBeFalse()
    }, 10000)
})
