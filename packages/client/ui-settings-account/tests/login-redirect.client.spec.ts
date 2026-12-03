/** Account sign-in redirect behavior. */
import { expect, it } from 'vitest'
import type { AccountView, SignInAttemptId } from '@deepseek-ai/dsh-deepseek-account/types'
import { projectLoginRedirect } from '../src/client/login-redirect.ts'

it('keeps built-in authorization when no redirect is configured', () => {
  const view: AccountView = { status: 'signed-out', links: { usageUrl: '', topUpUrl: '' }, attempt: {
    id: 'attempt' as SignInAttemptId, phase: 'waiting-browser', authorizeId: 'authorization',
    authorizeUrl: 'https://platform.deepseek.com/dsh/authorize?authorize_id=authorization',
  } }
  expect(projectLoginRedirect(view, '')).toBe(view)
})

it('projects the Platform authorization identity into the configured destination', () => {
  const view: AccountView = { status: 'signed-out', links: { usageUrl: '', topUpUrl: '' }, attempt: {
    id: 'attempt' as SignInAttemptId, phase: 'waiting-browser', authorizeId: 'value / with spaces',
    authorizeUrl: 'https://platform.deepseek.com/dsh/authorize?opaque=value',
  } }
  const projected = projectLoginRedirect(view, 'https://testop-base.ctids.cn/basic-auth/web/login?redirect=/index')
  expect(projected.attempt?.authorizeUrl)
    .toBe('https://testop-base.ctids.cn/basic-auth/web/login?redirect=%2Findex&authorize_id=value+%2F+with+spaces')
  expect(view.attempt?.authorizeUrl).toBe('https://platform.deepseek.com/dsh/authorize?opaque=value')
})
