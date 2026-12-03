/** CTIDS browser authorization and Host-side authorization-code exchange. */
import { z } from 'zod'
import { PlatformAuthError } from './protocol.ts'
import type { AccountProfile, CtidsUserInfo } from './types.ts'

/** Deployment values required by the CTIDS authorization provider. */
export interface CtidsAuthorizationConfig {
  readonly apiBaseUrl: string
  readonly loginAuthorizationUrl: string
  readonly redirectUri: string
  readonly responseType: string
  readonly state: string
  readonly businessAppId: string
  readonly frontendType: number
}

/** Values submitted to the CTIDS single-sign-on exchange endpoint. */
export interface CtidsSsoLoginRequest {
  readonly code: string
  readonly grantType: string
  readonly state: string
  readonly redirectUrl: string
  readonly frontendType: number
}

const exchangeResponse = z.object({
  code: z.literal(0),
  msg: z.string(),
  data: z.object({
    basicUserType: z.literal(2),
    frontendType: z.literal(5),
    accessToken: z.string().min(1),
    refreshToken: z.string().min(1),
    expiresTime: z.number().nonnegative(),
  }),
})

const userResponse = z.object({
  code: z.union([z.literal(0), z.literal(200)]),
  msg: z.string().optional(),
  data: z.record(z.string(), z.json()),
})

/** Successful CTIDS code exchange data retained by the Host. */
export type CtidsSsoLoginResponse = z.infer<typeof exchangeResponse>['data']
const RESPONSE_LIMIT = 65_536

/**
 * Read and validate one bounded JSON response.
 * @param response - successful response with a readable body.
 * @param path - safe endpoint path used in diagnostics.
 * @param schema - response validator.
 * @returns the validated response value.
 */
async function readResponse<T>(response: Response, path: string, schema: z.ZodType<T>): Promise<T> {
  try {
    const contentLength = Number(response.headers.get('content-length') ?? 0)
    if (contentLength > RESPONSE_LIMIT) throw new PlatformAuthError('protocol')
    const reader = response.body!.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.byteLength
      if (size > RESPONSE_LIMIT) {
        await reader.cancel()
        throw new PlatformAuthError('protocol')
      }
      chunks.push(next.value)
    }
    const parsed = schema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown)
    if (!parsed.success) {
      console.error('[deepseek-account] CTIDS response rejected', {
        path, status: response.status,
        issues: parsed.error.issues.map(issue => ({ path: issue.path, code: issue.code })),
      })
      throw new PlatformAuthError('protocol')
    }
    return parsed.data
  } catch (error) {
    if (error instanceof PlatformAuthError) throw error
    console.error('[deepseek-account] CTIDS response rejected', { path, status: response.status, errorCode: 'protocol' })
    throw new PlatformAuthError('protocol')
  }
}

/**
 * Send one CTIDS API request and retain the response for endpoint-specific validation.
 * @param config - validated CTIDS deployment configuration.
 * @param path - API path below the configured base URL.
 * @param init - fetch request fields, including the attempt signal.
 * @returns a successful response with a readable body.
 */
async function requestCtids(config: CtidsAuthorizationConfig, path: string, init: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, { ...init, redirect: 'error' })
  } catch {
    const signal = init.signal
    if (signal === null || signal === undefined || !signal.aborted) {
      console.error('[deepseek-account] CTIDS request failed', { path, errorCode: 'no-response' })
    }
    throw new PlatformAuthError('no-response')
  }
  if (!response.ok || response.body === null) {
    console.error('[deepseek-account] CTIDS request failed', { path, status: response.status, errorCode: 'network' })
    await response.body?.cancel()
    throw new PlatformAuthError('network')
  }
  return response
}

/**
 * Normalize an HTTPS service URL that may include a deployment path.
 * @param value - configured service base URL.
 * @param field - configuration field named in validation failures.
 * @param allowLoopbackHttp - development-only opt-in used by local tests and mocks.
 * @param allowInsecureHttp - deployment opt-in for an HTTP browser login service.
 * @returns the URL without a trailing slash.
 */
