/**
 * Tests de la herramienta de la IA de los enlaces (@see LinkTools), con una base de datos en memoria: la dirección de
 * cada documento y archivo, null en lo que no existe o el usuario no puede ver y el rechazo de los tipos y las listas
 * que no son válidos.
 */
import { randomBytes } from "crypto"
import type { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { callTool } from "@src/test/server/ai/callTool.server.mjs"
import { ai, setupAiTests, use } from "@src/test/server/ai/aiTests.server.mjs"

describe("AI link tools tests", () => {
    let ana: User
    let luis: User

    setupAiTests('links')

    beforeEach(() => {
        ({ ana, luis } = ai)
    })

    /**
     * Crea un archivo de la biblioteca
     *
     * @param user - Quien lo sube
     * @param visibility - Quién lo ve
     */
    function file(user: User, visibility: 'team' | 'restricted') {
        return StoredFile.create({ key: randomBytes(16).toString('hex'), folder: '2026-12', name: 'plano del soporte de la lámpara de pie para el salón grande.pdf', type: 'application/pdf', bytes: 10, sha256: randomBytes(32).toString('hex'), uploadedById: user.id, visibility })
    }

    it("Gives the page of each document and file the user can see", async () => {
        let document = await use<{ id: number }>('crear_documento', { titulo: 'Holguras del PLA para piezas que encajan a presión en soportes de lámparas' })
        let shared = await file(ana, 'team')
        let hidden = await file(luis, 'restricted')

        let links = await use<{ tipo: string, id: number, enlace: string | null }[]>('ver_enlaces', { elementos: [
            { tipo: 'documento', id: document.id },
            { tipo: 'archivo', id: shared.id },
            { tipo: 'archivo', id: hidden.id },
            { tipo: 'documento', id: 999 },
            { tipo: 'archivo', id: 999 },
        ] })
        let origin = 'https://www.epistemai.test'
        expect(links.map(link => link.enlace)).toEqual([
            `${origin}/document?id=${document.id}`,
            `${origin}/api/files/download?id=${shared.id}`,
            null,
            null,
            null,
        ])
        expect(links[0]).toEqual({ tipo: 'documento', id: document.id, enlace: `${origin}/document?id=${document.id}` })
    })

    it("Rejects unknown kinds and empty or too long lists", async () => {
        for (const elementos of [[], [{ tipo: 'usuario', id: 1 }], [{ tipo: 'documento', id: -1 }], [{ tipo: '__proto__', id: 1 }], Array(51).fill({ tipo: 'documento', id: 1 })]) {
            expect((await callTool(ana, 'ver_enlaces', { elementos })).isError).withContext(JSON.stringify(elementos).slice(0, 80)).toBeTrue()
        }
    })
})
