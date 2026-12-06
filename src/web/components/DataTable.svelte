<!--
@component
Una tabla de registros, la misma en todas las listas del portal. En el escritorio, columnas de ancho fijo y alineadas,
una línea por celda (el texto que no cabe acaba en «…») y cabeceras que ordenan al pulsarlas: de menor a mayor, de mayor
a menor y vuelta al orden de la lista. En el teléfono, cada fila es una tarjeta y se ordena con un desplegable. Cada fila
puede llevar a una página o abrir algo al pulsarla; lo que se pulsa dentro de una celda (botones y enlaces) lleva la
clase `relative`.

Uso:  <DataTable label="Usuarios" items={shown} key={user => user.id} {columns} onopen={user => edit(user)}
          name={user => user.username} empty="Nada coincide con la búsqueda." />
-->
<script lang="ts" module>
    import type { Snippet } from 'svelte'

    /** Una columna de la tabla. */
    export interface Column<T> {
        id: string
        // el título de su cabecera
        label: string
        // su ancho en la rejilla del escritorio (p. ej. «7rem» o «minmax(0,2fr)»)
        width: string
        // el contenido de su celda
        cell: Snippet<[T]>
        // el orden de las filas por esta columna, de menor a mayor (sin él, la columna no ordena)
        compare?: (a: T, b: T) => number
        // si va alineada a la derecha (importes y cantidades)
        end?: boolean
        // las clases de su celda en el teléfono, con max-lg: (sin ellas, ocupa toda la fila de la tarjeta); los textos que
        // pueden ser largos llevan max-lg:line-clamp-2
        mobile?: string
    }

    /**
     * Compara dos textos en español, sin distinguir mayúsculas ni tildes y con los números por su valor
     */
    export function compareText(a: string, b: string): number {
        return a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true })
    }
</script>

<script lang="ts" generics="T">
    import Icon from '@components/Icon.svelte'

    interface Props {
        // lo que lista, para los lectores de pantalla
        label: string
        // las filas, en el orden de la lista
        items: T[]
        // la clave de cada fila
        key: (item: T) => number | string
        columns: Column<T>[]
        // la página a la que lleva cada fila
        href?: (item: T) => string
        // lo que se hace al pulsar una fila que no lleva a una página
        onopen?: (item: T) => void
        // el nombre de cada fila en su enlace o su botón, para los lectores de pantalla
        name?: (item: T) => string
        // el texto cuando no hay filas
        empty: string
    }

    let { label, items, key, columns, href, onopen, name, empty }: Props = $props()

    // la columna por la que se ordena y en qué sentido (null: el orden de la lista)
    let sort = $state<{ id: string, desc: boolean } | null>(null)

    const sortable = $derived(columns.filter(column => column.compare))
    const tracks = $derived(columns.map(column => column.width).join(' '))

    /** Las filas en el orden elegido. */
    const rows = $derived.by(() => {
        let column = sort === null ? undefined : columns.find(other => other.id === sort!.id)
        if (!column?.compare) {
            return items
        }
        let sign = sort!.desc ? -1 : 1
        return [...items].sort((a, b) => sign * column.compare!(a, b))
    })

    /**
     * Ordena por una columna: de menor a mayor, de mayor a menor y vuelta al orden de la lista
     */
    function toggle(id: string) {
        if (sort?.id !== id) {
            sort = { id, desc: false }
        } else if (!sort.desc) {
            sort = { id, desc: true }
        } else {
            sort = null
        }
    }

    /**
     * Ordena por la columna elegida en el desplegable del teléfono, en el sentido que ya tenía
     */
    function choose(id: string) {
        sort = id === '' ? null : { id, desc: sort?.desc ?? false }
    }
</script>

<div class="flex flex-col" style="--columnas: {tracks}" role="table" aria-label={label}>
    {#if sortable.length > 0}
        <div class="flex items-center gap-2 border-b border-borde px-2.5 py-2 lg:hidden">
            <label class="flex min-w-0 grow items-center gap-2">
                <span class="etiqueta shrink-0">Ordenar</span>
                <select class="campo min-h-11 min-w-0 grow py-2" value={sort?.id ?? ''} onchange={event => choose(event.currentTarget.value)}>
                    <option value="">Orden de la lista</option>
                    {#each sortable as column (column.id)}
                        <option value={column.id}>{column.label}</option>
                    {/each}
                </select>
            </label>
            <button type="button" class="boton-secundario flex size-11 shrink-0 items-center justify-center p-0" disabled={sort === null}
                aria-label={sort?.desc ? 'De mayor a menor; pasar a de menor a mayor' : 'De menor a mayor; pasar a de mayor a menor'}
                onclick={() => sort = sort && { id: sort.id, desc: !sort.desc }}>
                <Icon name={sort?.desc ? 'down' : 'up'} size={18} />
            </button>
        </div>
    {/if}

    <div class="hidden grid-cols-(--columnas) items-center gap-x-4 border-b border-borde bg-papel px-2.5 py-2 lg:grid" role="row">
        {#each columns as column (column.id)}
            {@const active = sort?.id === column.id}
            <span class={['min-w-0', column.end && 'text-right']} role="columnheader" aria-sort={active ? (sort!.desc ? 'descending' : 'ascending') : undefined}>
                {#if column.compare}
                    <button type="button" class={['etiqueta inline-flex max-w-full items-center gap-1 hover:text-tinta', active && 'text-tinta', column.end && 'flex-row-reverse']}
                        onclick={() => toggle(column.id)}>
                        <span class="truncate">{column.label}</span>
                        <span class={['shrink-0', active ? 'text-acento' : 'text-borde-fuerte']}>
                            <Icon name={active ? (sort!.desc ? 'down' : 'up') : 'sort'} size={14} strokeWidth={2.4} />
                        </span>
                    </button>
                {:else}
                    <span class="etiqueta block truncate">{column.label}</span>
                {/if}
            </span>
        {/each}
    </div>

    <ul role="rowgroup">
        {#each rows as item (key(item))}
            <li class="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-borde p-2.5 last:border-b-0 hover:bg-papel lg:min-h-14 lg:grid-cols-(--columnas) lg:gap-x-4 lg:py-2"
                role="row">
                {#if href}
                    <a href={href(item)} class="absolute inset-0" aria-label={name?.(item)}></a>
                {:else if onopen}
                    <button type="button" class="absolute inset-0 cursor-pointer" aria-label={name?.(item)} onclick={() => onopen(item)}></button>
                {/if}
                {#each columns as column (column.id)}
                    <div class={['min-w-0 lg:truncate max-lg:wrap-anywhere', column.mobile ?? 'max-lg:col-span-2', column.end && 'lg:text-right']} role="cell">
                        {@render column.cell(item)}
                    </div>
                {/each}
            </li>
        {:else}
            <li class="px-2.5 py-8 text-center text-sm text-apagado">{empty}</li>
        {/each}
    </ul>
</div>
