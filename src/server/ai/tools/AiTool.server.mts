/**
 * Lo que comparten las herramientas del conector de la IA (@see /src/server/ai/AiTools.server.mts): el tipo de una
 * herramienta, sus errores previstos (@see ToolError), los esquemas de sus datos de entrada más comunes, la llamada a
 * los controladores de la API con el usuario que aprobó el acceso, las comprobaciones de los nombres que da la IA y
 * los cambios que se muestran en las propuestas.
 */
import * as z from 'zod'
import type { Controller } from '@server/http/Controller.server.mjs'
import { callController } from '@server/http/callController.server.mjs'
import type { User } from '@server/database/models/User.server.mjs'
import { Logger } from '@server/core/Logger.server.mjs'
import { ModelError } from '@server/database/ModelError.server.mjs'
import type { AiProposalChange, AiProposalFile, AiProposalItem, AiProposalItemStatus, AiProposalSummary } from '@lib/api/AiApi.mjs'

/** Cómo actúa una herramienta: solo lee, crea al momento o propone el cambio al usuario. */
export type AiToolKind = 'read' | 'write' | 'proposal'

/** Una herramienta del conector. */
export interface AiTool {
    name: string
    title: string
    description: string
    // los datos de entrada
    input: z.ZodObject
    kind: AiToolKind
    // lo que hace, con el usuario que aprobó el acceso; devuelve los datos de la respuesta
    run: (user: User, args: Record<string, unknown>) => Promise<unknown>
    // en las que proponen: lo que haría con los datos de ahora (lanza un ToolError si no se puede hacer)
    describe?: (user: User, args: Record<string, unknown>) => Promise<AiProposalSummary>
    // lo que se comprueba antes de hacer o proponer el cambio (lanza un ToolError si los datos no cuadran)
    check?: (user: User, args: Record<string, unknown>) => Promise<void>
    // si run devuelve el contenido MCP tal cual (p. ej. una imagen) en vez de datos que se envían en JSON
    content?: boolean
}

/** Un error previsto de una herramienta, cuyo mensaje se puede enseñar a la IA y al usuario. */
export class ToolError extends Error {}

/**
 * El mensaje de un error para la IA o el usuario: el suyo si es un ToolError o un ModelError; si no, uno genérico (y
 * el error va al log del servidor)
 *
 * @param error - El error
 */
export function errorMessage(error: unknown): string {
    if (error instanceof ToolError || error instanceof ModelError) {
        return error.message
    }
    Logger.logError(error as Error, 'IA')
    return 'Error interno del servidor'
}

/** Un id: un entero positivo. */
export const ID = z.number().int().positive()

/**
 * Un texto de una línea, sin espacios a los lados
 *
 * @param max - El largo máximo
 */
export const line = (max: number) => z.string().trim().max(max)

/**
 * Un texto de varias líneas
 *
 * @param max - El largo máximo
 */
export const multiline = (max: number) => z.string().max(max)

/**
 * El nombre de algo que da la IA junto a su id, para comprobar el id
 *
 * @param what - Qué es (p. ej. «del proyecto»)
 */
export const nameOf = (what: string) => z.string().trim().min(1).max(200).describe(`El nombre ${what}, tal como sale en el portal, para comprobar el id`)

/**
 * Llama a un controlador de la API con el usuario dado
 *
 * @param route - El controlador
 * @param user - El usuario
 * @param method - El método
 * @param request - La query y el cuerpo de la petición
 * @returns Los datos que responde
 * @throws ToolError con su mensaje si responde un error (los internos, con el genérico de la API)
 */
export async function call<T = unknown>(route: typeof Controller, user: User, method = 'GET', request: { query?: Record<string, string>, body?: unknown } = {}): Promise<T> {
    let response = await callController(route, { method, user, ...request })
    if (response.kind !== 'json') {
        throw new ToolError('No existe')
    }
    if (response.status >= 500) {
        throw new Error(`${route.name} ${method} ha respondido ${response.status}`)
    }
    if (response.status >= 400) {
        let message = (response.data as { message?: unknown } | null)?.message
        throw new ToolError(typeof message === 'string' ? message : 'No se ha podido hacer')
    }
    return response.data as T
}

/**
 * Los datos de entrada que lleva una herramienta, con el nombre de su campo en la API
 *
 * @param args - Los datos de entrada
 * @param names - El nombre en la API de cada dato
 * @returns El cuerpo para la API, solo con los datos que lleva
 */
export function body(args: Record<string, unknown>, names: Record<string, string>): Record<string, unknown> {
    let fields: Record<string, unknown> = {}
    for (const [name, field] of Object.entries(names)) {
        if (args[name] !== undefined) {
            fields[field] = args[name]
        }
    }
    return fields
}

/**
 * Los campos que cambian, con su valor de ahora y el nuevo como textos
 *
 * @param current - Los datos de ahora
 * @param fields - Los campos nuevos, ya validados
 * @param labels - El nombre de cada campo en la web
 * @param show - El texto de un valor
 * @throws ToolError si no cambia ninguno
 */
export function changes(current: Record<string, unknown>, fields: Record<string, unknown>, labels: Record<string, string>, show: (field: string, value: unknown) => string): AiProposalChange[] {
    let list = Object.entries(fields)
        .filter(([field, value]) => current[field] !== value)
        .map(([field, value]) => ({ field: labels[field] ?? field, before: show(field, current[field]), after: show(field, value) }))
    if (list.length === 0) {
        throw new ToolError('No cambia nada: los datos ya son esos')
    }
    return list
}

