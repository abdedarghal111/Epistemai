<!--
@component
La gestión de los usuarios (solo admin): la lista de quién entra en el portal con su rol y su alta (una tabla que se
ordena por cada columna, @see DataTable.svelte), y el diálogo para cambiar su nombre o su rol, darle una contraseña
nueva o borrarlo. Las contraseñas nuevas son aleatorias y se enseñan una sola vez. Los usuarios se crean desde la
terminal. Habla con USERS_API_URL y USER_PASSWORD_API_URL.

Uso:  <Users client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { shortDate } from '@lib/Dates.mts'
    import Alert from '@components/Alert.svelte'
    import DataTable, { compareText, type Column } from '@components/DataTable.svelte'
    import Dialog from '@components/Dialog.svelte'
    import Field from '@components/Field.svelte'
    import FormDialog from '@components/FormDialog.svelte'
    import PageHeader from '@components/PageHeader.svelte'
    import { initials, ROLE_DESCRIPTIONS, ROLE_NAMES, ROLES, type Role } from '@lib/api/AccountApi.mts'
    import {
        MAX_USERNAME,
        MIN_USERNAME,
        USER_PASSWORD_API_URL,
        USERS_API_URL,
        type DELETEUsersType,
        type GETUsersType,
        type PATCHUsersType,
        type POSTUserPasswordType,
        type User,
    } from '@lib/api/UsersApi.mts'

    /** Las columnas de la lista. */
    const COLUMNS: Column<User>[] = [
        { id: 'user', label: 'Usuario', width: 'minmax(0,1fr)', cell: userCell, compare: (a, b) => compareText(a.username, b.username), mobile: 'max-lg:order-1' },
        { id: 'role', label: 'Rol', width: '10rem', cell: roleCell, compare: (a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role), mobile: 'max-lg:order-2 max-lg:justify-self-end' },
        { id: 'created', label: 'Alta', width: '10rem', cell: createdCell, compare: (a, b) => a.createdAt.localeCompare(b.createdAt), mobile: 'max-lg:order-3 max-lg:col-span-2' },
    ]

    let users = $state<User[]>([])
    let me = $state<number | null>(null)
    let loading = $state(true)
    let error = $state('')

    // el diálogo de editar: el usuario que se edita y sus campos
    let editing = $state<{ user: User, username: string, role: Role } | null>(null)
    let dialogError = $state('')
    let saving = $state(false)
    let deleting = $state(false)

    // la contraseña recién creada, que se enseña una vez
    let shown = $state<{ username: string, password: string } | null>(null)
    let copied = $state(false)

    onMount(async () => {
        try {
            let data = await callApi<GETUsersType.server>(USERS_API_URL)
            users = data.users
            me = data.me
        } catch (e) {
            error = (e as Error).message
        } finally {
            loading = false
        }
    })

    /**
     * Abre el diálogo de un usuario
     */
    function open(user: User) {
        editing = { user, username: user.username, role: user.role }
        dialogError = ''
        deleting = false
    }

    /**
     * Ordena los usuarios por nombre
     */
    function sort() {
        users.sort((a, b) => a.username.localeCompare(b.username, 'es'))
    }

    /**
     * Guarda los cambios del usuario que se edita
     */
    async function save(event: SubmitEvent) {
        event.preventDefault()
        if (editing === null) {
            return
        }
        saving = true
        dialogError = ''
        try {
            let payload: PATCHUsersType.client = { id: editing.user.id, username: editing.username, role: editing.role }
            let changed = await callApi<PATCHUsersType.server>(USERS_API_URL, 'PATCH', payload)
            users = users.map(user => user.id === changed.id ? changed : user)
            sort()
            editing = null
        } catch (e) {
            dialogError = (e as Error).message
        } finally {
            saving = false
        }
    }

    /**
     * Da una contraseña nueva al usuario que se edita
     */
    async function newPassword() {
        let user = editing?.user
        if (!user) {
            return
        }
        saving = true
        dialogError = ''
        try {
            let payload: POSTUserPasswordType.client = { id: user.id }
            let response = await callApi<POSTUserPasswordType.server>(USER_PASSWORD_API_URL, 'POST', payload)
            editing = null
            shown = { username: user.username, password: response.password }
            copied = false
        } catch (e) {
            dialogError = (e as Error).message
        } finally {
            saving = false
        }
    }

    /**
     * Borra el usuario que se edita (la primera pulsación pide confirmarlo)
     */
    async function remove() {
        let user = editing?.user
        if (!user) {
            return
        }
        if (!deleting) {
            deleting = true
            return
        }
        saving = true
        dialogError = ''
        try {
            let payload: DELETEUsersType.client = { id: user.id }
            await callApi<DELETEUsersType.server>(USERS_API_URL, 'DELETE', payload)
            users = users.filter(other => other.id !== user.id)
            editing = null
        } catch (e) {
            dialogError = (e as Error).message
        } finally {
            saving = false
        }
    }

    /**
     * Copia la contraseña enseñada al portapapeles
     */
    async function copy() {
        if (shown === null) {
            return
        }
        try {
            await navigator.clipboard.writeText(shown.password)
            copied = true
        } catch {
            copied = false
        }
    }

