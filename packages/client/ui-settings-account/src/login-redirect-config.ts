/** Public account sign-in redirect options shared by Host and Client. */
import z from '@deepseek-ai/schemastery'

/** Account sign-in redirect options projected into the page bootstrap. */
export interface LoginRedirectConfig {
  /** Absolute HTTP(S) destination, or empty to use built-in browser authorization. */
  loginRedirectUrl: string
}

/** Normalize and validate an optional account sign-in destination. */
export const LoginRedirectConfigFields = {
  loginRedirectUrl: z.transform(z.string(), (value) => {
    if (value === '') return value
    const destination = new URL(value)
    if (!['http:', 'https:'].includes(destination.protocol) || destination.username !== '' || destination.password !== '') {
      throw new TypeError('loginRedirectUrl must be an HTTP(S) URL without credentials')
    }
    return destination.href
  }).default(''),
}

/** Validate public account sign-in redirect options. */
export const LoginRedirectConfig: z<Partial<LoginRedirectConfig>, LoginRedirectConfig> = z.object(LoginRedirectConfigFields)
/** Bootstrap key containing the public account sign-in destination. */
export const LOGIN_REDIRECT_CONFIG_GLOBAL = '__DSH_ACCOUNT_LOGIN_REDIRECT_CONFIG__'
