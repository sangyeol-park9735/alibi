# Alibi

**Remember the attacker. Remember the innocent too.**

Four fraud agents share one memory in [Meko](https://mekodata.ai). When a customer passes an identity check, the agents keep that as an alibi: this phone, this network, this payee is theirs. The next time it shows up, nobody asks again.

## Results

Average of 20 streams with 2,000 events and 12 planted takeovers each. The limits were chosen on ten other streams.

| | Caught early | Caught at the last step | Lost | Checks on innocent people | Of those, repeats |
|---|---:|---:|---:|---:|---:|
| Each agent alone | 4.5 | 7.6 | 0.0 | 33.8 | 19.6 |
| Shared signals | 8.0 | 3.7 | 0.4 | 30.7 | 21.2 |
| + known attackers | 6.7 | 4.1 | 1.3 | 16.9 | 11.5 |
| **+ alibis** | **9.8** | **2.2** | **0.0** | **16.7** | **1.2** |

"Early" means at least one step before the money leaves. "Repeats" are checks on people who had already passed one.

Sharing suspicions alone helps less than we expected. More signals meet in one place, so more innocent people look guilty, and the limit has to go up until real attacks slip through. Alibis take the explained signals out of the sum. The limit can come down again, and more takeovers are caught early with half the checks.

These averages use the in-memory store and assume that support chats are read correctly. `patrol` runs one full stream through a local Meko, with a real model reading the chats:

| Seed 7, 2,000 events | Caught early | At the last step | Lost | Checks on innocent people | Repeats |
|---|---:|---:|---:|---:|---:|
| Each agent alone | 4 | 8 | 0 | 35 | 19 |
| Shared signals | 7 | 4 | 1 | 35 | 22 |
| + known attackers | 7 | 3 | 2 | 13 | 8 |
| **+ alibis** | 9 | 3 | 0 | 19 | 1 |

The last row left 264 signals, 17 attacker records and 46 alibis in Meko. It took 693 searches and 17 seconds. Known attackers without alibis lost two accounts on this stream: fewer checks, but at the price of a higher limit.

Claude Opus 5.6 does two small jobs, at low effort, through the Claude Code command line. It read the support chats: one question for all 18 different sentences behind the 127 chats, every topic right. We asked the same thing 4 more times, because the command line has no fixed seed, and none of the 72 answers changed. Afterwards it worded 31 decisions in 4 calls. Both jobs together: 7,036 tokens in, 3,256 out.

## Live demo

GitHub Pages serves this repository, and `index.html` at the top opens the same page as `npm run serve`. Three tabs show the recorded Meko run. **Try a new stream** is different: it runs the decision code from `lib/` in your browser on a stream it has just generated. Change the limit, or switch the alibis off, and count again. That tab keeps its memory in an array and calls neither Meko nor a model.

## Run it

You need Node 20, a local Meko, and [Claude Code](https://code.claude.com/docs) signed in. No npm packages.

```bash
curl -fsSL https://mekodata.ai/install.sh | sh && meko start   # or set MEKO_URL and MEKO_API_KEY for Meko Cloud
claude -p "Say hello"   # if this answers, the model is ready
npm run sweep      # chooses the limits, under ten seconds, needs neither Meko nor a model
npm run patrol     # all four settings on one stream, through Meko; five model calls
node bin/alibi.mjs steady   # reads the chats again and counts changed answers
npm run serve      # http://127.0.0.1:8452
npm test
```

## Three decisions to look at

Open **Decisions** in the web page.

**Let through on an alibi** (customer C088, day 8, event 799). A login on a phone that is not the usual one. Seven older suspicions concern the same phone and the same payee. C088 had passed an identity check on day 4, after a new phone, a request for a higher limit and a large first payment came together. All seven are covered, the score is 0, nobody asks.

**Asked, and failed** (C088 again, day 14, event 1380). A second phone from an unknown network changes the contact details. The alibi covers the first phone only. Three open signals add up to 7, which is the limit. The check fails at step 2 of 4, before any payment.

**Blocked at once** (customer C043, day 15, event 1508). The login agent sees one login. Its phone took part in the takeovers of C009 and C096, both confirmed. No adding up: step 1 of 4.

The sentence at the top of each check is written by the model from the listed facts. The list below it comes straight from the trace. If they ever disagree, trust the list.

## What is made up

All customers, events and attacks come from `lib/world.mjs`. In that world an attacker always fails the identity check and an owner always passes. Real checks are not that good. An alibi given to an attacker by mistake would protect that attacker's phone, so a real system needs an expiry date and a way to withdraw one.

The one repeat check in the Meko run went to C088, right after an attacker had failed on that account, because the attacker's signals were still open. That second pass also wrote the attacker's phone and network down as C088's own. The phone stays blocked, because a confirmed attacker is looked up first. The network does not. Closing those signals after a failed check is the next fix.

A lost account is counted as ten unnecessary checks and a catch at the last step as three. Those numbers are our choice and sit in one line of `lib/sweep.mjs`.

How it is built: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). License: Apache-2.0.
