# Creator Scout

**Which creators and content look most promising?** — answered two ways from ~1,000
trending TikToks: a one-screen dashboard, and a plain-English Q&A chat whose every
number comes from tested code, not the language model.

**Live demo:** https://creator-scout-tau.vercel.app (dashboard at `/`, Q&A at `/chat`)

![Creator Scout dashboard](dashboard.png)

## Run it

```bash
cd scout
npm install
vercel link && vercel env pull .env.local   # AI Gateway auth (or set AI_GATEWAY_API_KEY)
npm run dev        # dashboard at localhost:3000, chat at /chat
npm test           # unit tests for all the math
```

## Technology

| Choice | Why |
|---|---|
| **Next.js** (App Router, TypeScript) | One app serves both deliverables; the dashboard is a server component, so all data work stays server-side |
| **Vercel AI SDK v7** | `streamText` + typed tools on the server, `useChat` streaming UI on the client — the tool-calling loop that keeps answers grounded |
| **Vercel AI Gateway** | Model access via one string (`openai/gpt-5-mini` on free credits), OIDC auth so no API keys to manage; upgrading to `claude-sonnet-4.6` is a one-line change |
| **zod** | Tool inputs are typed enums — the model can only request queries that exist, enforced before any code runs |
| **Papa Parse** | Proper CSV parsing (captions contain quoted commas) |
| **Vitest** | 19 unit tests on the analytics — the numbers are the product, so the math gets the tests |
| **Tailwind CSS v4** + Fraunces / IBM Plex Mono | The editorial "scouting brief" design system |
| **react-markdown** + remark-gfm | Renders the chat's answer tables |
| **No database** | 1,000 rows parse into memory once at startup — a database would be ceremony |

## What "promising" means here

There are no follower counts in this data, so reach = views and the engagement rate
((likes + comments + shares) / views) is deliberately follower-free. Rather than one
arbitrary weighted score, creators are bucketed into tiers a partnerships team can act
on (thresholds come from this dataset's own distribution):

| Tier | Rule | Why it matters |
|---|---|---|
| 💎 Hidden gems | Unverified + median engagement ≥ 13% (p75) + median views ≥ 83k (p50) | Audiences that act, real reach, not yet signed-status — undervalued targets |
| 🔁 Repeat trenders | 2+ videos in this batch | Trending twice in 3 months isn't luck — the most durable signal available |
| 🏆 Proven reach | 900k+ total views (top decile) | Mass appeal, but pricier and more competition |

A creator can hold multiple tiers — a repeat-trending hidden gem is the headline find.

## Data flow (question → answer)

```
question ──> LLM (via Vercel AI Gateway)
                 │  picks a typed tool, e.g. rankCreators({metric, tier, limit})
                 ▼
             lib/tools.ts ──> lib/analytics.ts  (pure, unit-tested TypeScript)
                 │                    ▲
                 │                    └── the SAME functions render the dashboard
                 ▼
             small JSON result (e.g. top 10 creators with computed stats)
                 │
                 ▼
             LLM writes the plain-English answer around those exact numbers
```

## How the AI stays honest

- **The model writes the English; code does the math.** It never sees
  the raw spreadsheet — only small results computed by deterministic, unit-tested
  functions. The same functions power the dashboard, so chat and dashboard can't
  disagree.
- **Out-of-scope questions get a refusal, not a guess.** Ask about follower counts or
  revenue and it says "I can't know that from this data."
- **Provenance is visible.** Each answer shows which check it ran (🔍 chips) and notes
  the filter used, e.g. "(ranked by median engagement rate, min 2 videos)".

## Known limits

Single batch of trending videos (Sep–Dec 2020), not full channel history; no follower,
revenue, demographic, or brand-safety data. Good for *where to look first*, not final
signing decisions.
