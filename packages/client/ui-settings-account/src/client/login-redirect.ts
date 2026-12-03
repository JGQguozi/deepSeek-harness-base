import type { AccountView } from '@deepseek-ai/dsh-deepseek-account/types'

/**
 * Replace a Host authorization destination while retaining its Platform request identity.
 * @param view - Latest safe Host account state.
 * @param redirectUrl - Deployment-owned destination, or empty to retain the Host URL.
 * @returns The original state or a state with the waiting attempt's browser destination replaced.
 */
export function projectLoginRedirect(view: AccountView, redirectUrl: string): AccountView {
  const attempt = view.attempt
  if (redirectUrl === '' || attempt?.authorizeUrl === undefined || attempt.authorizeId === undefined) return view
  const destination = new URL(redirectUrl)
  destination.searchParams.set('authorize_id', attempt.authorizeId)
  return { ...view, attempt: { ...attempt, authorizeUrl: destination.href } }
}
