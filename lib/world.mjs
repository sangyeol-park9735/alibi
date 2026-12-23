// The bank we made up: a seeded stream of logins, device changes, payments and support chats.
// `truth` says who was behind an event. Agents never see it; only the identity check and the scorer do.
export function rng(seed) {
  let s = seed >>> 0
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

const HOUR = 1, DAY = 24
export const CHATS = {
  access_reset: ['I lost my phone. Please turn off the login code.', 'My code never arrives, can you switch it off for today?',
    'I cannot get in any more, please reset my access.', 'New number since this morning. Remove the old one from the login step.',
    'The app wants a code from a phone I no longer have.'],
  limit_raise: ['Can you lift my daily transfer limit? I have to pay something big.', 'My transfer was refused as too large, please raise the limit.',
    'I need to send 9,000 today. What do I have to do about the limit?', 'Please set my limit to the maximum for this week.'],
  other: ['What are your opening hours on Friday?', 'How do I download my statement for March?', 'The card reader in the shop said no, is something wrong?',
    'I moved house, where do I change my address?', 'Is there a fee for paying in euros?', 'Please send me a new card, mine is scratched.',
    'Why is my balance different from yesterday?', 'Can my daughter get her own account?', 'I want to stop a subscription I forgot about.',
    'Does the app work on a tablet?'],
}

export function buildWorld(seed = 1, size = 2000) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], span = (a, b) => a + r() * (b - a)
  const people = Array.from({ length: 160 }, (_, i) => ({
    id: `C${String(i + 1).padStart(3, '0')}`, device: `phone-${1000 + i}`, net: `home-${1000 + i}`,
    payees: Array.from({ length: 3 }, (_, k) => `payee-${i * 3 + k + 100}`), usual: Math.round(span(20, 220)),
  }))
  const shuffled = people.map((p) => [r(), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
  const take = (n) => shuffled.splice(0, n)
  const events = [], put = (at, p, surface, kind, more = {}, truth = { who: 'owner' }) =>
    events.push({ at, customer: p.id, surface, kind, device: p.device, net: p.net, ...more, truth })
  const chat = (at, p, topic, more, truth) => put(at, p, 'support', 'chat', { text: pick(CHATS[topic]), topicTruth: topic, ...more }, truth)
  let n = 5000
  const fresh = (kind) => `${kind}-${n++}`

  // Innocent people with a suspicious week. Most of them do the same thing again later.
  const story = (name, p) => ({ who: 'owner', story: name, customer: p.id })
  for (const p of take(7)) { // moves house and buys a phone in the same week
    const t = span(1, 7) * DAY, device = fresh('phone'), payee = fresh('payee'), s = story('mover', p)
    put(t, p, 'device', 'device_added', { device }, s); put(t + 2, p, 'login', 'login', { device }, s)
    if (r() < 0.6) chat(t + 20, p, 'limit_raise', { device }, s)
    put(t + 26, p, 'payment', 'payment', { device, payee, amount: p.usual * 9 }, s)
    for (const k of [7, 11]) put(t + 26 + k * DAY, p, 'payment', 'payment', { device, payee, amount: p.usual * 8 }, s)
    p.device = device
  }
  for (const p of take(7)) { // works in another city every week
    const t = span(0.5, 4) * DAY, net = fresh('hotel'), payee = fresh('payee'), s = story('commuter', p)
    for (const k of [0, 7, 14]) {
      put(t + k * DAY, p, 'login', 'login', { net }, s)
      put(t + k * DAY + 3, p, 'payment', 'payment', { net, payee, amount: p.usual * 6 }, s)
      if (k === 7) chat(t + k * DAY + 4, p, 'access_reset', { net }, s)
    }
  }
  for (const p of take(6)) { // forgets the password
    const t = span(1, 16) * DAY, s = story('forgetful', p)
    put(t, p, 'login', 'login_failed', { tries: 6 }, s); chat(t + 0.3, p, 'access_reset', {}, s); put(t + 1, p, 'login', 'login', {}, s)
  }
  const office = 'office-gateway' // one company sends all its staff through a new gateway, with new laptops
  take(12).forEach((p, i) => {
    const t = (2 + i * 1.3) * DAY + span(0, 5), device = fresh('laptop'), s = story('office', p)
    put(t, p, 'login', 'login', { device, net: office }, s); put(t + 5, p, 'payment', 'payment', { net: office, payee: 'payee-canteen', amount: 9 }, s)
  })

  // Takeovers. The last step empties the account. Two rings reuse phones and mule accounts.
  const rings = [0, 1].map(() => ({ devices: [fresh('phone'), fresh('phone')], mule: fresh('payee') }))
  const plans = ['stuffing', 'phone-story', 'slow', 'stuffing', 'phone-story', 'slow', 'stuffing', 'phone-story', 'slow', 'stuffing', 'behind-alibi', 'behind-alibi']
  const known = people.filter((p) => events.some((e) => e.customer === p.id && e.truth.story === 'mover')).slice(0, 2)
  plans.forEach((plan, i) => {
    const p = plan === 'behind-alibi' ? known[i % 2] : take(1)[0], ring = i % 3 === 2 ? null : rings[i % 2]
    const device = ring ? pick(ring.devices) : fresh('phone'), payee = ring ? ring.mule : fresh('payee')
    const net = r() < 0.35 ? p.net : fresh('home') // about a third come in through the victim's own network
    const t = (plan === 'behind-alibi' ? span(13, 15) : 2 + i * 1.35 + span(0, 1)) * DAY, id = `A${String(i + 1).padStart(2, '0')}`
    const steps = {
      stuffing: [[0, 'login', 'login_failed', { tries: 14 }], [2, 'login', 'login'], [3, 'device', 'contact_changed'], [9, 'payment', 'payment', { payee, amount: 1 }], [20, 'payment', 'payment', { payee, amount: p.usual * 14 }]],
      'phone-story': [[0, 'support', 'access_reset'], [1, 'login', 'login'], [1.5, 'device', 'device_added'], [6, 'support', 'limit_raise'], [8, 'payment', 'payment', { payee, amount: p.usual * 16 }]],
      slow: [[0, 'login', 'login'], [40, 'payment', 'payment', { payee, amount: 1 }], [70, 'device', 'contact_changed'], [96, 'payment', 'payment', { payee, amount: p.usual * 10 }]],
      'behind-alibi': [[0, 'login', 'login'], [5, 'device', 'contact_changed'], [9, 'payment', 'payment', { payee, amount: 1 }], [15, 'payment', 'payment', { payee, amount: p.usual * 12 }]],
    }[plan]
    // Real attackers skip steps. Every middle step has a 30% chance of not happening; the first and the last always do.
    const taken = steps.filter((_, k) => k === 0 || k === steps.length - 1 || r() > 0.3)
    taken.forEach(([dt, surface, kind, more], k) => {
      const truth = { who: 'attacker', attack: id, plan, step: k + 1, of: taken.length, customer: p.id }
      if (surface === 'support') chat(t + dt * HOUR, p, kind, { device, net }, truth)
      else put(t + dt * HOUR, p, surface, kind, { device, net, ...more }, truth)
    })
  })

  for (const p of take(8)) { // simply buys a new phone
    const t = span(1, 18) * DAY, device = fresh('phone'), s = story('new phone', p)
    put(t, p, 'login', 'login', { device }, s); put(t + 1, p, 'device', 'device_added', { device }, s); put(t + 30, p, 'login', 'login', { device }, s)
  }

  // Everyone else's ordinary days.
  const last = 20.5 * DAY
  while (events.length < size) {
    const p = pick(people), t = span(0, last), x = r()
    if (x < 0.5) put(t, p, 'login', 'login')
    else if (x < 0.9) put(t, p, 'payment', 'payment', { payee: pick(p.payees), amount: Math.max(2, Math.round(p.usual * span(0.2, 1.8))) })
    else if (x < 0.965) chat(t, p, 'other')
    else if (x < 0.985) put(t, p, 'login', 'login_failed', { tries: 1 + Math.floor(r() * 2) })
    else put(t, p, 'payment', 'payment', { payee: fresh('payee'), amount: Math.max(2, Math.round(p.usual * span(0.2, 2.5))) })
  }
  // An ordinary event before a new phone arrived should use the old phone.
  const firstPhone = Object.fromEntries(Array.from({ length: 160 }, (_, i) => [`C${String(i + 1).padStart(3, '0')}`, `phone-${1000 + i}`]))
  const added = {}
  events.sort((a, b) => a.at - b.at)
  for (const e of events) {
    if (e.truth.story === 'mover' && e.kind === 'device_added') added[e.customer] = true
    else if (!e.truth.story && e.truth.who === 'owner' && !added[e.customer]) e.device = firstPhone[e.customer]
  }
  events.forEach((e, i) => { e.n = i + 1 })
  const profile = Object.fromEntries(people.map((p) => [p.id, { usual: p.usual, devices: [firstPhone[p.id]], nets: [p.net], payees: p.payees }]))
  return { seed, events, profile }
}

export const clock = (at) => `day ${Math.floor(at / 24) + 1}, ${String(Math.floor(at % 24)).padStart(2, '0')}:${String(Math.floor((at % 1) * 60)).padStart(2, '0')}`
