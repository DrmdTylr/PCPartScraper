import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AVATAR } from './avatar.ts'

test('the logo the bot and webhooks use is avatar.png, byte for byte (T-202)', () => {
  const png = readFileSync(new URL('./avatar.png', import.meta.url)).toString('base64')
  assert.equal(AVATAR, `data:image/png;base64,${png}`)
})
