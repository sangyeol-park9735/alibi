// Two small jobs for Claude, asked through the Claude Code command line (`claude -p`). Neither of them can block an account.
// This is the only file that knows which model answers. Set CLAUDE_BIN if `claude` is not on your PATH.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const CLAUDE = process.env.CLAUDE_BIN ?? 'claude'
export const MODEL = process.env.ALIBI_MODEL ?? 'claude-opus-5-6', EFFORT = process.env.ALIBI_EFFORT ?? 'low'
export const used = { model: MODEL, effort: EFFORT, calls: 0, tokensIn: 0, tokensOut: 0, ms: 0 }

const claude = (system, user) => new Promise((done, fail) => {
  // No tools, no project settings, no extra servers: the model sees these two texts and nothing of yours.
  const p = spawn(CLAUDE, ['-p', '--model', MODEL, '--effort', EFFORT, '--system-prompt', system, '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--output-format', 'json'])
  let out = '', err = ''
  p.stdout.setEncoding('utf8').on('data', (x) => { out += x }); p.stderr.setEncoding('utf8').on('data', (x) => { err += x })
  p.on('error', fail).on('close', (code) => (code ? fail(new Error(`claude stopped with code ${code}: ${(out + err).trim().slice(0, 300)}`)) : done(JSON.parse(out))))
  p.stdin.end(user)
})

/** Asks for one JSON object. `shape` describes it in words. Up to four tries. */
export async function ask(system, user, shape) {
  for (const wait of [5, 20, 40, null]) {
    try {
      const r = await claude(`${system}\n\nAnswer with one JSON object and nothing else: ${shape}`, user), u = r.usage
      used.calls++; used.tokensIn += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0); used.tokensOut += u.output_tokens; used.ms += r.duration_api_ms
      return JSON.parse(r.result.slice(r.result.indexOf('{'), r.result.lastIndexOf('}') + 1))
    } catch (e) {
      if (wait === null) throw e
      console.error(String(e.message ?? e)); await new Promise((ok) => setTimeout(ok, wait * 1000))
    }
  }
}
const list = (rows) => rows.map((x, i) => `${i + 1}. ${x}`).join('\n')

/** Reads the topics of many support chats with one question. A sentence that was read before is not sent again. */
export async function readTopics(texts, cacheFile) {
  const cache = cacheFile && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {}
  const fresh = [...new Set(texts)].filter((t) => !(t in cache))
  if (fresh.length) {
    const a = await ask('You sort bank support chats by topic. access_reset: they cannot get in, or want a login code or phone number removed. limit_raise: they want to send more than the limit allows. other: everything else, such as cards, fees, statements, addresses or opening hours.',
      list(fresh), '{"topics": ["access_reset" | "limit_raise" | "other", ...]}, one entry per chat, in the same order.')
    if (a.topics?.length !== fresh.length) throw new Error(`asked for ${fresh.length} topics, got ${a.topics?.length}`)
    fresh.forEach((t, i) => { cache[t] = a.topics[i] })
    if (cacheFile) writeFileSync(cacheFile, JSON.stringify(cache, null, 1))
  }
  return cache
}

const say = (s) => s.says.replace(/ on (phone|laptop)-/, ' on an unknown device, $1-').replace(/^((phone|laptop)-\S+) was added/, 'a new device, $1, was added').replace(/ from (home|cafe|office|mobile)-/, ' from an unknown network, $1-')
export const factsOf = (d) => (d.attackers.length ? [`${d.attackers[0].about.replace(':', ' ')} was used in an earlier takeover of another account`] : d.evidence.map(say))

/** Words for decisions that are already made and stored. Eight at a time, each with its own facts and its own house rule. */
export async function explainAll(decisions, store, size = 8) {
  for (let i = 0; i < decisions.length; i += size) {
    const batch = decisions.slice(i, i + size), cases = []
    for (const d of batch) {
      const facts = factsOf(d)
      // Only the instruction is handed over, never the playbook's description of a typical attack, so it cannot be retold as if it had happened.
      const rule = ((await store.playbook(facts.join('. '), d.customer))[0] ?? '').split(/(?<=\.)\s+/).filter((l) => /^(Ask|Confirm)|should block/.test(l.trim())).join(' ')
      cases.push(`Facts: ${facts.join('; ')}. The bank ${d.verdict === 'block' ? 'blocked the account at once' : 'asked for an identity check before going on'}. House rule: ${rule || 'Too many unexplained things came together.'}`)
    }
    const a = await ask('You explain bank security decisions to a person who has never seen the system. Each case stands alone. Write two short sentences per case in plain words: first what happened, using every fact and nothing else, then what the bank did and why. No greeting. Never add an event that is not in the facts. Do not say whether the customer is guilty.',
      list(cases), '{"explanations": ["...", ...]}, one entry per case, in the same order.')
    for (const [n, d] of batch.entries()) {
      d.words = a.explanations?.[n] ?? `${factsOf(d).join('; ')}. The bank ${d.verdict === 'block' ? 'blocked the account' : 'asked for an identity check'}.`
      await store.explain?.(d)
    }
  }
}