/** Un elemento de una lista, para compararla: lo que lo identifica, su texto y su archivo, si es uno. */
export interface ListEntry {
    key: string
    text: string
    file?: AiProposalFile
}

/**
 * Un campo que es una lista, con sus textos numerados y cada elemento: los nuevos en orden (añadidos, cambiados,
 * movidos o iguales) y después los que se quitan
 *
 * @param field - El nombre del campo en la web
 * @param before - Los elementos de ahora
 * @param after - Los elementos nuevos
 * @param empty - El texto de la lista vacía
 */
export function listChange(field: string, before: ListEntry[], after: ListEntry[], empty: string): AiProposalChange {
    let text = (list: ListEntry[]) => list.length === 0 ? empty : list.map((entry, index) => `${index + 1}. ${entry.text}`).join('\n')
    let items: AiProposalItem[] = after.map((entry, index) => {
        let position = before.findIndex(other => other.key === entry.key)
        let old = before[position]
        let status: AiProposalItemStatus = old === undefined ? 'added' : old.text !== entry.text ? 'changed' : position !== index ? 'moved' : 'same'
        return {
            status,
            before: old === undefined ? '' : `${position + 1}. ${old.text}`,
            after: `${index + 1}. ${entry.text}`,
            ...(entry.file === undefined ? {} : { file: entry.file }),
        }
    })
    for (const [position, old] of before.entries()) {
        if (!after.some(entry => entry.key === old.key)) {
            items.push({ status: 'removed', before: `${position + 1}. ${old.text}`, after: '', ...(old.file === undefined ? {} : { file: old.file }) })
        }
    }
    return { field, before: text(before), after: text(after), items }
}

/**
 * Los textos largos que el cambio acorta, como aviso para el usuario
 *
 * @param current - Los datos de ahora
 * @param fields - Los campos nuevos, ya validados
 * @param labels - El nombre de cada texto largo en la web
 * @returns El aviso, o un objeto vacío si no acorta ninguno
 */
export function lostText(current: Record<string, unknown>, fields: Record<string, unknown>, labels: Record<string, string>): { warning?: string } {
    let lost = Object.entries(labels)
        .filter(([field]) => typeof fields[field] === 'string' && typeof current[field] === 'string' && (fields[field] as string).length < (current[field] as string).length)
        .map(([field, label]) => `${label.toLowerCase()}: ${(current[field] as string).length - (fields[field] as string).length} caracteres menos`)
    return lost.length === 0 ? {} : { warning: `El texto nuevo es más corto que el de ahora (${lost.join('; ')}). Revisa que no se pierda nada.` }
}

/**
 * Un texto en minúsculas, sin tildes y con las formas equivalentes de cada letra unificadas (p. ej. «Ｌ» como «l»),
 * para buscar
 *
 * @param text - El texto
 */
export function plain(text: string): string {
    return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Comprueba que el nombre que da la IA es el de lo que señala su id: sin tildes ni mayúsculas, el nombre real lo
 * contiene
 *
 * @param what - Qué es, con su artículo (p. ej. «El proyecto»)
 * @param id - Su id
 * @param real - Su nombre real
 * @param given - El nombre que da la IA
 * @throws ToolError si falta o no es el suyo
 */
export function checkName(what: string, id: unknown, real: string, given: unknown) {
    if (typeof given !== 'string' || given.trim() === '') {
        throw new ToolError(`${what} ${String(id)}: falta su nombre, para comprobar el id`)
    }
    if (!plain(real).includes(plain(given.trim()))) {
        throw new ToolError(`${what} ${String(id)} se llama «${real}», no «${given}»: comprueba el id`)
    }
}

/**
 * Comprueba que lo que se crea no está ya: lanza un error con el id del que tiene el mismo nombre (sin tildes ni
 * mayúsculas)
 *
 * @param what - Qué es, con su artículo (p. ej. «el proyecto»)
 * @param name - El nombre de lo que se crea
 * @param existing - Los que ya hay, con su id y su nombre
 * @throws ToolError si ya hay uno con ese nombre
 */
export function checkNew(what: string, name: unknown, existing: { id: number, name: string }[]) {
    let same = existing.find(item => plain(item.name.trim()) === plain(String(name).trim()))
    if (same !== undefined) {
        throw new ToolError(`Ya existe ${what} «${same.name}» (id ${same.id}): usa ese en vez de crear otro`)
    }
}

/**
 * Un precio en euros pasado a céntimos
 *
 * @param euros - El precio en euros
 * @throws ToolError si tiene más de dos decimales
 */
export function toCents(euros: number): number {
    let cents = Math.round(euros * 100)
    if (Math.abs(euros * 100 - cents) > 1e-6) {
        throw new ToolError('El precio puede tener como mucho dos decimales')
    }
    return cents
}

/**
 * Un importe en céntimos de unos datos de entrada en euros, o un objeto vacío si no lo llevan
 *
 * @param args - Los datos de entrada
 * @param name - El dato en euros
 * @param field - Su campo en la API
 * @throws ToolError si tiene más de dos decimales
 */
export function centsField(args: Record<string, unknown>, name: string, field: string): Record<string, number> {
    return args[name] === undefined ? {} : { [field]: toCents(Number(args[name])) }
}
