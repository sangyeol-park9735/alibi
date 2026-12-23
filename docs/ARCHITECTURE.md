# Inside Alibi

Four agents, four datapacks, one loop.

```
login ────┐                    raw signals ........ suspicions, one memory each
device ───┤   signals   Meko   confirmed attackers . phones and payees that failed a check
support ──┼──────────►  MCP    confirmed innocent .. phones, networks and payees that passed one
payment ──┘                    playbook ........... the written rules, searched when explaining
```

**An event arrives.** The agent for that surface compares it with what is normal for this customer. Most events end here and leave nothing behind. Of 2,000 events only the unusual ones become memories.

**The agent asks memory three questions.** What have the others seen on this account in the last seven days? Is any of it covered by an alibi? Has this phone or payee been part of a takeover before?

**Rules decide.** Each kind of signal has a weight. Signals covered by an alibi weigh nothing. At the limit the customer has to confirm who they are. A known attacker's phone or payee blocks at once.

**The answer is remembered.** An owner who passes leaves an alibi for exactly what was checked. An attacker who fails leaves a phone and a payee that no other account will trust.

**The trace is written.** One conversation per customer. Each decision is a turn with the score, the sentence for the customer, and the id of every signal, alibi and attacker behind it.

## Limits on an alibi

- It covers a phone, a network or a payee. It never covers the person.
- It counts for its own customer. A network is the exception: after three customers have passed on it, it counts for all of them. One stolen account cannot vouch for a network.

## What the models may do

Claude Opus 5.6 reads support chats and names the topic. Later, when the decisions are made and stored, it writes two sentences about each one. It cannot block, clear or score anyone. If an explanation is missing, the decision still stands and the raw facts are shown.

Both jobs are batched. All chat sentences go into one question, and explanations are written eight at a time. Every explanation is stored as a turn of its own that points back at the decision.

The model is called as `claude -p` with no tools, no project settings and no MCP servers, so it sees the text in `lib/model.mjs` and a short note from the command line itself. That is also where you would swap the model.

## Why retrieval is filtered

A fraud check must not miss a signal because a sentence was worded differently. Every search therefore carries a metadata filter on the customer or on the exact phone, network or payee. Similarity only orders what the filter lets through.

## Files

`lib/world.mjs` the made-up bank. `lib/agents.mjs` the four watchers. `lib/watch.mjs` the loop and the scoring. `lib/store-meko.mjs` the datapacks. `lib/store-local.mjs` the same rules on arrays, for sweeps and tests. `lib/sweep.mjs` how the limits were chosen. `lib/model.mjs` chats and explanations.
