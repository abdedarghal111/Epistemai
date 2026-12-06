<!--
@component
El diálogo de la biblioteca de archivos: carga los archivos que puede ver el usuario, con un buscador, su miniatura (en
las imágenes), su tamaño y dónde se usan, y llama a onselect con el que se elige. Los de exclude se muestran sin poder
elegirlos. Habla con FILES_API_URL (@see /src/lib/api/FilesApi.mts).

Uso:  {#if open}<FileLibrary exclude={[3, 8]} onselect={file => link(file)} onclose={() => open = false} />{/if}
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { shortDate } from '@lib/Dates.mts'
    import Alert from '@components/Alert.svelte'
    import Dialog from '@components/Dialog.svelte'
    import Icon from '@components/Icon.svelte'
    import { FILE_DOWNLOAD_API_URL, FILES_API_URL, fileSize, INLINE_TYPES, type GETFilesType, type StoredFile } from '@lib/api/FilesApi.mts'

    interface Props {
        // los ids de los archivos que no se pueden elegir (p. ej. los que ya están en el documento)
        exclude?: number[]
        // lo que se hace al elegir un archivo
        onselect: (file: StoredFile) => void
        onclose: () => void
    }

    let { exclude = [], onselect, onclose }: Props = $props()

    let files = $state<StoredFile[]>([])
    let loading = $state(true)
    let error = $state('')
    let search = $state('')

    /** Los archivos que tienen el texto buscado en su nombre o en dónde se usan. */
    const shown = $derived.by(() => {
        let words = normalize(search).split(' ').filter(Boolean)
        return files.filter(file => {
            let haystack = normalize([file.name, ...file.usedIn].join(' '))
            return words.every(word => haystack.includes(word))
        })
    })

    onMount(async () => {
        try {
            files = (await callApi<GETFilesType.server>(FILES_API_URL)).files
        } catch (e) {
            error = (e as Error).message
        }
        loading = false
    })

    /**
     * Un texto en minúsculas, sin tildes y con un espacio entre palabras, para buscar
     */
    function normalize(text: string): string {
        return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
    }
</script>

<Dialog title="Biblioteca" {onclose}>
    <Alert message={error} />

    <label class="flex min-w-0 items-center gap-2 rounded-md border border-borde-fuerte bg-hoja px-3 focus-within:border-acento focus-within:ring-3 focus-within:ring-foco">
        <span class="text-apagado"><Icon name="search" size={18} /></span>
        <span class="sr-only">Buscar</span>
        <input class="min-h-11 min-w-0 grow bg-transparent text-[15px] outline-none placeholder:text-apagado md:min-h-10" type="search" enterkeyhint="search"
            placeholder="Buscar por nombre o dónde se usa…" bind:value={search}>
    </label>

    {#if loading}
        <p class="py-6 text-center text-sm text-apagado">Cargando la biblioteca…</p>
    {:else if files.length === 0}
        <p class="py-6 text-center text-sm text-apagado">La biblioteca está vacía. Sube un archivo y aparecerá aquí.</p>
    {:else}
        <ul class="flex flex-col rounded-sm border border-borde">
            {#each shown as file (file.id)}
                {@const added = exclude.includes(file.id)}
                <li class="border-b border-borde last:border-b-0">
                    <button type="button" class="flex w-full items-center gap-3 p-2.5 text-left enabled:hover:bg-papel disabled:opacity-60" disabled={added} onclick={() => onselect(file)}>
                        {#if (INLINE_TYPES as readonly string[]).includes(file.type)}
                            <img class="size-12 shrink-0 rounded-sm border border-borde bg-hueco object-cover" src="{FILE_DOWNLOAD_API_URL}?id={file.id}" alt="" loading="lazy">
                        {:else}
                            <span class="flex size-12 shrink-0 items-center justify-center rounded-sm bg-acento-suave text-acento" aria-hidden="true">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/></svg>
                            </span>
                        {/if}
                        <span class="flex min-w-0 grow flex-col gap-0.5">
                            <span class="text-sm font-semibold break-all">{file.name}</span>
                            <span class="cifra text-[13px] text-apagado">{fileSize(file.bytes)} · {shortDate(file.uploadedAt, true)}</span>
                            <span class="text-[13px] text-apagado">{file.usedIn.length > 0 ? file.usedIn.join(' · ') : 'Sin usar'}</span>
                        </span>
                        {#if added}
                            <span class="pastilla bg-hueco text-apagado">Ya está</span>
                        {/if}
                    </button>
                </li>
            {:else}
                <li class="px-2.5 py-6 text-center text-sm text-apagado">Nada coincide con «{search}».</li>
            {/each}
        </ul>
    {/if}
</Dialog>
