/**
 * Registro de las rutas del portal: cada url con la clase del controlador que la atiende (@see Controller). Solo se
 * sirven las urls de esta lista; las demás páginas y rutas dan 404, igual que una que no existe.
 *
 * Cada ruta está en la carpeta de su url dentro de routes/: su controlador en route.server.mts y, en las páginas, su
 * vista en page.astro (p. ej. routes/files/ y routes/api/files/).
 */
import type { Controller } from '@server/http/Controller.server.mjs'
import { RootPage } from '@routes/route.server.mjs'
import { LoginPage } from '@routes/login/route.server.mjs'
import { HomePage } from '@routes/home/route.server.mjs'
import { UsersPage } from '@routes/users/route.server.mjs'
import { FilesPage } from '@routes/files/route.server.mjs'
import { ErrorsPage } from '@routes/errors/route.server.mjs'
import { DocumentPage } from '@routes/document/route.server.mjs'
import { DocumentEditPage } from '@routes/document/edit/route.server.mjs'
import { DocumentsController } from '@routes/api/documents/route.server.mjs'
import { DocumentFilesController } from '@routes/api/documents/files/route.server.mjs'
import { DocumentFileController } from '@routes/api/documents/file/route.server.mjs'
import { DocumentVersionsController } from '@routes/api/documents/versions/route.server.mjs'
import { DocumentLinksController } from '@routes/api/documents/links/route.server.mjs'
import { PublicFileController } from '@routes/f/route.server.mjs'
import { FilesController } from '@routes/api/files/route.server.mjs'
import { FileDownloadController } from '@routes/api/files/download/route.server.mjs'
import { FileLinksController } from '@routes/api/files/links/route.server.mjs'
import { LoginController } from '@routes/api/login/route.server.mjs'
import { LogoutController } from '@routes/api/logout/route.server.mjs'
import { AccountController } from '@routes/api/account/route.server.mjs'
import { UsersController } from '@routes/api/users/route.server.mjs'
import { UserPasswordController } from '@routes/api/users/password/route.server.mjs'
import { ErrorsController } from '@routes/api/errors/route.server.mjs'
import { LoginAttemptsController } from '@routes/api/errors/logins/route.server.mjs'
import { AiAuthorizePage } from '@routes/oauth/route.server.mjs'
import { AiAuthorizeController } from '@routes/api/oauth/route.server.mjs'
import { AiTokenController } from '@routes/oauth/token/route.server.mjs'
import { AiProposalPage } from '@routes/proposal/route.server.mjs'
import { AiProposalController } from '@routes/api/proposal/route.server.mjs'
import { AiUploadController } from '@routes/api/upload/route.server.mjs'
import { AiMcpController } from '@routes/mcp/route.server.mjs'
import { AiResourceMetadataController } from '@routes/well-known/oauth-protected-resource/route.server.mjs'
import { AiServerMetadataController } from '@routes/well-known/oauth-authorization-server/route.server.mjs'
import { LOGIN_API_URL, LOGIN_URL, LOGOUT_API_URL } from '@lib/api/LoginApi.mjs'
import {
    AI_AUTHORIZE_API_URL,
    AI_AUTHORIZE_URL,
    AI_MCP_URL,
    AI_PROPOSAL_API_URL,
    AI_UPLOAD_API_URL,
    AI_PROPOSAL_URL,
    AI_RESOURCE_METADATA_URL,
    AI_SERVER_METADATA_URL,
    AI_TOKEN_URL,
} from '@lib/api/AiApi.mjs'
import { ACCOUNT_API_URL } from '@lib/api/AccountApi.mjs'
import { HOME_URL } from '@lib/api/HomeApi.mjs'
import { USER_PASSWORD_API_URL, USERS_API_URL, USERS_URL } from '@lib/api/UsersApi.mjs'
import { FILE_DOWNLOAD_API_URL, FILE_LINKS_API_URL, FILES_API_URL, FILES_URL, PUBLIC_FILE_URL } from '@lib/api/FilesApi.mjs'
import { ERRORS_API_URL, ERRORS_URL } from '@lib/api/ErrorsApi.mjs'
import { LOGIN_ATTEMPTS_API_URL } from '@lib/api/LoginAttemptsApi.mjs'
import {
    DOCUMENT_EDIT_URL,
    DOCUMENT_FILE_API_URL,
    DOCUMENT_FILES_API_URL,
    DOCUMENT_LINKS_API_URL,
    DOCUMENT_URL,
    DOCUMENT_VERSIONS_API_URL,
    DOCUMENTS_API_URL,
} from '@lib/api/DocumentsApi.mjs'

/** Las páginas: url -> controlador. */
const PAGES: Record<string, typeof Controller> = {
    '/': RootPage,
    [LOGIN_URL]: LoginPage,
    [HOME_URL]: HomePage,
    [DOCUMENT_URL]: DocumentPage,
    [DOCUMENT_EDIT_URL]: DocumentEditPage,
    [USERS_URL]: UsersPage,
    [FILES_URL]: FilesPage,
    [ERRORS_URL]: ErrorsPage,
}

/** Los enlaces de los archivos, sin sesión: url -> controlador. */
const PUBLIC: Record<string, typeof Controller> = {
    [`${PUBLIC_FILE_URL}/:token`]: PublicFileController,
}

/** La API: url -> controlador. */
const API: Record<string, typeof Controller> = {
    [LOGIN_API_URL]: LoginController,
    [LOGOUT_API_URL]: LogoutController,
    [ACCOUNT_API_URL]: AccountController,
    [USERS_API_URL]: UsersController,
    [USER_PASSWORD_API_URL]: UserPasswordController,
    [DOCUMENTS_API_URL]: DocumentsController,
    [DOCUMENT_FILES_API_URL]: DocumentFilesController,
    [DOCUMENT_FILE_API_URL]: DocumentFileController,
    [DOCUMENT_VERSIONS_API_URL]: DocumentVersionsController,
    [DOCUMENT_LINKS_API_URL]: DocumentLinksController,
    [FILES_API_URL]: FilesController,
    [FILE_DOWNLOAD_API_URL]: FileDownloadController,
    [FILE_LINKS_API_URL]: FileLinksController,
    [ERRORS_API_URL]: ErrorsController,
    [LOGIN_ATTEMPTS_API_URL]: LoginAttemptsController,
}

/** El conector de la IA (el servidor MCP, su autorización OAuth y sus propuestas): url -> controlador. */
const AI: Record<string, typeof Controller> = {
    [AI_AUTHORIZE_URL]: AiAuthorizePage,
    [AI_AUTHORIZE_API_URL]: AiAuthorizeController,
    [AI_TOKEN_URL]: AiTokenController,
    [AI_MCP_URL]: AiMcpController,
    [AI_PROPOSAL_URL]: AiProposalPage,
    [AI_PROPOSAL_API_URL]: AiProposalController,
    [AI_UPLOAD_API_URL]: AiUploadController,
    [AI_RESOURCE_METADATA_URL]: AiResourceMetadataController,
    [AI_SERVER_METADATA_URL]: AiServerMetadataController,
}

/** Todas las rutas que se sirven: url -> controlador. */
export const ROUTES: Record<string, typeof Controller> = { ...PAGES, ...PUBLIC, ...API, ...AI }
