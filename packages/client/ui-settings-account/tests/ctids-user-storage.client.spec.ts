// @vitest-environment jsdom
/** CTIDS user cache contains only user information and clears on sign-out. */
import { afterEach, expect, it } from 'vitest'
import { CTIDS_USER_STORAGE_KEY, writeCtidsUserInfo } from '../src/client/ctids-user-storage.ts'

afterEach(() => { localStorage.clear() })

it('writes and removes the CTIDS user object', () => {
  const user = { userCode: 'user-1', nickname: 'Test User', menus: ['home'] }
  writeCtidsUserInfo(user)
  expect(JSON.parse(localStorage.getItem(CTIDS_USER_STORAGE_KEY)!)).toEqual(user)
  writeCtidsUserInfo(null)
  expect(localStorage.getItem(CTIDS_USER_STORAGE_KEY)).toBeNull()
})