export function ctidsServiceUrl(value: string, field: 'ctidsApiBaseUrl' | 'ctidsLoginAuthorizationUrl',
  allowLoopbackHttp = false, allowInsecureHttp = false): string {
  const url = new URL(value)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!(url.protocol === 'https:' || ((allowInsecureHttp || (allowLoopbackHttp && loopback)) && url.protocol === 'http:'))
    || url.username || url.password || url.search || url.hash) {
    throw new Error(`account: ${field} must be an HTTPS URL or explicitly enabled HTTP URL without credentials, query or fragment`)
  }
  return url.href.replace(/\/$/, '')
}

/**
 * Build the outer CTIDS login address and retain the local DSH callback context in the same browser tab.
 * @param config - validated CTIDS deployment configuration.
 * @param callbackUri - DSH Host loopback callback.
 * @param dshState - random state validated by the DSH Host.
 * @param authorizeId - public identity of this authorization request.
 * @returns the CTIDS login page URL.
 */
export function ctidsLoginAddress(config: CtidsAuthorizationConfig, callbackUri: string,
  dshState: string, authorizeId: string): string {
  const loginUrl = `${config.loginAuthorizationUrl}/sso?appid=${encodeURIComponent(config.businessAppId)}`
    + `&redirect_uri=${encodeURIComponent(config.redirectUri)}`
    + `&response_type=${encodeURIComponent(config.responseType)}&state=${encodeURIComponent(config.state)}`
  const address = new URL(`${config.loginAuthorizationUrl}/login`)
  address.searchParams.set('redirect', loginUrl)
  address.searchParams.set('dsh_callback_uri', callbackUri)
  address.searchParams.set('dsh_state', dshState)
  address.searchParams.set('dsh_provider_state', config.state)
  address.searchParams.set('authorize_id', authorizeId)
  return address.href
}

/**
 * Exchange one CTIDS authorization code without exposing tokens to the browser client.
 * @param config - validated CTIDS deployment configuration.
 * @param code - authorization code returned through the browser callback.
 * @param signal - attempt cancellation and request deadline.
 * @returns validated access and refresh tokens with the server expiry value.
 */
export async function exchangeCtidsCode(config: CtidsAuthorizationConfig, code: string,
  signal: AbortSignal): Promise<CtidsSsoLoginResponse> {
  const credentials: CtidsSsoLoginRequest = {
    code,
    grantType: config.responseType,
    state: config.state,
    redirectUrl: config.redirectUri,
    frontendType: config.frontendType,
  }
  const path = '/account/auth/basic/user/sso-login'
  console.info('[deepseek-account] CTIDS exchange request', { path, frontendType: config.frontendType })
  const response = await requestCtids(config, path, {
    method: 'POST', signal,
    headers: { 'content-type': 'application/json' }, body: JSON.stringify(credentials),
  })
  console.info('[deepseek-account] CTIDS exchange response', { path, status: response.status })
  const parsed = await readResponse(response, path, exchangeResponse)
  console.info('[deepseek-account] CTIDS exchange accepted', {
    path, basicUserType: parsed.data.basicUserType, frontendType: parsed.data.frontendType,
    expiresTime: parsed.data.expiresTime,
  })
  return parsed.data
}

/**
 * Read the current CTIDS user with the Host-held access token.
 * @param config - validated CTIDS deployment configuration.
 * @param accessToken - access token returned by the preceding code exchange.
 * @param signal - attempt cancellation and request deadline.
 * @returns the validated user information object.
 */
export async function fetchCtidsUser(config: CtidsAuthorizationConfig, accessToken: string,
  signal: AbortSignal): Promise<CtidsUserInfo> {
  const path = '/account/user/get'
  console.info('[deepseek-account] CTIDS user request', { path })
  const response = await requestCtids(config, path, {
    method: 'GET', signal, headers: { authorization: `Bearer ${accessToken}` },
  })
  console.info('[deepseek-account] CTIDS user response', { path, status: response.status })
  const parsed = await readResponse(response, path, userResponse)
  return parsed.data
}

/**
 * Project the CTIDS display fields used by the existing account UI.
 * @param userInfo - validated current-user JSON fields.
 * @returns a token-free account profile using the CTIDS nickname and avatar URL.
 */
export function ctidsProfile(userInfo: CtidsUserInfo): AccountProfile {
  const nickname = userInfo.nickname
  const avatarUrl = userInfo.avatarUrl
  return {
    id: null,
    name: typeof nickname === 'string' && nickname.length > 0 ? nickname : null,
    contact: null,
    avatarUrl: typeof avatarUrl === 'string' && avatarUrl.length > 0 ? avatarUrl : null,
  }
}
