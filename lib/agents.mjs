// Four detection agents. Each one watches a single surface and turns an event into signals.
// A signal is `about` something concrete (a phone, a network, a payee), because that is what an alibi can cover.
export const WINDOW = 7 * 24 // hours

const WEIGHT = { failed_burst: 3, new_net: 2, new_device: 2, device_added: 2, contact_changed: 3, access_reset: 2, limit_raise: 2, new_payee: 2, large: 3 }
export const SAYS = {
  failed_burst: (e) => `${e.tries} wrong passwords in a row`, new_net: (e) => `login from ${e.net}, never used before`,
  new_device: (e) => `login on ${e.device}, never used before`, device_added: (e) => `${e.device} was added to the account`,
  contact_changed: (e) => `contact details changed on ${e.device}`, access_reset: () => 'asked support to switch off the login code',
  limit_raise: () => 'asked support for a higher limit', new_payee: (e) => `paid ${e.payee} for the first time`,
  large: (e) => `sent ${e.amount} to ${e.payee}, far above the usual amount`,
}

export class Profiles { // what each agent knows about ordinary behaviour on its own surface
  constructor(profile) { this.p = structuredClone(profile) }
  of(c) { return this.p[c] }
  learn(e) {
    const p = this.p[e.customer]
    if (e.payee && !p.payees.includes(e.payee)) p.payees.push(e.payee)
  }
}

const watch = {
  login(e, p) {
    if (e.kind === 'login_failed') return e.tries >= 5 ? [['failed_burst', `password:${e.customer}`]] : []
    return [!p.nets.includes(e.net) && ['new_net', `net:${e.net}`], !p.devices.includes(e.device) && ['new_device', `device:${e.device}`]]
  },
  device: (e) => [[e.kind, `device:${e.device}`]],
  payment: (e, p) => [!p.payees.includes(e.payee) && ['new_payee', `payee:${e.payee}`], e.amount > p.usual * 5 && ['large', `payee:${e.payee}`]],
  support: (e) => (e.topic && e.topic !== 'other' ? [[e.topic, `device:${e.device}`]] : []),
}

export function signals(e, profiles) {
  return watch[e.surface](e, profiles.of(e.customer)).filter(Boolean).map(([kind, about]) => ({
    customer: e.customer, agent: `${e.surface}-agent`, surface: e.surface, kind, about, weight: WEIGHT[kind], at: e.at, event: e.n, says: SAYS[kind](e),
  }))
}
/** Everything an event touches, whether or not it raised a signal. */
export const touches = (e) => [`device:${e.device}`, `net:${e.net}`, e.payee && `payee:${e.payee}`].filter(Boolean)
