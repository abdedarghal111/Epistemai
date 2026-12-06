<!--
@component
El pie de un formulario: Borrar a la izquierda (si hay onremove), y Cancelar y el botón que lo envía a la derecha.

Uso:  <FormActions action="Guardar" {saving} oncancel={close} onremove={remove} />
-->
<script lang="ts">
    import type { ClassValue } from 'svelte/elements'

    interface Props {
        // el texto del botón que envía el formulario
        action: string
        // si se está guardando (los botones se desactivan)
        saving: boolean
        // si el botón de la acción está desactivado aunque no se esté guardando
        disabled?: boolean
        oncancel: () => void
        // lo que hace el botón Borrar (sin él, no se muestra) y su texto
        onremove?: () => void
        removeText?: string
        // las clases que se añaden (p. ej. el borde de arriba)
        class?: ClassValue
    }

    let { action, saving, disabled = false, oncancel, onremove, removeText = 'Borrar', class: className }: Props = $props()
</script>

<div class={['flex flex-wrap justify-between gap-2.5', className]}>
    {#if onremove}
        <button type="button" class="min-h-11 rounded-md bg-alerta-suave px-4 py-2.5 text-sm font-semibold text-alerta disabled:opacity-60 md:min-h-0" disabled={saving} onclick={onremove}>{removeText}</button>
    {:else}
        <span></span>
    {/if}
    <div class="flex gap-2.5">
        <button type="button" class="boton-secundario" onclick={oncancel}>Cancelar</button>
        <button type="submit" class="boton" disabled={saving || disabled}>{action}</button>
    </div>
</div>
