/** CTIDS user information projected into the current DSH renderer origin. */

/** Key shared with the CTIDS Basic Auth user cache. */
export const CTIDS_USER_STORAGE_KEY = 'opBasicAuthUser'

/**
 * Replace the renderer-local CTIDS user cache.
 * @param userInfo - validated user fields, or null after sign-out or for another provider.
 */
export function writeCtidsUserInfo(userInfo: object | null): void {
  if (userInfo === null) {
    localStorage.removeItem(CTIDS_USER_STORAGE_KEY)
    return
  }
  localStorage.setItem(CTIDS_USER_STORAGE_KEY, JSON.stringify(userInfo))
}
