<!--
@component
La cuenta de la cabecera: un círculo con las iniciales del usuario que abre su menú (su nombre y rol, cambiar la
contraseña y cerrar sesión). A los admins les muestra en el círculo cuántos errores hay sin ver, con el enlace al
registro de errores en el menú; el número cambia con el evento `unseen-errors` (@see Errors.svelte). Pide los datos a
ACCOUNT_API_URL y cambia ahí la contraseña (@see /src/lib/api/AccountApi.mts). Pone el rol del usuario en data-rol de
<html>, del que dependen los enlaces solo para admins de la navegación (@see Layout.astro).

Uso:  <Account client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import Dialog from '@components/Dialog.svelte'
    import Field from '@components/Field.svelte'
    import FormDialog from '@components/FormDialog.svelte'
    import { ACCOUNT_API_URL, initials, MAX_PASSWORD, MIN_PASSWORD, newPasswordError, ROLE_NAMES, type GETAccountType, type PATCHAccountType } from '@lib/api/AccountApi.mts'
    import { LOGIN_URL, LOGOUT_API_URL } from '@lib/api/LoginApi.mts'
    import { ERRORS_URL } from '@lib/api/ErrorsApi.mts'

    let account = $state<GETAccountType.server | null>(null)
    let open = $state(false)
    let root: HTMLDivElement

    // el diálogo de cambiar la contraseña
    let changing = $state<{ current: string, next: string, repeated: string } | null>(null)
    let passwordError = $state('')
    let saving = $state(false)
    let changed = $state(false)

    /**
     * Abre el diálogo de cambiar la contraseña
     */
    function openPassword() {
        open = false
        changing = { current: '', next: '', repeated: '' }
        passwordError = ''
        changed = false
    }

    /**
     * Cambia la contraseña con la actual y la nueva escritas
     */
    async function changePassword(event: SubmitEvent) {
        event.preventDefault()
        if (changing === null) {
            return
        }
        if (changing.next !== changing.repeated) {
            passwordError = 'Las dos contraseñas nuevas no coinciden'
            return
        }
        let invalid = newPasswordError(changing.next)
        if (invalid !== null) {
            passwordError = invalid
            return
        }
        saving = true
        passwordError = ''
        try {
            let payload: PATCHAccountType.client = { currentPassword: changing.current, newPassword: changing.next }
            await callApi<PATCHAccountType.server>(ACCOUNT_API_URL, 'PATCH', payload)
            changed = true
        } catch (e) {
            passwordError = (e as Error).message
        } finally {
            saving = false
        }
    }

    onMount(async () => {
        account = await callApi<GETAccountType.server>(ACCOUNT_API_URL).catch(() => null)
        if (account !== null) {
            document.documentElement.dataset.rol = account.role
        }
    })

    /**
     * Cierra la sesión y vuelve al inicio de sesión
     */
    async function logOut() {
        await callApi(LOGOUT_API_URL, 'DELETE').catch(() => null)
        location.href = LOGIN_URL
    }

    /**
     * Cierra el menú al pulsar fuera de él
     */
    function onClick(event: MouseEvent) {
        if (open && !root.contains(event.target as Node)) {
            open = false
        }
    }

    /**
     * Cambia cuántos errores hay sin ver (evento `unseen-errors` de la página de los errores)
     */
    function onUnseenErrors(event: Event) {
        if (account !== null) {
            account.unseenErrors = (event as CustomEvent<number>).detail
        }
    }

    onMount(() => {
        addEventListener('unseen-errors', onUnseenErrors)
        return () => removeEventListener('unseen-errors', onUnseenErrors)
    })

    /**
     * Cierra el menú con Escape
     */
    function onKeydown(event: KeyboardEvent) {
        if (event.key === 'Escape') {
            open = false
        }
    }
</script>

<svelte:window onclick={onClick} onkeydown={onKeydown} />

<div class="relative" bind:this={root}>
    <button type="button" class="relative flex size-10 items-center justify-center rounded-full bg-tinta text-sm font-bold text-white" aria-expanded={open} onclick={() => open = !open}
        aria-label={account && account.unseenErrors > 0 ? `Mi cuenta: ${account.unseenErrors} errores sin ver` : 'Mi cuenta'}>
        {account ? initials(account.username) : ''}
        {#if account && account.unseenErrors > 0}
            <span class="absolute -top-1 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-hoja bg-alerta px-1 text-[11px] leading-none font-bold text-white tabular-nums" aria-hidden="true">
                {account.unseenErrors > 99 ? '99+' : account.unseenErrors}
            </span>
        {/if}
    </button>

    {#if open && account}
        <div class="absolute right-0 z-20 mt-2 flex w-60 flex-col overflow-hidden tarjeta shadow-[0_12px_32px_rgba(43,43,41,.12)]">
            <div class="border-b border-borde px-4 py-3">
                <div class="font-semibold">{account.username}</div>
                <div class="text-[13px] text-apagado">{ROLE_NAMES[account.role]}</div>
            </div>
            {#if account.role === 'admin'}
                <a href={ERRORS_URL} class="flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold hover:bg-papel">
                    Errores
                    {#if account.unseenErrors > 0}
                        <span class="pastilla bg-alerta-suave text-alerta tabular-nums">{account.unseenErrors} sin ver</span>
                    {/if}
                </a>
            {/if}
            <button type="button" class="px-4 py-3 text-left text-sm font-semibold hover:bg-papel" onclick={openPassword}>Cambiar contraseña</button>
            <button type="button" class="px-4 py-3 text-left text-sm font-semibold text-alerta hover:bg-alerta-suave" onclick={logOut}>Cerrar sesión</button>
        </div>
    {/if}
</div>

{#if changing && changed}
    <Dialog title="Cambiar contraseña" onclose={() => changing = null}>
        <div class="flex flex-col gap-4">
            <p class="rounded-sm bg-acento-suave px-4 py-3 text-sm text-acento" role="status">Contraseña cambiada. Tus sesiones en otros dispositivos se han cerrado.</p>
            <div class="flex justify-end border-t border-borde pt-4">
                <button type="button" class="boton" onclick={() => changing = null}>Hecho</button>
            </div>
        </div>
    </Dialog>
{:else if changing}
    <FormDialog title="Cambiar contraseña" action="Cambiar contraseña" {saving} error={passwordError} onsubmit={changePassword} onclose={() => changing = null}>
        <Field label="Contraseña actual">
            <input type="password" class="campo" autocomplete="current-password" required bind:value={changing.current}>
        </Field>
        <Field label="Contraseña nueva">
            <input type="password" class="campo" autocomplete="new-password" minlength={MIN_PASSWORD} maxlength={MAX_PASSWORD} required bind:value={changing.next}>
            <span class="text-[13px] text-apagado">Al menos {MIN_PASSWORD} caracteres.</span>
        </Field>
        <Field label="Repite la nueva">
            <input type="password" class="campo" autocomplete="new-password" required bind:value={changing.repeated}>
        </Field>
    </FormDialog>
{/if}
