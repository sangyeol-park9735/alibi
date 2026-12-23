// Pick each arm's best threshold on ten practice streams, then report on twenty others.
import { buildWorld } from './world.mjs'
import { ARMS, patrol, score } from './watch.mjs'
import { LocalStore } from './store-local.mjs'

const avg = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)
async function over(seeds, arm, limit) {
  const rows = []
  for (const seed of seeds) { const w = buildWorld(seed); w.events.forEach((e) => { e.topic = e.topicTruth }); rows.push(score(w, (await patrol(w, new LocalStore(), arm, limit)).decisions)) }
  return Object.fromEntries(['attacks', 'early', 'atTheDoor', 'lost', 'stepsEarly', 'innocentChecks', 'innocentPeople', 'askedAgain'].map((k) => [k, avg(rows.map((r) => r[k]))]))
}
// A lost account costs far more than one extra question. We count one loss as ten questions, and a catch at the last step as three.
export const cost = (r) => r.lost * 10 + r.atTheDoor * 3 + r.innocentChecks
export async function sweep() {
  const practice = Array.from({ length: 10 }, (_, i) => 100 + i), exam = Array.from({ length: 20 }, (_, i) => 200 + i), out = {}
  for (const arm of Object.keys(ARMS)) {
    const curve = {}
    for (let limit = 2; limit <= 10; limit++) curve[limit] = await over(practice, arm, limit)
    const best = +Object.keys(curve).sort((a, b) => cost(curve[a]) - cost(curve[b]))[0]
    out[arm] = { label: ARMS[arm].label, best, exam: await over(exam, arm, best), curve }
  }
  return out
}
