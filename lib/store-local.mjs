// The same memory, kept in arrays. Used only to sweep thresholds over many streams quickly, and by the tests.
export class LocalStore {
  s = []; a = []; k = []; n = 0
  async addSignal(x) { const id = `s${++this.n}`; this.s.push({ ...x, id }); return id }
  async recent(customer, since, agent) { return this.s.filter((x) => x.customer === customer && x.at >= since && (!agent || x.agent === agent)) }
  async addAlibi(x) { this.a.push({ ...x, id: `a${++this.n}` }) }
  async alibis(customer, abouts) { return vouch(this.a.filter((x) => abouts.includes(x.about)), customer) }
  async addAttacker(x) { this.k.push({ ...x, id: `k${++this.n}` }) }
  async attackers(abouts) { return this.k.filter((x) => abouts.includes(x.about)) }
}
/** Own alibis as they are; other people's only for a shared network, with the number of people behind it. */
export function vouch(rows, customer) {
  const people = {}
  for (const r of rows) (people[r.about] ??= new Set()).add(r.customer)
  return rows.filter((r) => r.customer === customer || r.about.startsWith('net:')).map((r) => ({ ...r, vouchers: people[r.about].size }))
}
