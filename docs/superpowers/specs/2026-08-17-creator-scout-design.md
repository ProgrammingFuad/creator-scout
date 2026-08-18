# TikTok Creator Scout — Design

**Date:** 2026-08-17
**Context:** Gates R&D Hackathon Technical Fellow assessment (2-hour timebox, live demo at interview).
**Audience for the product:** Head of Creator Partnerships at a talent agency — non-technical, ~20 minutes of attention.
**Core question:** Based on ~1,000 trending TikToks, which creators and content look most promising?

## Data

`2026datathon_interview_data.csv` — 1,000 rows, one video per row.
Columns: `views, likes, comments, shares, author_verified, primary_hashtag, music_name, music_is_original, duration_sec, caption, upload_date, author_name, video_id`.

Profile (computed, drives thresholds below):

- 802 distinct creators; 91 have ≥2 videos in the batch (max: 28).
- Only 43 creators are verified → 759 unverified.
- Views: p50 ≈ 83k, p75 ≈ 220k, p90 ≈ 888k, max 250M.
- Engagement rate ((likes+comments+shares)/views): p50 ≈ 8.9%, p75 ≈ 13.3%, p90 ≈ 19.8%.
- Dates span 2020-09-22 → 2020-12-21. No missing views/dates; 147 videos lack a hashtag.

Known limitations (surfaced in product and README): single trending batch, no follower
counts, no revenue/brand-safety signals, 3-month window from 2020.

## Definition of "promising" — tiered segments

No single composite score (weights are arbitrary and hard to defend). Creators are
bucketed into actionable tiers; a creator can hold multiple tiers and overlaps are
badged (a repeat-trending hidden gem is the headline find).

| Tier | Rule | Rationale |
|---|---|---|
| Repeat trenders | ≥2 videos in the batch | Trending twice in 3 months isn't luck; most durable signal absent follower data |
| Hidden gems | Unverified AND median engagement rate ≥ 13% (p75) AND median views ≥ 83k (p50) | Audiences that act + real reach + not yet signed-status = undervalued targets |
| Proven reach | Creator's total views in the batch ≥ 900k (≈ per-video p90) | Mass appeal; pricier and more competition |

Engagement rate is follower-free by design — the dataset's missing follower count
becomes the methodology's rationale.

## Architecture

One Next.js app (App Router, TypeScript). No database — CSV parses into memory at
startup.

```
CSV ──> lib/data.ts (parse once, in-memory) ──> lib/analytics.ts (pure functions)
                                                      │
                              ┌───────────────────────┴──────────────────┐
                              ▼                                          ▼
                    app/page.tsx (Dashboard)              app/api/chat/route.ts (AI SDK)
                    server component, Recharts            streamText + tools → useChat UI
```

`lib/analytics.ts` is the single source of numeric truth: pure, unit-tested functions
(creator scoring, tier assignment, aggregations) consumed by BOTH the dashboard and
the chat tools, so chat answers can never disagree with the dashboard.

## Deliverable 1 — Dashboard (one screen, no scrolling)

Top to bottom:

1. One-sentence "start here" recommendation.
2. Four stat cards: videos, creators, median engagement rate, % unverified.
3. Three tier columns, each with its top ~5 creators and key stat; overlap badges.
4. Compact "what content works" strip: top hashtags and music by engagement,
   duration sweet spot.

## Deliverable 2 — Q&A chat

- Client: `useChat` from `@ai-sdk/react` (AI SDK v6). Answers stream as plain English
  with small markdown tables. No generative-UI charts (time trade-off).
- Server: `app/api/chat/route.ts` → `streamText` via **Vercel AI Gateway**.
- Tools (fixed, typed — chosen over a free-form query tool for auditability):
  - `rankCreators({ metric, tier?, verified?, minVideos?, limit })` — the workhorse
  - `creatorProfile({ name })` — one creator's videos and stats
  - `contentBreakdown({ dimension: hashtag|music|duration|date })`
  - `datasetOverview()` — scope and caveat questions

## Honesty measures

1. The model writes the English; deterministic code does the math.
   The model never receives raw rows — only small pre-computed tool results.
2. System prompt: every number must come from a tool call; state which filter
   produced it; answer "I can't know that from this data" for out-of-scope questions
   (followers, revenue, demographics).
3. Dataset caveats live in the system prompt so the model volunteers them when
   relevant.

## Deliverables & repo

- `README.md`: how to run, tier definitions + why, data-flow sketch
  (question → tool selection → analytics.ts → grounded answer), honesty notes
  written for a non-technical reader.
- Git repo committed as work progresses. Vercel deploy at the end if time allows;
  demo runs locally regardless.

## Testing

- Unit tests on `lib/analytics.ts` (engagement math, tier assignment) — the numbers
  are the product.
- Manual smoke test of chat with ~5 canned questions.

## Build order (timebox insurance)

1. Data layer + analytics + tests
2. Dashboard
3. Chat
4. README + polish (+ optional deploy)

If time runs out, the most valuable pieces exist first.

## Out of scope

Auth, persistence, multi-dataset upload, generative-UI charts in chat, follower
scraping or any external data enrichment.
