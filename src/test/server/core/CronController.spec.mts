/**
 * Tests de CronController (el gestor de tareas periódicas).
 */
import { CronController } from '@server/core/CronController.server.mjs'

/** El intervalo de las tareas de prueba. */
const INTERVALO_MS = 100

/**
 * Espera unos milisegundos
 */
const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * El estado de una tarea por su nombre
 */
const estado = (nombre: string) => CronController.status().find((tarea) => tarea.name === nombre)

describe('CronController tests', () => {
    afterEach(() => {
        CronController.removeAll()
    })

    it('Runs a task every interval and keeps its status', async () => {
        let ejecuciones = 0
        CronController.add('cuenta', INTERVALO_MS, () => {
            ejecuciones++
        })

        let inicial = estado('cuenta')!
        expect(inicial.runs).toBe(0)
        expect(inicial.lastRunAt).toBeNull()
        expect(inicial.remainingMs).toBeGreaterThan(INTERVALO_MS - 20)
        expect(inicial.remainingMs).toBeLessThanOrEqual(INTERVALO_MS)

        await esperar(INTERVALO_MS * 3 + 50)
        expect(ejecuciones).toBe(3)
        let tras = estado('cuenta')!
        expect(tras.runs).toBe(3)
        expect(tras.lastRunAt).not.toBeNull()
        expect(tras.intervalMs).toBe(INTERVALO_MS)
    })

    it('Never runs a task twice at the same time', async () => {
        let enCurso = 0
        let maximo = 0
        CronController.add('lenta', INTERVALO_MS, async () => {
            enCurso++
            maximo = Math.max(maximo, enCurso)
            await esperar(INTERVALO_MS * 2)
            enCurso--
        })

        await esperar(INTERVALO_MS + 50)
        let ejecutando = estado('lenta')!
        expect(ejecutando.running).toBeTrue()
        expect(ejecutando.nextRunAt).toBeNull()
        expect(ejecutando.remainingMs).toBeNull()

        await esperar(INTERVALO_MS * 5)
        expect(maximo).toBe(1)
    })

    it('Keeps the error and goes on after a failure', async () => {
        let ejecuciones = 0
        CronController.add('falla', INTERVALO_MS, () => {
            ejecuciones++
            if (ejecuciones === 1) {
                throw new Error('fallo de prueba')
            }
        })

        await esperar(INTERVALO_MS + 50)
        expect(estado('falla')!.lastError).toContain('fallo de prueba')

        await esperar(INTERVALO_MS)
        expect(ejecuciones).toBe(2)
        expect(estado('falla')!.lastError).toBeNull()
    })

    it('Stops a removed task and replaces one with the same name', async () => {
        let primera = 0
        let segunda = 0
        CronController.add('tarea', INTERVALO_MS, () => {
            primera++
        })
        CronController.add('tarea', INTERVALO_MS, () => {
            segunda++
        })
        await esperar(INTERVALO_MS + 50)
        expect(primera).toBe(0)
        expect(segunda).toBe(1)

        CronController.remove('tarea')
        expect(estado('tarea')).toBeUndefined()
        await esperar(INTERVALO_MS * 2)
        expect(segunda).toBe(1)
    })
})
