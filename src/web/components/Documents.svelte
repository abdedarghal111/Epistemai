<!--
@component
La lista de los documentos: el buscador (en títulos, resúmenes, etiquetas, tipos y texto), el filtro por estado y una
fila por documento con su título, su resumen, su tipo, su estado, sus etiquetas y cuándo se cambió, que lleva a
DOCUMENT_URL. Con un rol que puede cambiar, el hueco para crear uno. Habla con DOCUMENTS_API_URL (@see
/src/lib/api/DocumentsApi.mts).

Uso:  <Documents client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { shortDate } from '@lib/Dates.mts'
    import Alert from '@components/Alert.svelte'
    import Icon from '@components/Icon.svelte'
    import PageHeader from '@components/PageHeader.svelte'
    import Segmented from '@components/Segmented.svelte'
    import StateBadge from '@components/StateBadge.svelte'
    import { DOCUMENT_EDIT_URL, DOCUMENT_URL, DOCUMENTS_API_URL, type DocumentItem, type DocumentState, type GETDocumentsType } from '@lib/api/DocumentsApi.mts'
    import { canEdit, type Role } from '@lib/api/AccountApi.mts'

    /** Los filtros por estado. */
    const FILTERS: { id: 'all' | DocumentState, name: string }[] = [
        { id: 'all', name: 'Todos' },
        { id: 'verified', name: 'Verificados' },
        { id: 'testing', name: 'En pruebas' },
    ]

    let documents = $state<DocumentItem[]>([])
    let role = $state<Role>('visitor')
    let loading = $state(true)
    let error = $state('')
    let search = $state('')
    let filter = $state<'all' | DocumentState>('all')
    // la última búsqueda enviada, para quedarse solo con su respuesta
    let lastSearch = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const shown = $derived(filter === 'all' ? documents : documents.filter(document => document.state === filter))
    const counts = $derived({
        all: documents.length,
        verified: documents.filter(document => document.state === 'verified').length,
        testing: documents.filter(document => document.state === 'testing').length,
    })

    onMount(() => {
        search = new URLSearchParams(location.search).get('q') ?? ''
        load()
    })

    /**
     * Carga los documentos que llevan lo buscado
     */
    async function load() {
        let number = ++lastSearch
        error = ''
        try {
            let query = search.trim() === '' ? '' : `?q=${encodeURIComponent(search.trim())}`
            let data = await callApi<GETDocumentsType.server>(`${DOCUMENTS_API_URL}${query}`)
            if (number === lastSearch) {
                documents = data.documents
                role = data.role
            }
        } catch (e) {
            error = (e as Error).message
        } finally {
            loading = false
        }
    }

    /**
     * Busca al dejar de escribir y guarda la búsqueda en la url
     */
    function searchChanged() {
        clearTimeout(timer)
        timer = setTimeout(() => {
            let url = new URL(location.href)
            if (search.trim() === '') {
                url.searchParams.delete('q')
            } else {
                url.searchParams.set('q', search.trim())
            }
            history.replaceState(null, '', url)
            load()
        }, 250)
    }
</script>

<PageHeader title="Documentos" subtitle="Lo que sabemos, comprobado y en un solo sitio.">
    {#if canEdit(role)}
        <a class="boton inline-flex items-center" href={DOCUMENT_EDIT_URL}>Nuevo documento</a>
    {/if}
</PageHeader>

<div class="mt-5 flex flex-col gap-3 md:flex-row md:items-center">
    <label class="campo flex grow items-center gap-2 py-0 focus-within:border-acento focus-within:ring-3 focus-within:ring-foco">
        <span class="text-apagado"><Icon name="search" size={18} /></span>
        <span class="sr-only">Buscar documentos</span>
        <input type="search" enterkeyhint="search" class="min-w-0 grow bg-transparent py-2.5 outline-none" placeholder="Buscar en títulos, etiquetas y texto"
            bind:value={search} oninput={searchChanged}>
    </label>
    <Segmented label="Filtrar por estado" options={FILTERS} {counts} bind:value={filter} class="overflow-x-auto" />
</div>

<div class="mt-4">
    <Alert message={error} />
</div>

{#if loading}
    <p class="py-8 text-center text-apagado">Cargando los documentos…</p>
{:else if shown.length === 0}
    <p class="tarjeta px-4 py-8 text-center text-apagado">
        {search.trim() !== '' ? 'Ningún documento lleva lo que buscas.' : documents.length === 0 ? 'Todavía no hay documentos.' : 'No hay documentos con este estado.'}
    </p>
{:else}
    <ul class="flex flex-col gap-2">
        {#each shown as document (document.id)}
            <li>
                <a class="tarjeta flex flex-col gap-1.5 px-4 py-3 hover:border-acento" href="{DOCUMENT_URL}?id={document.id}">
                    <span class="etiqueta break-words">{document.type || 'Sin tipo'} · {shortDate(document.updatedAt, true)}</span>
                    <span class="text-[15px] font-semibold break-words">{document.title}</span>
                    {#if document.summary}
                        <span class="line-clamp-2 text-sm break-words text-apagado">{document.summary}</span>
                    {/if}
                    <span class="flex flex-wrap items-center gap-1.5">
                        <StateBadge state={document.state} hidden={document.hidden} />
                        {#each document.tags as tag (tag)}
                            <span class="pastilla bg-acento-suave font-normal text-acento lowercase">{tag}</span>
                        {/each}
                    </span>
                </a>
            </li>
        {/each}
    </ul>
{/if}
