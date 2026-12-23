// Minimal MCP-over-HTTP client. Local Meko by default; set MEKO_URL and MEKO_API_KEY for Meko Cloud.
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

export async function connect(url = process.env.MEKO_URL ?? 'http://127.0.0.1:7777/mcp') {
  const key = process.env.MEKO_API_KEY ?? execFileSync(`${homedir()}/.local/bin/meko`, ['token'], { encoding: 'utf8' }).trim().split(/\s+/).pop()
  let session, id = 0
  async function rpc(method, params, silent) {
    const res = await fetch(url, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(silent ? {} : { id: ++id }) }),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}`, ...(session && { 'mcp-session-id': session }) } })
    session = res.headers.get('mcp-session-id') ?? session
    let body = await res.text()
    if (silent) return
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`)
    if (!body.trimStart().startsWith('{')) body = body.split('\n').filter((l) => l.startsWith('data:')).pop().slice(5)
    const reply = JSON.parse(body)
    if (reply.error) throw new Error(`${method}: ${JSON.stringify(reply.error)}`)
    return reply.result
  }
  const calls = {}
  async function tool(name, args = {}) {
    calls[name] = (calls[name] ?? 0) + 1
    const out = await rpc('tools/call', { name, arguments: args }), text = out.content?.[0]?.text ?? ''
    let data
    try { data = JSON.parse(text) } catch { data = { text } }
    if (out.isError || data?.error) throw new Error(`${name}: ${text.slice(0, 300)}`)
    return data
  }
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'alibi', version: '1.0' } })
  await rpc('notifications/initialized', undefined, true)
  const tools = new Set((await rpc('tools/list')).tools.map((t) => t.name))
  const home = (await tool('conversation_create', { session_id: 'alibi-home', title: 'Alibi' })).id
  const find = async (name) => (await tool('datapack_search', { name, conversation_id: home })).datapacks ?? []
  return {
    tool, tools, calls, home,
    /** A new, empty datapack with this name. */
    async emptyPack(name) {
      for (const p of await find(name)) await tool('datapack_delete', { datapack_id: p.datapack_id, conversation_id: home })
      return this.pack(name)
    },
    async pack(name) {
      const [old] = await find(name)
      if (old) return old.datapack_id
      const made = await tool('datapack_create', { name, conversation_id: home })
      return (made.datapack ?? made).datapack_id ?? (made.datapack ?? made).id
    },
    async teach(pack, file) { // knowledge base; the cloud variant goes through a presigned upload
      if (!tools.has('knowledgebase_upload_file')) return console.warn(`Upload ${file} to the playbook datapack in the Meko portal.`)
      const up = await tool('knowledgebase_upload_file', { path: resolve(file), conversation_id: home, datapack_id: pack }), key = up.document_key ?? up.key
      for (let i = 0; key && i < 60; i++) {
        const { state } = await tool('knowledgebase_document_status', { document_key: key, conversation_id: home, datapack_id: pack })
        if (state === 'completed') return
        await new Promise((r) => setTimeout(r, 500))
      }
    },
  }
}
