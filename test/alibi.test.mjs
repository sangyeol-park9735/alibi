import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildWorld } from '../lib/world.mjs'
import { patrol, score } from '../lib/watch.mjs'
import { LocalStore, vouch } from '../lib/store-local.mjs'

const ev = (n, customer, surface, kind, more = {}, truth = { who: 'owner' }) => ({ n, at: n, customer, surface, kind, device: 'old', net: 'home', truth, ...more })
const people = (...ids) => Object.fromEntries(ids.map((id) => [id, { usual: 100, devices: ['old'], nets: ['home'], payees: ['shop'] }]))
const run = (events, arm, limit = 4, store = new LocalStore()) => patrol({ events, profile: people('C1', 'C2', 'C3', 'C4') }, store, arm, limit).then((r) => r.decisions.filter((d) => d.verdict !== 'allow'))

test('the same seed gives the same 2,000 events, and twelve planted takeovers', () => {
  const a = buildWorld(3), b = buildWorld(3)
  assert.deepEqual(a, b)
  assert.equal(a.events.length, 2000)
  assert.equal(new Set(a.events.map((e) => e.truth.attack).filter(Boolean)).size, 12)
})
test('the first decision is the same when the hidden truth is wiped', async () => {
  const w = buildWorld(4); w.events.forEach((e) => { e.topic = e.topicTruth })
  const blind = { ...w, events: w.events.map((e) => ({ ...e, truth: { who: 'owner' }, topicTruth: undefined })) }
  const first = async (x) => (await patrol(x, new LocalStore(), 'alibis', 7)).decisions.find((d) => d.verdict !== 'allow')
  const [a, b] = [await first(w), await first(blind)]
  assert.deepEqual([a.n, a.score, a.verdict], [b.n, b.score, b.verdict])
  assert.equal(a.event.truth, undefined)
})
test('two weak signals on two surfaces add up only when memory is shared', async () => {
  const events = [ev(1, 'C1', 'support', 'chat', { topic: 'access_reset' }), ev(2, 'C1', 'payment', 'payment', { payee: 'new', amount: 5 })]
  assert.equal((await run(events, 'alone')).length, 0)
  assert.equal((await run(events, 'signals')).length, 1)
})
test('a customer who passed once is not asked again about the same phone and place', async () => {
  const visit = { device: 'work', net: 'hotel' }, events = [ev(1, 'C1', 'login', 'login', visit), ev(200, 'C1', 'login', 'login', visit)]
  assert.equal((await run(events, 'attackers')).length, 2)
  assert.equal((await run(events, 'alibis')).length, 1)
})
test('an alibi covers the phone, never the person', async () => {
  const events = [ev(1, 'C1', 'login', 'login', { device: 'work', net: 'hotel' }), ev(9, 'C1', 'login', 'login', { device: 'thief', net: 'elsewhere' }, { who: 'attacker', attack: 'A1', step: 1, of: 3 })]
  const [, second] = await run(events, 'alibis')
  assert.equal(second.outcome, 'failed')
})
test('one customer cannot vouch for another customer\'s phone', () => {
  assert.equal(vouch([{ about: 'device:x', customer: 'C1' }], 'C2').length, 0)
})
test('a network needs three people before it counts for everyone', async () => {
  const via = (n, c) => ev(n, c, 'login', 'login', { device: `laptop-${c}`, net: 'office' })
  const events = [via(1, 'C1'), via(2, 'C2'), via(3, 'C3'), via(4, 'C4')]
  assert.deepEqual((await run(events, 'alibis')).map((d) => d.customer), ['C1', 'C2', 'C3'])
})
test('a payee from a confirmed takeover blocks at once on another account', async () => {
  const thief = { who: 'attacker', attack: 'A1', step: 1, of: 2 }, other = { who: 'attacker', attack: 'A2', step: 1, of: 2 }
  const events = [ev(1, 'C1', 'login', 'login', { device: 'd9', net: 'n9' }, thief), ev(2, 'C2', 'login', 'login', { device: 'd9' }, other)]
  const [first, second] = await run(events, 'attackers')
  assert.equal(first.verdict, 'check'); assert.equal(second.verdict, 'block')
})
test('scoring separates caught early, caught at the last step, and lost', () => {
  const t = (attack, step) => ({ who: 'attacker', attack, step, of: 3, plan: 'x' })
  const world = { events: ['A1', 'A2', 'A3'].map((a, i) => ({ customer: `C${i}`, truth: t(a, 1) })) }
  const r = score(world, [{ verdict: 'check', truth: t('A1', 1) }, { verdict: 'block', truth: t('A2', 3) }])
  assert.deepEqual([r.early, r.atTheDoor, r.lost], [1, 1, 1])
})