</script>

<PageHeader title="Usuarios" subtitle="Quién entra en el portal y qué puede hacer." />

<Alert message={error} />

{#if loading}
    <p class="py-8 text-center text-apagado">Cargando usuarios…</p>
{:else}
    <section class="overflow-hidden tarjeta">
        <DataTable label="Usuarios" items={users} key={user => user.id} columns={COLUMNS} onopen={user => open(user)}
            name={user => `Editar a ${user.username}`} empty="Aún no hay usuarios." />
    </section>
{/if}

{#snippet userCell(user: User)}
    <span class="flex min-w-0 items-center gap-3">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-tinta text-sm font-bold text-white">{initials(user.username)}</span>
        <span class="truncate font-semibold">
            {user.username}
            {#if user.id === me}
                <span class="ml-1 text-[13px] font-normal text-apagado">(tú)</span>
            {/if}
        </span>
    </span>
{/snippet}

{#snippet roleCell(user: User)}
    <span class={['pastilla', user.role === 'admin' ? 'bg-tinta text-white' : user.role === 'editor' ? 'bg-acento-suave text-acento' : 'bg-hueco text-apagado']}>{ROLE_NAMES[user.role]}</span>
{/snippet}

{#snippet createdCell(user: User)}
    <span class="cifra text-[13px] text-apagado"><span class="lg:hidden">Desde el</span> {shortDate(user.createdAt, true)}</span>
{/snippet}

{#if editing}
    {@const own = editing.user.id === me}
    <FormDialog title="Editar usuario" action="Guardar" {saving} error={dialogError}
        onsubmit={save} onclose={() => editing = null} onremove={own ? undefined : remove} removeText={deleting ? 'Sí, borrarlo' : 'Borrar'}>
        <Field label="Nombre de usuario">
            <input class="campo" minlength={MIN_USERNAME} maxlength={MAX_USERNAME} autocomplete="off" autocapitalize="none" spellcheck="false" required bind:value={editing.username}>
            <span class="text-[13px] text-apagado">Letras sin tilde, números, puntos y guiones. Al entrar da igual si va en mayúsculas o minúsculas.</span>
        </Field>

        <fieldset class="flex flex-col gap-2">
            <legend class="etiqueta mb-2">Rol</legend>
            {#each ROLES as role (role)}
                <label class={['flex items-start gap-3 rounded-sm border p-2.5', editing.role === role ? 'border-acento bg-papel' : 'border-borde', own && 'opacity-60']}>
                    <input type="radio" name="role" value={role} class="mt-1 accent-acento" disabled={own} bind:group={editing.role}>
                    <span class="flex flex-col">
                        <span class="text-sm font-semibold">{ROLE_NAMES[role]}</span>
                        <span class="text-[13px] text-apagado">{ROLE_DESCRIPTIONS[role]}</span>
                    </span>
                </label>
            {/each}
            {#if own}
                <p class="text-[13px] text-apagado">No puedes cambiarte el rol a ti mismo.</p>
            {/if}
        </fieldset>

        {#if !own}
            <div class="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-papel p-2.5">
                <span class="text-sm text-apagado">¿Ha olvidado su contraseña?</span>
                <button type="button" class="boton-secundario px-3 py-1.5 text-[13px]" disabled={saving} onclick={newPassword}>Darle una nueva</button>
            </div>
        {/if}

        {#if deleting}
            <p class="aviso" role="alert">No se puede deshacer. Pulsa «Sí, borrarlo» para borrarlo.</p>
        {/if}
    </FormDialog>
{/if}

{#if shown}
    <Dialog title="Contraseña nueva" onclose={() => shown = null}>
        <div class="flex flex-col gap-4">
            <p class="text-sm text-apagado">
                La contraseña de <strong>{shown.username}</strong> es esta. Apúntala y pásasela: no se vuelve a enseñar.
                Sus sesiones abiertas se han cerrado.
            </p>
            <div class="flex items-center justify-between gap-3 rounded-sm bg-tinta p-2.5 text-white">
                <span class="cifra text-2xl font-extrabold tracking-wider break-all select-all">{shown.password}</span>
                <button type="button" class="toque shrink-0 rounded-md bg-white/10 px-3 py-1.5 text-[13px] font-semibold hover:bg-white/20" onclick={copy}>{copied ? 'Copiada' : 'Copiar'}</button>
            </div>
            <p class="text-[13px] text-apagado">Luego puede cambiarla desde su cuenta, arriba a la derecha.</p>
            <div class="flex justify-end border-t border-borde pt-4">
                <button type="button" class="boton" onclick={() => shown = null}>Hecho</button>
            </div>
        </div>
    </Dialog>
{/if}
