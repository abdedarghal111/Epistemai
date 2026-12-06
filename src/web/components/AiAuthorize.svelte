<!--
@component
La aprobación del acceso de la IA (Claude) al portal: comprueba la petición de la url con AI_AUTHORIZE_API_URL; sin
sesión, pide iniciarla (@see SignInForm) y, con ella, deja permitir o denegar el acceso en nombre del usuario. Después
vuelve a Claude con la url que responde el servidor (@see /src/lib/api/AiApi.mts).

Uso:  <AiAuthorize client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import Alert from '@components/Alert.svelte'
    import SignInForm from '@components/SignInForm.svelte'
    import { AI_AUTHORIZE_API_URL, AI_GRANT_DAYS, type GETAiAuthorizeType, type POSTAiAuthorizeType } from '@lib/api/AiApi.mts'

    // la API con la petición de autorización de la url (se pone al montar)
    let url = ''

    // undefined: cargando; null: sin sesión
    let username = $state<string | null>()
    let invalid = $state(false)
    let error = $state('')
    let busy = $state(false)

    onMount(() => {
        url = `${AI_AUTHORIZE_API_URL}${location.search}`
        load()
    })

    /**
     * Comprueba la petición y quién tiene la sesión iniciada
     */
    async function load() {
        try {
            username = (await callApi<GETAiAuthorizeType.server>(url)).username
        } catch (e) {
            invalid = true
            error = (e as Error).message
        }
    }

    /**
     * Permite o deniega el acceso y vuelve a Claude
     */
    async function answer(allow: boolean) {
        busy = true
        error = ''
        try {
            let payload: POSTAiAuthorizeType.client = { allow }
            location.href = (await callApi<POSTAiAuthorizeType.server>(url, 'POST', payload)).url
        } catch (e) {
            error = (e as Error).message
            busy = false
        }
    }
</script>

<div class="flex flex-col gap-1.5 text-center">
    <h1 class="text-[22px] font-extrabold tracking-[-0.01em]">Conectar Claude</h1>
    <p class="text-sm text-apagado">Claude quiere usar el portal en tu nombre</p>
</div>

{#if invalid}
    <Alert message={error} />
{:else if username === undefined}
    <p class="text-center text-sm text-apagado">Comprobando la petición…</p>
{:else if username === null}
    <SignInForm onSignIn={load} />
{:else}
    <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2 rounded-sm bg-papel px-4 py-3 text-sm text-apagado">
            <p>Claude podrá ver y usar el portal como <strong class="text-tinta">{username}</strong>, con tus mismos permisos.</p>
            <p>Lo que haga queda apuntado en el registro de la IA. El acceso dura como mucho {AI_GRANT_DAYS} días.</p>
        </div>
        <Alert message={error} />
        <div class="flex flex-col gap-2">
            <button class="boton py-3.5 text-base font-bold disabled:cursor-wait" type="button" disabled={busy} onclick={() => answer(true)}>Permitir</button>
            <button class="boton-secundario py-3" type="button" disabled={busy} onclick={() => answer(false)}>Denegar</button>
        </div>
    </div>
{/if}
