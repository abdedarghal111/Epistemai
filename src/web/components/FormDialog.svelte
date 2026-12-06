<!--
@component
Un diálogo con un formulario: el título (y un código encima, si lo lleva), una frase debajo, el aviso del error, los
campos y el pie con Borrar (si hay onremove), Cancelar y el botón de la acción.

Uso:  {#if draft}<FormDialog title="Nuevo documento" action="Crear documento" {saving} error={dialogError} onsubmit={save} onclose={close}>…</FormDialog>{/if}
-->
<script lang="ts">
    import type { Snippet } from 'svelte'
    import Alert from '@components/Alert.svelte'
    import Dialog from '@components/Dialog.svelte'
    import FormActions from '@components/FormActions.svelte'

    interface Props {
        title: string
        // el código que se muestra encima del título (p. ej. "DOC-0042")
        code?: string
        // la frase que va debajo del título
        subtitle?: string
        // el texto del botón que envía el formulario
        action: string
        // si se está guardando (los botones se desactivan)
        saving: boolean
        // si el botón de la acción está desactivado aunque no se esté guardando
        disabled?: boolean
        // el mensaje del último error ('' o null: ninguno)
        error?: string | null
        onsubmit: (event: SubmitEvent) => void
        onclose: () => void
        // lo que hace el botón Borrar (sin él, no se muestra) y su texto
        onremove?: () => void
        removeText?: string
        children: Snippet
    }

    let { title, code, subtitle, action, saving, disabled, error, onsubmit, onclose, onremove, removeText, children }: Props = $props()
</script>

<Dialog {title} {code} {onclose}>
    <form class="flex flex-col gap-4" {onsubmit}>
        {#if subtitle}
            <p class="-mt-2 text-sm text-apagado">{subtitle}</p>
        {/if}
        <Alert message={error} />

        {@render children()}

        <FormActions class="sticky bottom-0 -mx-4 -mb-4 border-t border-borde bg-hoja px-4 py-4 md:static md:mx-0 md:mb-0 md:px-0 md:pb-0" {action} {saving} {disabled} oncancel={onclose} {onremove} {removeText} />
    </form>
</Dialog>
