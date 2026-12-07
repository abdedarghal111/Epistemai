<!--
@component
La biblioteca de archivos: la lista de los que puede ver el usuario (una tabla que se ordena por cada columna, @see
DataTable.svelte), con la miniatura de las imágenes (que se abren en el visor), dónde se usa cada uno (o «Sin usar»),
su tamaño, cuándo se subió y quién lo ve, el botón para subir archivos y los diálogos para cambiar quién lo ve, crear o
anular sus enlaces (permanentes o temporales) y eliminarlo definitivamente. Habla con FILES_API_URL y FILE_LINKS_API_URL (@see /src/lib/api/FilesApi.mts).

Uso:  <Files client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { confirmAction } from '@src/web/confirm.client.mts'
    import { showError } from '@src/web/error.client.mts'
    import { shortDate } from '@lib/Dates.mts'
    import Alert from '@components/Alert.svelte'
    import DataTable, { compareText, type Column } from '@components/DataTable.svelte'
    import Dialog from '@components/Dialog.svelte'
    import FormDialog from '@components/FormDialog.svelte'
    import ImageViewer from '@components/ImageViewer.svelte'
    import PageHeader from '@components/PageHeader.svelte'
    import {
        FILE_DOWNLOAD_API_URL,
        FILE_LINKS_API_URL,
        FILES_API_URL,
        fileSize,
        INLINE_TYPES,
        LINK_MINUTES,
        LINK_MINUTES_NAMES,
        VISIBILITIES,
        VISIBILITY_NAMES,
        type DELETEFileLinksType,
        type DELETEFilesType,
        type FileLink,
        type GETFileLinksType,
        type GETFilesType,
        type PATCHFilesType,
        type POSTFileLinksType,
        type POSTFilesType,
        type StoredFile,
        type Visibility,
        ATTACHMENT_EXTENSIONS,
        MAX_ATTACHMENT_BYTES,
    } from '@lib/api/FilesApi.mts'
    import { canDelete, canEdit, type Role } from '@lib/api/AccountApi.mts'

    const VISIBILITY_DESCRIPTIONS: Record<Visibility, string> = {
        team: 'Lo ve cualquiera que entre en el portal.',
        restricted: 'Solo lo ven los admin, quien lo subió y los usuarios que elijas.',
    }

    let files = $state<StoredFile[]>([])
    let users = $state<GETFilesType.server['users']>([])
    // el rol del usuario de la sesión
    let role = $state<Role>('visitor')
    let loading = $state(true)
    let error = $state('')
    // cuántos archivos se están subiendo
    let uploading = $state(0)

    const images = $derived(files.filter(file => (INLINE_TYPES as readonly string[]).includes(file.type)))
    // la posición en images de la imagen que se está viendo en grande (null: ninguna)
    let viewing = $state<number | null>(null)

    /** Las columnas de la lista. */
    const COLUMNS: Column<StoredFile>[] = [
        { id: 'preview', label: 'Vista', width: '3.25rem', cell: preview, mobile: 'max-lg:order-1' },
        { id: 'name', label: 'Archivo', width: 'minmax(0,2fr)', cell: nameCell, compare: (a, b) => compareText(a.name, b.name), mobile: 'max-lg:order-3 max-lg:col-span-2 max-lg:line-clamp-2' },
        { id: 'usedIn', label: 'Dónde se usa', width: 'minmax(0,1.5fr)', cell: usedInCell, compare: (a, b) => compareText(usedIn(a), usedIn(b)), mobile: 'max-lg:order-5 max-lg:col-span-2 max-lg:line-clamp-2' },
        { id: 'size', label: 'Tamaño', width: '6rem', cell: sizeCell, compare: (a, b) => a.bytes - b.bytes, end: true, mobile: 'max-lg:order-4' },
        { id: 'uploaded', label: 'Subido', width: '10rem', cell: uploadedCell, compare: (a, b) => a.uploadedAt.localeCompare(b.uploadedAt), mobile: 'max-lg:order-4 max-lg:justify-self-end' },
        { id: 'visibility', label: 'Quién lo ve', width: '9rem', cell: visibilityCell, compare: (a, b) => VISIBILITIES.indexOf(a.visibility) - VISIBILITIES.indexOf(b.visibility), mobile: 'max-lg:order-2 max-lg:justify-self-end' },
        { id: 'actions', label: 'Acciones', width: '17.5rem', cell: actionsCell, mobile: 'max-lg:order-6 max-lg:col-span-2' },
    ]

    /**
     * Dónde se usa un archivo, en una línea
     */
    function usedIn(file: StoredFile): string {
        return file.usedIn.length > 0 ? file.usedIn.join(' · ') : 'Sin usar'
    }

    // el diálogo de quién lo ve
    let access = $state<{ file: StoredFile, visibility: Visibility, userIds: number[] } | null>(null)
    let dialogError = $state('')
    let saving = $state(false)

    // el diálogo de los enlaces, con la duración elegida y la url recién creada
    let linksOf = $state<{ file: StoredFile, links: FileLink[] | null } | null>(null)
    let minutes = $state<string>('permanent')
    let createdUrl = $state('')
    let copied = $state(false)

    onMount(async () => {
        try {
            let data = await callApi<GETFilesType.server>(FILES_API_URL)
            files = data.files
            users = data.users
            role = data.role
        } catch (e) {
            error = (e as Error).message
        } finally {
            loading = false
        }
    })

    /**
     * Sube a la biblioteca los archivos elegidos en el campo, de uno en uno
     */
    async function upload(event: Event) {
        let input = event.currentTarget as HTMLInputElement
        let chosen = [...input.files ?? []]
        input.value = ''
        for (let file of chosen) {
            if (file.size > MAX_ATTACHMENT_BYTES) {
                await showError(`No se ha podido subir «${file.name}»`, `Ocupa más de ${fileSize(MAX_ATTACHMENT_BYTES)}`)
                continue
            }
            uploading++
            try {
                let url = `${FILES_API_URL}?name=${encodeURIComponent(file.name)}`
                files = [await callApi<POSTFilesType.server>(url, 'POST', new Blob([file])), ...files]
            } catch (e) {
                await showError(`No se ha podido subir «${file.name}»`, (e as Error).message)
            }
            uploading--
        }
    }

    /**
     * Abre el diálogo de quién ve un archivo
     */
    function openAccess(file: StoredFile) {
        access = { file, visibility: file.visibility, userIds: [...file.userIds] }
        dialogError = ''
    }

    /**
     * Guarda quién ve el archivo del diálogo
     */
    async function saveAccess(event: SubmitEvent) {
        event.preventDefault()
        if (access === null) {
            return
        }
        saving = true
        dialogError = ''
        try {
            let payload: PATCHFilesType.client = { id: access.file.id, visibility: access.visibility, userIds: access.userIds }
            let changed = await callApi<PATCHFilesType.server>(FILES_API_URL, 'PATCH', payload)
            files = files.map(file => file.id === changed.id ? changed : file)
            access = null
        } catch (e) {
            dialogError = (e as Error).message
        } finally {
            saving = false
        }
    }

    /**
     * Abre el diálogo de los enlaces de un archivo y los carga
     */
    async function openLinks(file: StoredFile) {
        linksOf = { file, links: null }
        minutes = 'permanent'
        createdUrl = ''
        dialogError = ''
        try {
            let data = await callApi<GETFileLinksType.server>(`${FILE_LINKS_API_URL}?fileId=${file.id}`)
            if (linksOf?.file.id === file.id) {
                linksOf.links = data.links
            }
        } catch (e) {
            dialogError = (e as Error).message
        }
    }

    /**
     * Crea un enlace del archivo del diálogo con la duración elegida
     */
    async function createLink() {
        if (linksOf === null) {
            return
        }
        saving = true
        dialogError = ''
        try {
            let payload: POSTFileLinksType.client = {
                fileId: linksOf.file.id,
                minutes: minutes === 'permanent' ? null : Number(minutes) as typeof LINK_MINUTES[number],
            }
            let created = await callApi<POSTFileLinksType.server>(FILE_LINKS_API_URL, 'POST', payload)
            linksOf.links = [...(linksOf.links ?? []), created.link]
            createdUrl = `${location.origin}${created.url}`
            copied = false
        } catch (e) {
            dialogError = (e as Error).message
        } finally {
            saving = false
        }
    }

    /**
     * Anula un enlace, tras confirmarlo
     */
    async function revokeLink(link: FileLink) {
        if (linksOf === null || !await confirmAction('¿Anular este enlace?', 'Dejará de funcionar para quien lo tenga.', 'Anular')) {
            return
        }
        dialogError = ''
        try {
            let payload: DELETEFileLinksType.client = { id: link.id }
            await callApi<DELETEFileLinksType.server>(FILE_LINKS_API_URL, 'DELETE', payload)
            linksOf.links = (linksOf.links ?? []).filter(other => other.id !== link.id)
        } catch (e) {
            dialogError = (e as Error).message
        }
    }

    /**
     * Copia la url recién creada al portapapeles
     */
    async function copy() {
        try {
            await navigator.clipboard.writeText(createdUrl)
            copied = true
        } catch {
            copied = false
        }
    }

    /**
     * Borra un archivo definitivamente, tras confirmarlo
     */
    async function remove(file: StoredFile) {
        let count = file.usedIn.length
        let places = count === 0 ? 'No está adjunto a ningún documento.' : `Está adjunto a ${count === 1 ? 'un documento' : `${count} documentos`} y deja de estar en ${count === 1 ? 'él' : 'ellos'}: ${file.usedIn.join(', ')}. Para quitarlo solo de un documento, hazlo desde su editor.`
        if (!await confirmAction(`¿Eliminar «${file.name}» definitivamente?`, `${places} Se borra del servidor con sus enlaces y no se puede recuperar.`, 'Eliminar definitivamente')) {
            return
        }
        error = ''
        try {
            let payload: DELETEFilesType.client = { id: file.id }
            await callApi<DELETEFilesType.server>(FILES_API_URL, 'DELETE', payload)
            files = files.filter(other => other.id !== file.id)
        } catch (e) {
            error = (e as Error).message
        }
    }

    /**
     * Marca o desmarca un usuario en el diálogo de quién lo ve
     */
    function toggleUser(userId: number) {
        if (access === null) {
            return
        }
        access.userIds = access.userIds.includes(userId) ? access.userIds.filter(id => id !== userId) : [...access.userIds, userId]
    }
