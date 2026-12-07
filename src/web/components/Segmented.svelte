<!--
@component
Un control segmentado: una pastilla por opción (con cuántos elementos tiene, si se dan los contadores) y la elegida
resaltada, y los contadores que no son 0 en rojo si se pide. Sirve para filtrar una lista, elegir un panel o elegir un
valor de un formulario.

Uso:  <Segmented label="Filtrar documentos" options={FILTERS} {counts} bind:value={filter} />
-->
<script lang="ts" generics="T extends string">
    import type { ClassValue } from 'svelte/elements'

    interface Props {
        // lo que se elige, para los lectores de pantalla
        label: string
        options: { id: T, name: string }[]
        // cuántos elementos tiene cada opción
        counts?: Record<T, number>
        // si los contadores que no son 0 van en rojo (p. ej. lo que queda sin ver)
        alertCounts?: boolean
        value: T
        // si las pastillas se reparten todo el ancho
        stretch?: boolean
        // las clases que se añaden (p. ej. "md:col-span-2")
        class?: ClassValue
        // lo que se hace al elegir una opción
        onchange?: (value: T) => void
    }

    let { label, options, counts, alertCounts = false, value = $bindable(), stretch = false, class: className, onchange }: Props = $props()
</script>

<div class={['flex gap-1 rounded-md bg-hueco p-1', className]} role="group" aria-label={label}>
    {#each options as option (option.id)}
        <button type="button" aria-pressed={value === option.id} onclick={() => { value = option.id; onchange?.(option.id) }}
            class={['toque rounded-xs px-3.5 py-2 text-sm font-semibold', stretch && 'grow', value === option.id ? 'bg-hoja text-tinta shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-apagado hover:text-tinta']}>
            {option.name}
            {#if counts}
                <span class={['cifra', alertCounts && counts[option.id] > 0 ? 'text-alerta' : 'text-apagado']}>· {counts[option.id]}</span>
            {/if}
        </button>
    {/each}
</div>
