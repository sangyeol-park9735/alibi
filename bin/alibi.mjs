#!/usr/bin/env node
// alibi sweep | patrol | steady | serve
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildWorld } from '../lib/world.mjs'
import { ARMS, patrol, score } from '../lib/watch.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)), runs = `${root}runs/`
mkdirSync(runs, { recursive: true })
const [cmd = 'help', ...rest] = process.argv.slice(2)
const flag = (name, or) => { const i = rest.indexOf(`--${name}`); return i < 0 ? or : rest[i + 1] }
const save = (name, data) => { writeFileSync(`${runs}${name}.json`, JSON.stringify(data)); console.log(`wrote runs/${name}.json`) }

if (cmd === 'sweep') {
  const { sweep } = await import('../lib/sweep.mjs'), out = await sweep()
  console.table(Object.fromEntries(Object.values(out).map((v) => [v.label, { limit: v.best, ...v.exam }])))
  save('sweep', out)
} else if (cmd === 'patrol') {
  const [{ connect }, { MekoStore }, { explainAll, readTopics, used }] = await Promise.all(['meko', 'store-meko', 'model'].map((m) => import(`../lib/${m}.mjs`)))
  const world = buildWorld(+flag('seed', 7)), limits = JSON.parse(readFileSync(`${runs}sweep.json`, 'utf8')), chatty = world.events.filter((e) => e.kind === 'chat')
  const topics = await readTopics(chatty.map((e) => e.text), `${runs}topics.json`)
  let right = 0, chats = chatty.length
  for (const e of chatty) { e.topic = topics[e.text]; right += e.topic === e.topicTruth }
  console.log(`${world.events.length} events. Support agent read ${chats} chats, ${right} topics right.`)
  for (const arm of flag('arm', Object.keys(ARMS).join()).split(',')) {
    const meko = await connect(), store = await MekoStore.open(meko, { empty: true, playbook: `${root}knowledge/playbook.md` }), t0 = Date.now()
    const { decisions, counts } = await patrol(world, store, arm, limits[arm].best, {
      onDecision: (d) => d.verdict !== 'allow' && console.log(`${arm} ${String(d.n).padStart(4)} ${d.customer} ${d.verdict} ${d.outcome} score ${d.score}`) })
    const result = score(world, decisions), seconds = (Date.now() - t0) / 1000
    if (arm === 'alibis' && !rest.includes('--quiet')) await explainAll(decisions.filter((d) => d.verdict !== 'allow'), store)
    console.log(arm, JSON.stringify({ ...result, detail: undefined }), counts, `${seconds.toFixed(0)}s`, used)
    save(`patrol-${arm}`, { arm, label: ARMS[arm].label, limit: limits[arm].best, seed: world.seed, seconds, topics: { chats, right }, counts, calls: meko.calls, model: used, result, decisions })
  }
  save('world', world.events.map((e) => [e.n, e.at, e.customer, e.surface, e.kind, e.truth.attack ?? '', e.truth.step ?? 0, e.truth.of ?? 0]))
} else if (cmd === 'steady') { // the command line has no fixed seed, so read the same chats again and count changed answers
  const { readTopics, used } = await import('../lib/model.mjs'), first = JSON.parse(readFileSync(`${runs}topics.json`, 'utf8')), texts = Object.keys(first), times = +flag('times', 4)
  const changed = []
  for (let i = 0; i < times; i++) { const again = await readTopics(texts); for (const t of texts) if (again[t] !== first[t]) changed.push({ text: t, first: first[t], again: again[t] }) }
  save('steady', { times, chats: texts.length, readAgain: times * texts.length, changed, model: used }); console.log(`${times * texts.length} readings, ${changed.length} changed`)
} else if (cmd === 'serve') {
  const { createServer } = await import('node:http'), port = +flag('port', 8452)
  createServer((q, a) => {
    const path = q.url.split('?')[0], type = { html: 'text/html; charset=utf-8', json: 'application/json', mjs: 'text/javascript' }
    if (path === '/') { a.writeHead(302, { location: `/ui/index.html${q.url.slice(1)}` }); return a.end() }
    const file = /^\/(ui|runs|lib)\/[\w-]+\.(html|json|mjs)$/.exec(path) // the same three folders GitHub Pages needs
    try { const body = readFileSync(root + file[0].slice(1)); a.setHeader('content-type', type[file[2]]); a.end(body) } catch { a.statusCode = 404; a.end('not here') }
  }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
} else console.log('node bin/alibi.mjs sweep | patrol [--seed 7] [--arm alone,alibis] [--quiet] | steady [--times 4] | serve [--port 8452]')