</script>

{#snippet preview(file: StoredFile)}
    {#if images.includes(file)}
        <button type="button" class="relative block size-12 shrink-0 cursor-zoom-in overflow-hidden rounded-sm border border-borde bg-hueco hover:border-acento lg:size-10" aria-label={`Ver ${file.name}`} onclick={() => viewing = images.indexOf(file)}>
            <img class="size-full object-cover" src="{FILE_DOWNLOAD_API_URL}?id={file.id}" alt="" loading="lazy">
        </button>
    {:else}
        <span class="flex size-12 shrink-0 items-center justify-center rounded-sm bg-acento-suave text-acento lg:size-10" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/></svg>
        </span>
    {/if}
{/snippet}

<PageHeader title="Biblioteca" subtitle="Todos los archivos, quién los ve y sus enlaces para compartirlos.">
    {#if canEdit(role)}
        <label class={['boton inline-flex cursor-pointer items-center gap-2', uploading > 0 && 'pointer-events-none opacity-60']}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>
            {uploading > 0 ? 'Subiendo…' : 'Subir archivos'}
            <input type="file" multiple accept={ATTACHMENT_EXTENSIONS.map(extension => `.${extension}`).join(',')} class="sr-only" onchange={upload}>
        </label>
    {/if}
</PageHeader>

<Alert message={error} />

{#if loading}
    <p class="py-8 text-center text-apagado">Cargando la biblioteca…</p>
{:else if files.length === 0}
    <p class="tarjeta px-2.5 py-8 text-center text-apagado">La biblioteca está vacía.{canEdit(role) ? ' Sube aquí tu primer archivo.' : ''}</p>
{:else}
    <section class="overflow-hidden tarjeta">
        <DataTable label="Archivos de la biblioteca" items={files} key={file => file.id} columns={COLUMNS} empty="La biblioteca está vacía." />
    </section>
{/if}

{#snippet nameCell(file: StoredFile)}
    <a class="toque relative font-semibold hover:text-acento hover:underline" href="{FILE_DOWNLOAD_API_URL}?id={file.id}" target="_blank" rel="noopener">{file.name}</a>
{/snippet}

{#snippet usedInCell(file: StoredFile)}
    <span class="text-[13px] text-apagado">{usedIn(file)}</span>
{/snippet}

{#snippet sizeCell(file: StoredFile)}
    <span class="cifra text-[13px] text-apagado">{fileSize(file.bytes)}</span>
{/snippet}

{#snippet uploadedCell(file: StoredFile)}
    <span class="cifra text-[13px] text-apagado">{shortDate(file.uploadedAt, true)}{file.uploadedBy ? ` · ${file.uploadedBy}` : ''}</span>
{/snippet}

{#snippet visibilityCell(file: StoredFile)}
    <span class={['pastilla', file.visibility === 'team' ? 'bg-hueco text-apagado' : 'bg-info-suave text-info']}>{VISIBILITY_NAMES[file.visibility]}</span>
{/snippet}

{#snippet actionsCell(file: StoredFile)}
    {#if file.canManage}
        <span class="relative flex gap-2">
            <button type="button" class="boton-secundario grow px-3 py-1.5 text-[13px] lg:grow-0" onclick={() => openAccess(file)}>Quién lo ve</button>
            <button type="button" class="boton-secundario grow px-3 py-1.5 text-[13px] lg:grow-0" onclick={() => openLinks(file)}>Enlaces</button>
            {#if canDelete(role)}
                <button type="button" class="min-h-11 grow rounded-md bg-alerta-suave px-3 py-1.5 text-[13px] font-semibold text-alerta lg:min-h-0 lg:grow-0" aria-label={`Eliminar ${file.name} definitivamente`} onclick={() => remove(file)}>Eliminar</button>
            {/if}
        </span>
    {/if}
{/snippet}

{#if viewing !== null}
    <ImageViewer images={images.map(image => ({ src: `${FILE_DOWNLOAD_API_URL}?id=${image.id}`, name: image.name }))} start={viewing} onclose={() => viewing = null} />
{/if}

{#if access}
    <FormDialog title="Quién lo ve" subtitle={access.file.name} action="Guardar" {saving} error={dialogError}
        onsubmit={saveAccess} onclose={() => access = null}>
        <fieldset class="flex flex-col gap-2">
            <legend class="etiqueta mb-2">Visibilidad</legend>
            {#each VISIBILITIES as visibility (visibility)}
                <label class={['flex items-start gap-3 rounded-sm border p-2.5', access.visibility === visibility ? 'border-acento bg-papel' : 'border-borde']}>
                    <input type="radio" name="visibility" value={visibility} class="mt-1 accent-acento" bind:group={access.visibility}>
                    <span class="flex flex-col">
                        <span class="text-sm font-semibold">{VISIBILITY_NAMES[visibility]}</span>
                        <span class="text-[13px] text-apagado">{VISIBILITY_DESCRIPTIONS[visibility]}</span>
                    </span>
                </label>
            {/each}
        </fieldset>

        {#if access.visibility === 'restricted'}
            <fieldset class="flex flex-col gap-1">
                <legend class="etiqueta mb-2">Usuarios que lo ven</legend>
                {#each users as user (user.id)}
                    <label class="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-papel">
                        <input type="checkbox" class="accent-acento" checked={access.userIds.includes(user.id)} onchange={() => toggleUser(user.id)}>
                        <span class="text-sm">{user.username}</span>
                    </label>
                {/each}
            </fieldset>
        {/if}
    </FormDialog>
{/if}

{#if linksOf}
    <Dialog title="Enlaces" onclose={() => linksOf = null}>
        <div class="flex flex-col gap-4">
            <p class="text-sm break-all text-apagado">
                Quien tenga un enlace abre <strong>{linksOf.file.name}</strong> sin entrar en el portal. Anúlalo cuando ya no haga falta.
            </p>

            <Alert message={dialogError} />

            {#if linksOf.links === null}
                <p class="text-sm text-apagado">Cargando enlaces…</p>
            {:else if linksOf.links.length === 0}
                <p class="text-sm text-apagado">Este archivo no tiene enlaces.</p>
            {:else}
                <ul class="flex flex-col rounded-sm border border-borde">
                    {#each linksOf.links as link (link.id)}
                        <li class="flex items-center gap-3 border-b border-borde px-4 py-2.5 last:border-b-0">
                            <span class="flex min-w-0 grow flex-col">
                                <span class="text-sm font-semibold">{link.permanent ? 'Permanente' : `Caduca el ${new Date(link.expiresAt!).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}`}</span>
                                <span class="text-[13px] text-apagado">Creado el {shortDate(link.createdAt, true)}{link.createdBy ? ` por ${link.createdBy}` : ''}</span>
                            </span>
                            <button type="button" class="toque text-[13px] font-semibold text-alerta hover:underline" onclick={() => revokeLink(link)}>Anular</button>
                        </li>
                    {/each}
                </ul>
            {/if}

            {#if createdUrl}
                <div class="flex flex-col gap-2">
                    <p class="text-[13px] text-apagado">Copia el enlace ahora: no se vuelve a enseñar.</p>
                    <div class="flex items-center justify-between gap-3 rounded-sm bg-tinta p-2.5 text-white">
                        <span class="cifra text-[13px] break-all select-all">{createdUrl}</span>
                        <button type="button" class="toque shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/20" onclick={copy}>{copied ? 'Copiado' : 'Copiar'}</button>
                    </div>
                </div>
            {/if}

            <div class="flex flex-wrap items-end justify-end gap-3 border-t border-borde pt-4">
                <label class="flex grow flex-col gap-1.5">
                    <span class="etiqueta">Duración</span>
                    <select class="campo" bind:value={minutes}>
                        <option value="permanent">Permanente</option>
                        {#each LINK_MINUTES as option (option)}
                            <option value={String(option)}>{LINK_MINUTES_NAMES[option]}</option>
                        {/each}
                    </select>
                </label>
                <button type="button" class="boton" disabled={saving} onclick={createLink}>Crear enlace</button>
            </div>
            {#if minutes !== 'permanent'}
                <p class="text-[13px] text-apagado">Los enlaces temporales también dejan de funcionar si se reinicia el servidor.</p>
            {/if}
        </div>
    </Dialog>
{/if}
