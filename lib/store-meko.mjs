// Shared memory in Meko, in three datapacks that never mix:
//   raw signals (suspicions)  ·  confirmed attackers  ·  confirmed alibis
// The fraud playbook is a fourth, read-only one.
import { vouch } from './store-local.mjs'

export const PACKS = { signals: 'alibi-raw-signals', attackers: 'alibi-confirmed-attackers', alibis: 'alibi-confirmed-innocent', playbook: 'alibi-playbook' }

export class MekoStore {
  constructor(meko, packs) { this.m = meko; this.p = packs; this.chats = {} }
  static async open(meko, { empty = false, playbook } = {}) {
    const packs = {}
    for (const [k, name] of Object.entries(PACKS)) packs[k] = empty ? await meko.emptyPack(name) : await meko.pack(name)
    if (empty && playbook) await meko.teach(packs.playbook, playbook)
    return new MekoStore(meko, packs)
  }
  /** One conversation per customer, so an account's whole history reads as one thread. */
  async chat(customer) {
    return (this.chats[customer] ??= (await this.m.tool('conversation_create', { session_id: `case-${customer}`, title: `Case ${customer}`, agent_id: 'alibi', datapack_id: this.p.signals, metadata: JSON.stringify({ customer }) })).id)
  }
  async save(pack, text, meta, agent) {
    const r = await this.m.tool('memory_add', { text, metadata: JSON.stringify(meta), agent_id: agent, datapack_id: this.p[pack], conversation_id: await this.chat(meta.customer) })
    return r.results[0].id
  }
  async search(pack, query, filters, customer, limit = 25) {
    const r = await this.m.tool('memory_search', { query, filters: JSON.stringify(filters), limit, datapack_id: this.p[pack], conversation_id: await this.chat(customer) })
    return r.results.map((x) => ({ ...x.metadata, id: x.id }))
  }
  addSignal(s) { return this.save('signals', `${s.customer}: ${s.says}. Seen by the ${s.agent}.`, s, s.agent) }
  async recent(customer, since, agent) {
    const rows = await this.search('signals', `${customer} risk signals`, { customer }, customer, 50)
    return rows.filter((x) => x.at >= since && (!agent || x.agent === agent)).sort((a, b) => a.at - b.at)
  }
  addAlibi(x) { return this.save('alibis', `${x.customer} passed the identity check. ${x.about} belongs to them.`, x, 'identity-check') }
  async alibis(customer, abouts) {
    return abouts.length ? vouch(await this.search('alibis', `alibi for ${customer} ${abouts.join(' ')}`, { about: { in: [...new Set(abouts)] } }, customer), customer) : []
  }
  addAttacker(x) { return this.save('attackers', `${x.about} was used in a takeover of ${x.customer}. Steps seen: ${x.why}.`, x, 'identity-check') }
  attackers(abouts) { this.last = abouts; return this.search('attackers', `takeover ${abouts.join(' ')}`, { about: { in: abouts } }, 'watch') }
  async playbook(query, customer) {
    const r = await this.m.tool('knowledgebase_search', { query, limit: 2, datapack_id: this.p.playbook, conversation_id: await this.chat(customer) })
    return r.results.map((x) => x.chunk_text)
  }
  /** Every decision becomes a turn: the event, the verdict, and the id of each memory behind it. */
  async trace(d) {
    const r = await this.m.tool('conversation_add_message', { conversation_id: await this.chat(d.customer), agent_id: 'alibi', datapack_id: this.p.signals, seed: `event-${d.n}`,
      input: `Event ${d.n}: ${d.event.kind} on ${d.event.surface}`, output: d.verdict,
      reasoning: `score ${d.score}: ${d.evidence.map((s) => `${s.says} (+${s.weight})`).join('; ') || 'nothing open'}${d.cleared.length ? `. Covered by alibis: ${d.cleared.map((s) => s.says).join('; ')}` : ''}`,
      plan: ['read this customer\'s signals', 'look for alibis', 'look for known attackers', `decide: ${d.verdict}`],
      metadata: JSON.stringify({ agent: d.agent, decision: d.verdict, outcome: d.outcome, event: d.n, signals: d.evidence.map((s) => s.id), alibis: d.cleared.map((s) => s.alibi), attackers: d.attackers.map((a) => a.id) }) })
    return r.id ?? r.message_id ?? r.message?.id ?? null
  }
  /** The explanation is a turn of its own, written later by the explainer. It points back at the decision. A Meko conversation has one owner, so the author goes in the metadata. */
  async explain(d) {
    await this.m.tool('conversation_add_message', { conversation_id: await this.chat(d.customer), agent_id: 'alibi', datapack_id: this.p.signals, seed: `explain-${d.n}`,
      input: `Explain event ${d.n}`, output: d.words, reasoning: 'worded from the facts in the decision turn', plan: ['read the decision', 'look up the house rule', 'put it in plain words'],
      metadata: JSON.stringify({ agent: 'explainer', explains: d.trace, event: d.n }) })
  }
}
