<!--
@component
Un campo de formulario con su etiqueta encima (y su unidad a la derecha, si la lleva); el campo va dentro.

Uso:  <Field label="Usuario"><input class="campo" bind:value={username}></Field>
-->
<script lang="ts">
    import type { Snippet } from 'svelte'
    import type { ClassValue } from 'svelte/elements'

    interface Props {
        label: string
        // la unidad que se muestra a la derecha de la etiqueta (p. ej. "mm")
        unit?: string
        // las clases que se añaden (p. ej. "md:col-span-2")
        class?: ClassValue
        children: Snippet
    }

    let { label, unit, class: className, children }: Props = $props()
</script>

<label class={['flex flex-col gap-1.5', className]}>
    {#if unit}
        <span class="flex justify-between gap-2"><span class="etiqueta">{label}</span><span class="text-xs text-apagado">{unit}</span></span>
    {:else}
        <span class="etiqueta">{label}</span>
    {/if}
    {@render children()}
</label>
