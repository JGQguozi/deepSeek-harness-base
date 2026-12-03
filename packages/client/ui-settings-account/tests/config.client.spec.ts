/** Public questionnaire options are emitted in the page bootstrap. */
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished, vi } from 'vitest'
import type { IndexInjection, WebServer } from '@deepseek-ai/dsh-host-webserver'
import { apply, Config } from '../src/index.ts'
import { CONTACT_CONFIG_GLOBAL } from '../src/contact-config.ts'
import { LOGIN_REDIRECT_CONFIG_GLOBAL } from '../src/login-redirect-config.ts'

/** The Peer an index render speaks for; this listener reads no field of it. */
const PAGE_PEER = { principal: { kind: 'owner' } } as Parameters<WebServer['renderIndex']>[1]

it('rejects account sign-in redirects outside credential-free HTTP(S)', () => {
  expect(() => Config({ loginRedirectUrl: 'ftp://login.example/sign-in' })).toThrow()
  expect(() => Config({ loginRedirectUrl: 'https://user:secret@login.example/sign-in' })).toThrow()
})

it('injects configured public client options and removes the listener on disposal', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const options = { contactSource: 'harness', loginRedirectUrl: 'https://login.example/sign-in' }
  const config: Config = Config(options)
  await ctx.plugin({ Config, apply }, options)
  const table: IndexInjection[] = []
  ctx.emit('webserver/index-inject', table, PAGE_PEER)
  expect(table).toEqual([
    { kind: 'global', name: CONTACT_CONFIG_GLOBAL, value: {
      contactFormUrl: config.contactFormUrl, contactSource: config.contactSource,
    } },
    { kind: 'global', name: LOGIN_REDIRECT_CONFIG_GLOBAL, value: {
      loginRedirectUrl: config.loginRedirectUrl,
    } },
  ])
  await ctx.fiber.dispose()
  table.length = 0
  ctx.emit('webserver/index-inject', table, PAGE_PEER)
  expect(table).toEqual([])
})

it('hides the generated account form and releases its policy on disposal', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const release = vi.fn()
  const configure = vi.fn(() => release)
  ctx.provide('settings', { configure } as never)
  const fiber = await ctx.plugin({ Config, apply })
  await ctx.fiber.await()
  expect(configure).toHaveBeenCalledWith({ auto: false }, fiber)
  await fiber.dispose()
  expect(release).toHaveBeenCalledOnce()
})
