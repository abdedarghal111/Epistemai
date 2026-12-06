/**
 * La confirmación de las acciones que no se deshacen, con el diálogo del portal (@see
 * /src/web/components/ConfirmDialog.svelte).
 */
import { mount, unmount } from 'svelte'
import ConfirmDialog from '@components/ConfirmDialog.svelte'

/**
 * Abre el diálogo de confirmación y espera la respuesta
 *
 * @param title - La pregunta
 * @param text - La frase de debajo ('' si no lleva)
 * @param action - El texto del botón de la acción
 * @returns true si se confirma, false si se cancela o se cierra
 */
export function confirmAction(title: string, text = '', action = 'Borrar'): Promise<boolean> {
    return new Promise(resolve => {
        let dialog = mount(ConfirmDialog, {
            target: document.body,
            props: {
                title,
                text,
                action,
                onanswer: (yes: boolean) => {
                    void unmount(dialog)
                    resolve(yes)
                },
            },
        })
    })
}
