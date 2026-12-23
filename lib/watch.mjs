// The decision loop. Rules decide; the model only reads chats before it and words the explanations after it.
import { Profiles, signals, touches, WINDOW } from './agents.mjs'

export const ARMS = {
  alone: { share: false, attackers: false, alibis: false, label: 'each agent alone' },
  signals: { share: true, attackers: false, alibis: false, label: 'shared signals' },
  attackers: { share: true, attackers: true, alibis: false, label: '+ known attackers' },
  alibis: { share: true, attackers: true, alibis: true, label: '+ alibis' },
}
const COMMUNITY = 3 // a network vouched for by this many customers is vouched for everyone

export async function patrol(world, store, armName, limit, { onDecision } = {}) {
  const arm = ARMS[armName], profiles = new Profiles(world.profile), decisions = [], locked = new Set(), counts = { signals: 0, patterns: 0, alibis: 0 }
  for (const e of world.events) {
    const t = e.truth
    if (t.attack && locked.has(t.attack)) continue // the attacker is out, so the rest of the plan never happens
    const mine = signals(e, profiles)
    const looks = mine.length > 0
    if (!looks) { profiles.learn(e); continue }
    const past = await store.recent(e.customer, e.at - WINDOW, arm.share ? null : `${e.surface}-agent`)
    for (const s of mine) { s.id = await store.addSignal(s); counts.signals++ }
    const evidence = [...past, ...mine]
    const alibis = arm.alibis ? await store.alibis(e.customer, evidence.map((s) => s.about)) : []
    const covered = (s) => alibis.find((a) => a.about === s.about && (a.customer === s.customer || (a.about.startsWith('net:') && a.vouchers >= COMMUNITY)))
    const open = evidence.filter((s) => !covered(s)), cleared = evidence.filter(covered)
    // One phone is one fact, however many times it shows up: count each (kind, about) once.
    const seen = new Map(open.map((s) => [`${s.kind}|${s.about}`, s]))
    const score = [...seen.values()].reduce((sum, s) => sum + s.weight, 0)
    const hits = arm.attackers ? await store.attackers(touches(e)) : []
    const verdict = hits.length ? 'block' : score >= limit ? 'check' : 'allow'
    const d = { n: e.n, at: e.at, customer: e.customer, agent: `${e.surface}-agent`, verdict, score, event: { ...e, truth: undefined, topicTruth: undefined },
      evidence: [...seen.values()], cleared: cleared.map((s) => ({ ...s, alibi: covered(s).id, vouchers: covered(s).vouchers ?? 1 })), attackers: hits, truth: t }
    if (verdict !== 'allow') {
      const attacker = t.who === 'attacker' // the identity check: the owner passes, an attacker does not
      d.outcome = attacker ? 'failed' : 'passed'
      if (attacker) {
        locked.add(t.attack)
        if (arm.attackers) for (const about of new Set([...open.map((s) => s.about), ...touches(e)])) {
          if (!/^(device|payee):/.test(about)) continue
          await store.addAttacker({ about, customer: e.customer, at: e.at, why: open.map((s) => s.kind).join(' > ') }); counts.patterns++
        }
      } else {
        if (arm.alibis) for (const about of new Set(open.map((s) => s.about))) { await store.addAlibi({ about, customer: e.customer, at: e.at }); counts.alibis++ }
        else await store.settle?.(e.customer, e.at) // nothing remembered: the same people are asked again
      }
    }
    if (verdict !== 'allow' || cleared.length || score >= limit - 2) { d.trace = await store.trace?.(d); decisions.push(d); onDecision?.(d) }
    if (t.who === 'owner' || verdict === 'allow') profiles.learn(e)
  }
  return { decisions, counts }
}

export function score(world, decisions) {
  const attacks = {}
  for (const e of world.events) if (e.truth.attack) attacks[e.truth.attack] = { id: e.truth.attack, plan: e.truth.plan, customer: e.customer, of: e.truth.of, caughtAt: null }
  let friction = 0, repeat = 0
  const asked = new Set()
  for (const d of decisions) {
    if (d.verdict === 'allow') continue
    if (d.truth.attack) attacks[d.truth.attack].caughtAt ??= d.truth.step
    else { friction++; if (asked.has(d.customer)) repeat++; asked.add(d.customer) }
  }
  const all = Object.values(attacks), early = all.filter((a) => a.caughtAt && a.caughtAt < a.of), door = all.filter((a) => a.caughtAt === a.of)
  return { attacks: all.length, early: early.length, atTheDoor: door.length, lost: all.length - early.length - door.length,
    stepsEarly: +(all.reduce((s, a) => s + (a.caughtAt ? a.of - a.caughtAt : 0), 0) / all.length).toFixed(2),
    innocentChecks: friction, innocentPeople: asked.size, askedAgain: repeat, detail: all }
}
