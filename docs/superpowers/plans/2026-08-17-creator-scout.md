# TikTok Creator Scout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app with a one-screen creator dashboard and an LLM Q&A chat whose every number comes from deterministic, tested analytics code over a 1,000-row TikTok CSV.

**Architecture:** CSV parses once into memory (`lib/data.ts`); pure functions in `lib/analytics.ts` are the single source of numeric truth, consumed by both the dashboard (server component) and the chat's AI SDK tools. The model writes the English; code does the math.

**Tech Stack:** Next.js (App Router, TS, Tailwind), AI SDK **v7** (`ai@7.x`, `@ai-sdk/react@4.x`) via Vercel AI Gateway, zod, papaparse, react-markdown + remark-gfm, vitest.

**Verified API notes (AI SDK v7 — do NOT use memorized v5/v6 APIs):**
- System prompt param is `instructions:` (renamed from `system` in v7).
- Response: `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })` — NOT `result.toUIMessageStreamResponse()`.
- `convertToModelMessages(messages)` is async — must be awaited.
- Multi-step: `stopWhen: isStepCount(n)`.
- Tools: `tool({ description, inputSchema: z.object(...), execute })`.
- Client: `useChat` from `@ai-sdk/react` returns `{ messages, sendMessage, status }`; input state is managed manually; send with `sendMessage({ text })`; render `message.parts` (types `'text'` and `'tool-<name>'`).
- Model string `'anthropic/claude-sonnet-4.6'` routes through AI Gateway by default (Gateway-recommended default; `anthropic/claude-sonnet-5` also exists on the Gateway if more capability is wanted later). Auth via OIDC (`vercel env pull`) or `AI_GATEWAY_API_KEY` in `.env.local`.

**Repo layout:** app lives in `scout/` subdirectory (repo root keeps the CSV, PDF, docs/, README.md). All `npm`/dev commands run from `scout/`.

---

## File Structure

```
scout/
  data/videos.csv          # copy of the dataset (deployable with the app)
  lib/types.ts             # Video, CreatorStats, Tier
  lib/data.ts              # loadVideos(): parse CSV once, cache in memory
  lib/analytics.ts         # ALL math: engagement, median, stats, tiers, rank, breakdowns
  lib/analytics.test.ts    # vitest unit tests (fixtures)
  lib/data.test.ts         # loader test against the real CSV
  lib/prompt.ts            # INSTRUCTIONS string for the model
  lib/tools.ts             # AI SDK tools wrapping analytics.ts
  app/page.tsx             # Deliverable 1: one-screen dashboard (server component)
  app/chat/page.tsx        # Deliverable 2: chat page shell
  app/api/chat/route.ts    # streamText + tools route handler
  components/Chat.tsx      # 'use client' useChat UI with markdown tables
README.md                  # repo root: run instructions, tiers, data flow, honesty notes
```

---

### Task 1: Scaffold app, install deps, copy dataset

**Files:**
- Create: `scout/` (via create-next-app)
- Create: `scout/data/videos.csv` (copy)
- Modify: `scout/package.json` (test script)

- [ ] **Step 1: Scaffold Next.js app**

Run from repo root:
```bash
npx create-next-app@latest scout --yes --typescript --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm
```
Expected: `scout/` created. (It will NOT git-init — parent repo already has `.git`.)

- [ ] **Step 2: Install runtime + dev deps**

```bash
cd scout && npm i ai @ai-sdk/react zod papaparse react-markdown remark-gfm && npm i -D @types/papaparse vitest
```
Expected: installs succeed; `ai` resolves to 7.x.

- [ ] **Step 3: Copy dataset into the app**

```bash
mkdir -p scout/data && cp 2026datathon_interview_data.csv scout/data/videos.csv
```

- [ ] **Step 4: Add test script**

In `scout/package.json` `"scripts"`, add:
```json
"test": "vitest run"
```

- [ ] **Step 5: Verify dev server boots**

```bash
cd scout && npm run dev &
sleep 5 && curl -s -o /dev/null -w "%{http_code}" http://localhost:3000
```
Expected: `200`. Then stop the dev server.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "chore: scaffold Next.js app with deps and dataset"
```

---

### Task 2: Types + CSV loader (TDD)

**Files:**
- Create: `scout/lib/types.ts`
- Create: `scout/lib/data.ts`
- Test: `scout/lib/data.test.ts`

- [ ] **Step 1: Write types** (no test needed — types only)

`scout/lib/types.ts`:
```ts
export interface Video {
  videoId: string;
  author: string;
  verified: boolean;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  hashtag: string; // lowercased, '' when missing
  music: string;
  musicOriginal: boolean;
  durationSec: number;
  caption: string;
  uploadDate: string; // YYYY-MM-DD
}

export type Tier = 'repeat' | 'gem' | 'reach';

export interface CreatorStats {
  author: string;
  verified: boolean;
  videoCount: number;
  totalViews: number;
  medianViews: number;
  engagementRate: number; // sum(engagements) / sum(views)
  medianEngagementRate: number; // median of per-video rates
  tiers: Tier[];
  topCaption: string;
}
```

- [ ] **Step 2: Write the failing loader test**

`scout/lib/data.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { loadVideos } from './data';

describe('loadVideos', () => {
  it('parses all 1000 rows with correctly typed fields', () => {
    const videos = loadVideos();
    expect(videos).toHaveLength(1000);
    const first = videos[0];
    expect(first.author).toBe('ninakleij');
    expect(first.views).toBe(44800);
    expect(first.likes).toBe(3710);
    expect(first.verified).toBe(false);
    expect(first.durationSec).toBe(15);
    expect(first.uploadDate).toBe('2020-12-17');
  });

  it('parses quoted captions containing commas', () => {
    const videos = loadVideos();
    const v = videos.find(v => v.author === 'sulekolik');
    expect(v?.views).toBe(8071);
    expect(v?.caption).toContain('Kendinizi');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd scout && npx vitest run lib/data.test.ts`
Expected: FAIL — cannot resolve `./data`.

- [ ] **Step 4: Implement the loader**

`scout/lib/data.ts`:
```ts
import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';
import type { Video } from './types';

let cache: Video[] | null = null;

export function loadVideos(): Video[] {
  if (cache) return cache;
  const csv = fs.readFileSync(
    path.join(process.cwd(), 'data', 'videos.csv'),
    'utf8',
  );
  const { data } = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: true,
  });
  cache = data.map(r => ({
    videoId: r.video_id ?? '',
    author: r.author_name ?? '',
    verified: r.author_verified === 'True',
    views: Number(r.views) || 0,
    likes: Number(r.likes) || 0,
    comments: Number(r.comments) || 0,
    shares: Number(r.shares) || 0,
    hashtag: (r.primary_hashtag ?? '').trim().toLowerCase(),
    music: (r.music_name ?? '').trim(),
    musicOriginal: r.music_is_original === 'True',
    durationSec: Number(r.duration_sec) || 0,
    caption: (r.caption ?? '').trim(),
    uploadDate: (r.upload_date ?? '').trim(),
  }));
  return cache;
}
```
Note: `author_verified` / `music_is_original` are Python-style `True`/`False` strings in this CSV.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd scout && npx vitest run lib/data.test.ts`
Expected: 2 passed.

- [ ] **Step 6: Commit**

```bash
git add scout/lib && git commit -m "feat: typed CSV loader with in-memory cache"
```

---

### Task 3: Analytics core — engagement, median, creator stats, tiers (TDD)

**Files:**
- Create: `scout/lib/analytics.ts`
- Test: `scout/lib/analytics.test.ts`

- [ ] **Step 1: Write the failing tests**

`scout/lib/analytics.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  computeCreatorStats,
  engagementRate,
  median,
} from './analytics';
import type { Video } from './types';

export const vid = (over: Partial<Video>): Video => ({
  videoId: 'x',
  author: 'a',
  verified: false,
  views: 100_000,
  likes: 10_000,
  comments: 500,
  shares: 500,
  hashtag: 'fyp',
  music: 'song',
  musicOriginal: false,
  durationSec: 15,
  caption: 'cap',
  uploadDate: '2020-10-01',
  ...over,
});

describe('engagementRate', () => {
  it('is (likes+comments+shares)/views', () => {
    expect(engagementRate(vid({}))).toBeCloseTo(0.11);
  });
  it('is 0 when views is 0', () => {
    expect(engagementRate(vid({ views: 0 }))).toBe(0);
  });
});

describe('median', () => {
  it('handles odd counts', () => {
    expect(median([3, 1, 2])).toBe(2);
  });
  it('averages the middle pair for even counts', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
  it('is 0 for empty input', () => {
    expect(median([])).toBe(0);
  });
});

describe('computeCreatorStats', () => {
  it('aggregates per creator with aggregate + median engagement rates', () => {
    const stats = computeCreatorStats([
      vid({ author: 'a', views: 100_000, likes: 10_000, comments: 0, shares: 0 }), // ER .10
      vid({ author: 'a', views: 100_000, likes: 20_000, comments: 0, shares: 0 }), // ER .20
      vid({ author: 'b', views: 50_000, likes: 1_000, comments: 0, shares: 0 }),
    ]);
    const a = stats.find(s => s.author === 'a')!;
    expect(a.videoCount).toBe(2);
    expect(a.totalViews).toBe(200_000);
    expect(a.engagementRate).toBeCloseTo(0.15);
    expect(a.medianEngagementRate).toBeCloseTo(0.15);
    expect(stats).toHaveLength(2);
  });

  it('assigns repeat tier at 2+ videos', () => {
    const stats = computeCreatorStats([vid({ author: 'a' }), vid({ author: 'a' })]);
    expect(stats[0].tiers).toContain('repeat');
  });

  it('assigns gem tier only to unverified creators clearing both thresholds', () => {
    const gem = computeCreatorStats([
      vid({ author: 'g', views: 90_000, likes: 13_000, comments: 0, shares: 0 }), // ER ≈ .144
    ])[0];
    expect(gem.tiers).toContain('gem');

    const verified = computeCreatorStats([
      vid({ author: 'v', verified: true, views: 90_000, likes: 13_000, comments: 0, shares: 0 }),
    ])[0];
    expect(verified.tiers).not.toContain('gem');

    const lowViews = computeCreatorStats([
      vid({ author: 'l', views: 10_000, likes: 5_000, comments: 0, shares: 0 }),
    ])[0];
    expect(lowViews.tiers).not.toContain('gem');
  });

  it('assigns reach tier at 900k+ total views', () => {
    const stats = computeCreatorStats([vid({ author: 'r', views: 950_000 })]);
    expect(stats[0].tiers).toContain('reach');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd scout && npx vitest run lib/analytics.test.ts`
Expected: FAIL — cannot resolve `./analytics`.

- [ ] **Step 3: Implement analytics core**

`scout/lib/analytics.ts`:
```ts
import type { CreatorStats, Tier, Video } from './types';

// Thresholds grounded in this dataset's distribution (see design spec):
// per-video ER p75 ≈ 13.3%, views p50 ≈ 83k, views p90 ≈ 888k.
export const REPEAT_MIN_VIDEOS = 2;
export const GEM_MIN_MEDIAN_ER = 0.13;
export const GEM_MIN_MEDIAN_VIEWS = 83_000;
export const REACH_MIN_TOTAL_VIEWS = 900_000;

export function engagementRate(v: Video): number {
  return v.views > 0 ? (v.likes + v.comments + v.shares) / v.views : 0;
}

export function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function tiersFor(s: Omit<CreatorStats, 'tiers'>): Tier[] {
  const tiers: Tier[] = [];
  if (s.videoCount >= REPEAT_MIN_VIDEOS) tiers.push('repeat');
  if (
    !s.verified &&
    s.medianEngagementRate >= GEM_MIN_MEDIAN_ER &&
    s.medianViews >= GEM_MIN_MEDIAN_VIEWS
  )
    tiers.push('gem');
  if (s.totalViews >= REACH_MIN_TOTAL_VIEWS) tiers.push('reach');
  return tiers;
}

export function computeCreatorStats(videos: Video[]): CreatorStats[] {
  const byAuthor = new Map<string, Video[]>();
  for (const v of videos) {
    const list = byAuthor.get(v.author) ?? [];
    list.push(v);
    byAuthor.set(v.author, list);
  }
  return [...byAuthor.entries()].map(([author, vids]) => {
    const totalViews = vids.reduce((n, v) => n + v.views, 0);
    const totalEng = vids.reduce(
      (n, v) => n + v.likes + v.comments + v.shares,
      0,
    );
    const base = {
      author,
      verified: vids.some(v => v.verified),
      videoCount: vids.length,
      totalViews,
      medianViews: median(vids.map(v => v.views)),
      engagementRate: totalViews > 0 ? totalEng / totalViews : 0,
      medianEngagementRate: median(vids.map(engagementRate)),
      topCaption: [...vids].sort((a, b) => b.views - a.views)[0].caption,
    };
    return { ...base, tiers: tiersFor(base) };
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd scout && npx vitest run lib/analytics.test.ts`
Expected: 8 passed.

- [ ] **Step 5: Commit**

```bash
git add scout/lib && git commit -m "feat: creator stats, engagement math, and tier assignment"
```

---

### Task 4: Analytics queries — rank, profile, breakdown, overview (TDD)

**Files:**
- Modify: `scout/lib/analytics.ts` (append)
- Test: `scout/lib/analytics.test.ts` (append)

- [ ] **Step 1: Append failing tests**

Append to `scout/lib/analytics.test.ts` (add `rankCreators, creatorProfile, contentBreakdown, datasetOverview` to the import from `./analytics`):
```ts
describe('rankCreators', () => {
  const stats = computeCreatorStats([
    vid({ author: 'big', views: 1_000_000, likes: 50_000 }),
    vid({ author: 'engaged', views: 100_000, likes: 25_000 }),
    vid({ author: 'engaged', views: 100_000, likes: 25_000 }),
    vid({ author: 'small', views: 10_000, likes: 5_000 }),
  ]);

  it('sorts by the requested metric descending', () => {
    const byViews = rankCreators(stats, { metric: 'totalViews' });
    expect(byViews[0].author).toBe('big');
  });

  it('filters by tier and minVideos and applies limit', () => {
    const repeat = rankCreators(stats, { metric: 'videoCount', tier: 'repeat' });
    expect(repeat.map(s => s.author)).toEqual(['engaged']);
    const limited = rankCreators(stats, { metric: 'totalViews', limit: 2 });
    expect(limited).toHaveLength(2);
    const min2 = rankCreators(stats, { metric: 'medianEngagementRate', minVideos: 2 });
    expect(min2.map(s => s.author)).toEqual(['engaged']);
  });

  it('filters by verified status', () => {
    const s = computeCreatorStats([
      vid({ author: 'v', verified: true }),
      vid({ author: 'u' }),
    ]);
    expect(rankCreators(s, { metric: 'totalViews', verified: false }).map(x => x.author)).toEqual(['u']);
  });
});

describe('creatorProfile', () => {
  const videos = [vid({ author: 'Star', views: 100_000 }), vid({ author: 'Star', views: 50_000 })];

  it('matches case-insensitively and lists videos by views desc', () => {
    const p = creatorProfile(videos, 'star')!;
    expect(p.videoCount).toBe(2);
    expect(p.videos[0].views).toBe(100_000);
  });

  it('returns null for unknown creators', () => {
    expect(creatorProfile(videos, 'nobody')).toBeNull();
  });
});

describe('contentBreakdown', () => {
  it('groups durations into buckets', () => {
    const rows = contentBreakdown(
      [vid({ durationSec: 8 }), vid({ durationSec: 14 }), vid({ durationSec: 14 })],
      'duration',
    );
    expect(rows[0].key).toBe('11-15s');
    expect(rows[0].videos).toBe(2);
  });

  it('groups by hashtag with median engagement', () => {
    const rows = contentBreakdown(
      [vid({ hashtag: 'dance' }), vid({ hashtag: 'dance' }), vid({ hashtag: 'food' })],
      'hashtag',
    );
    expect(rows[0].key).toBe('dance');
    expect(rows[0].medianEngagementRate).toBeCloseTo(0.11);
  });
});

describe('datasetOverview', () => {
  it('counts tiers and reports the date range', () => {
    const o = datasetOverview([
      vid({ author: 'a', uploadDate: '2020-09-22' }),
      vid({ author: 'a', uploadDate: '2020-12-21' }),
    ]);
    expect(o.videos).toBe(2);
    expect(o.creators).toBe(1);
    expect(o.repeatTrenders).toBe(1);
    expect(o.dateRange).toEqual({ from: '2020-09-22', to: '2020-12-21' });
    expect(o.caveats.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run tests to verify new ones fail**

Run: `cd scout && npx vitest run lib/analytics.test.ts`
Expected: FAIL — `rankCreators` is not exported.

- [ ] **Step 3: Append implementations**

Append to `scout/lib/analytics.ts`:
```ts
export type RankMetric =
  | 'engagementRate'
  | 'medianEngagementRate'
  | 'totalViews'
  | 'videoCount';

export interface RankOptions {
  metric: RankMetric;
  tier?: Tier;
  verified?: boolean;
  minVideos?: number;
  limit?: number;
}

export function rankCreators(
  stats: CreatorStats[],
  opts: RankOptions,
): CreatorStats[] {
  const { metric, tier, verified, minVideos = 1, limit = 10 } = opts;
  return stats
    .filter(s => s.videoCount >= minVideos)
    .filter(s => (tier ? s.tiers.includes(tier) : true))
    .filter(s => (verified === undefined ? true : s.verified === verified))
    .sort((a, b) => b[metric] - a[metric])
    .slice(0, limit);
}

export function creatorProfile(videos: Video[], name: string) {
  const needle = name.trim().toLowerCase();
  const vids = videos.filter(v => v.author.toLowerCase() === needle);
  if (vids.length === 0) return null;
  const stats = computeCreatorStats(vids)[0];
  return {
    ...stats,
    videos: [...vids]
      .sort((a, b) => b.views - a.views)
      .map(v => ({
        caption: v.caption.slice(0, 80),
        views: v.views,
        engagementRate: engagementRate(v),
        hashtag: v.hashtag,
        uploadDate: v.uploadDate,
      })),
  };
}

export type BreakdownDimension = 'hashtag' | 'music' | 'duration' | 'month';

export interface BreakdownRow {
  key: string;
  videos: number;
  medianEngagementRate: number;
  totalViews: number;
}

export function contentBreakdown(
  videos: Video[],
  dimension: BreakdownDimension,
): BreakdownRow[] {
  const keyFor = (v: Video): string => {
    switch (dimension) {
      case 'hashtag':
        return v.hashtag || '(none)';
      case 'music':
        return v.music || '(none)';
      case 'duration':
        if (v.durationSec <= 10) return '0-10s';
        if (v.durationSec <= 15) return '11-15s';
        if (v.durationSec <= 30) return '16-30s';
        if (v.durationSec <= 60) return '31-60s';
        return '60s+';
      case 'month':
        return v.uploadDate.slice(0, 7) || '(none)';
    }
  };
  const groups = new Map<string, Video[]>();
  for (const v of videos) {
    const k = keyFor(v);
    const list = groups.get(k) ?? [];
    list.push(v);
    groups.set(k, list);
  }
  return [...groups.entries()]
    .map(([key, vids]) => ({
      key,
      videos: vids.length,
      medianEngagementRate: median(vids.map(engagementRate)),
      totalViews: vids.reduce((n, v) => n + v.views, 0),
    }))
    .sort((a, b) => b.videos - a.videos)
    .slice(0, 12);
}

export function datasetOverview(videos: Video[]) {
  const stats = computeCreatorStats(videos);
  const dates = videos.map(v => v.uploadDate).filter(Boolean).sort();
  return {
    videos: videos.length,
    creators: stats.length,
    verifiedCreators: stats.filter(s => s.verified).length,
    repeatTrenders: stats.filter(s => s.tiers.includes('repeat')).length,
    hiddenGems: stats.filter(s => s.tiers.includes('gem')).length,
    provenReach: stats.filter(s => s.tiers.includes('reach')).length,
    medianVideoViews: median(videos.map(v => v.views)),
    medianVideoEngagementRate: median(videos.map(engagementRate)),
    dateRange: { from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' },
    caveats: [
      'Single batch of ~1,000 trending videos (Sep-Dec 2020), not full channel history.',
      'No follower counts: reach = views; engagement rate = (likes+comments+shares)/views.',
      'No revenue, demographics, or brand-safety data.',
    ],
  };
}
```

- [ ] **Step 4: Run the full suite**

Run: `cd scout && npm test`
Expected: all tests pass (data + analytics, ~17 tests).

- [ ] **Step 5: Commit**

```bash
git add scout/lib && git commit -m "feat: rank, profile, breakdown, and overview queries"
```

---

### Task 5: Dashboard page (Deliverable 1)

**Files:**
- Modify: `scout/app/page.tsx` (replace entirely)
- Modify: `scout/app/layout.tsx` (metadata)
- Modify: `scout/app/globals.css` (replace with plain Tailwind import)

- [ ] **Step 1: Simplify globals and metadata**

Replace `scout/app/globals.css` content with:
```css
@import 'tailwindcss';
```

In `scout/app/layout.tsx`, change the exported metadata to:
```ts
export const metadata: Metadata = {
  title: 'Creator Scout',
  description: 'Which creators and content look most promising?',
};
```
Leave the rest of the default layout as-is.

- [ ] **Step 2: Replace the page with the dashboard**

`scout/app/page.tsx`:
```tsx
import Link from 'next/link';
import {
  computeCreatorStats,
  contentBreakdown,
  datasetOverview,
  rankCreators,
} from '@/lib/analytics';
import { loadVideos } from '@/lib/data';
import type { CreatorStats, Tier } from '@/lib/types';

const fmt = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)}M`
    : n >= 1_000
      ? `${Math.round(n / 1_000)}k`
      : `${n}`;
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

const TIER_BADGE: Record<Tier, string> = { repeat: '🔁', gem: '💎', reach: '🏆' };

function TierColumn({
  icon,
  title,
  subtitle,
  creators,
  stat,
}: {
  icon: string;
  title: string;
  subtitle: string;
  creators: CreatorStats[];
  stat: (s: CreatorStats) => string;
}) {
  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4">
      <h2 className="text-sm font-semibold">
        {icon} {title}
      </h2>
      <p className="mt-0.5 mb-3 text-xs text-zinc-500">{subtitle}</p>
      <ol className="space-y-2">
        {creators.map((s, i) => (
          <li key={s.author} className="flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate">
              <span className="mr-1.5 text-xs text-zinc-400">{i + 1}</span>
              {s.author}
              <span className="ml-1 text-xs">
                {s.tiers.filter(t => TIER_BADGE[t] !== icon).map(t => TIER_BADGE[t]).join('')}
              </span>
            </span>
            <span className="shrink-0 font-medium tabular-nums">{stat(s)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Dashboard() {
  const videos = loadVideos();
  const stats = computeCreatorStats(videos);
  const overview = datasetOverview(videos);

  const repeat = rankCreators(stats, { metric: 'videoCount', tier: 'repeat', limit: 5 });
  const gems = rankCreators(stats, { metric: 'medianEngagementRate', tier: 'gem', limit: 5 });
  const reach = rankCreators(stats, { metric: 'totalViews', tier: 'reach', limit: 5 });
  const headline =
    rankCreators(stats, { metric: 'medianEngagementRate', tier: 'gem', minVideos: 2, limit: 1 })[0] ?? gems[0];

  const hashtags = contentBreakdown(videos.filter(v => v.hashtag), 'hashtag').slice(0, 6);
  const durations = contentBreakdown(videos, 'duration');
  const maxDurEr = Math.max(...durations.map(d => d.medianEngagementRate));

  const cards = [
    { label: 'Trending videos', value: `${overview.videos}` },
    { label: 'Distinct creators', value: `${overview.creators}` },
    { label: 'Median engagement rate', value: pct(overview.medianVideoEngagementRate) },
    {
      label: 'Unverified creators',
      value: pct((overview.creators - overview.verifiedCreators) / overview.creators),
    },
  ];

  return (
    <main className="mx-auto max-w-5xl bg-zinc-50 p-6 text-zinc-900">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Creator Scout</h1>
          <p className="text-sm text-zinc-500">
            {overview.videos} trending TikToks · {overview.dateRange.from} → {overview.dateRange.to}
          </p>
        </div>
        <Link
          href="/chat"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white hover:bg-zinc-700"
        >
          Ask a question →
        </Link>
      </header>

      {headline && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
          <span className="font-semibold">Start here:</span> {headline.author} — unverified,{' '}
          {headline.videoCount} trending video{headline.videoCount > 1 ? 's' : ''} in this batch,{' '}
          {pct(headline.medianEngagementRate)} median engagement on {fmt(headline.medianViews)} median
          views. The 💎 column is your signing shortlist; 🔁 marks repeat trenders.
        </p>
      )}

      <div className="mb-4 grid grid-cols-4 gap-3">
        {cards.map(c => (
          <div key={c.label} className="rounded-xl border border-zinc-200 bg-white p-3">
            <p className="text-lg font-bold tabular-nums">{c.value}</p>
            <p className="text-xs text-zinc-500">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <TierColumn
          icon="💎"
          title="Hidden gems"
          subtitle="Unverified · ≥13% median engagement · ≥83k median views — undervalued targets"
          creators={gems}
          stat={s => pct(s.medianEngagementRate)}
        />
        <TierColumn
          icon="🔁"
          title="Repeat trenders"
          subtitle="2+ videos in this batch — trending twice in 3 months isn't luck"
          creators={repeat}
          stat={s => `${s.videoCount}×`}
        />
        <TierColumn
          icon="🏆"
          title="Proven reach"
          subtitle="900k+ total views — mass appeal, but pricier to sign"
          creators={reach}
          stat={s => fmt(s.totalViews)}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold">Top hashtags</h2>
          <ul className="space-y-1.5">
            {hashtags.map(h => (
              <li key={h.key} className="flex justify-between text-sm">
                <span>#{h.key}</span>
                <span className="tabular-nums text-zinc-500">
                  {h.videos} videos · {pct(h.medianEngagementRate)} median eng.
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="mb-2 text-sm font-semibold">Engagement by video length</h2>
          <ul className="space-y-1.5">
            {durations.map(d => (
              <li key={d.key} className="flex items-center gap-2 text-sm">
                <span className="w-14 shrink-0 text-zinc-500">{d.key}</span>
                <div className="h-3 flex-1 rounded bg-zinc-100">
                  <div
                    className="h-3 rounded bg-zinc-800"
                    style={{ width: `${(d.medianEngagementRate / maxDurEr) * 100}%` }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right tabular-nums text-zinc-500">
                  {pct(d.medianEngagementRate)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
```

- [ ] **Step 3: Verify visually**

Run: `cd scout && npm run dev`, open http://localhost:3000.
Expected: headline callout, 4 stat cards, 3 tier columns with real creator names, hashtag list, and duration bars — all on one screen with no scrolling at laptop size. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add scout/app && git commit -m "feat: one-screen creator dashboard"
```

---

### Task 6: Gateway key, chat tools, and API route (Deliverable 2 backend)

**Files:**
- Create: `scout/.env.local` (NOT committed — already gitignored)
- Create: `scout/lib/prompt.ts`
- Create: `scout/lib/tools.ts`
- Create: `scout/app/api/chat/route.ts`

- [ ] **Step 1: Set up AI Gateway auth** ⚠️ needs the user

Preferred (OIDC — no manual key, ~24h token, auto-refreshed on Vercel): the user runs interactively:
```
! cd scout && vercel link        # create/select a Vercel project
! cd scout && vercel env pull .env.local   # provisions VERCEL_OIDC_TOKEN
```
(AI Gateway must be enabled for the project in the Vercel dashboard.)

Fallback (manual key — works without linking): user creates a key at Vercel dashboard → AI Gateway → API Keys, then:
```bash
printf 'AI_GATEWAY_API_KEY=%s\n' '<key>' > scout/.env.local
```
This is the only step requiring user input.

- [ ] **Step 2: Write the model instructions**

`scout/lib/prompt.ts`:
```ts
export const INSTRUCTIONS = `You are Creator Scout, a data assistant for the Head of Creator Partnerships at a talent agency. You answer questions about ONE dataset: ~1,000 trending TikTok videos (Sep-Dec 2020, ~800 distinct creators).

Hard rules:
- Every number you state MUST come from a tool result in this conversation. Never estimate, extrapolate, or compute numbers yourself.
- If a question cannot be answered from this dataset (follower counts, revenue, audience demographics, anything outside Sep-Dec 2020), say plainly "I can't know that from this data", explain what's missing, and offer the closest answerable question.
- After answering, note in one short parenthetical which data produced it, e.g. "(ranked all creators by median engagement rate, min 2 videos)".
- When ranking by an engagement-rate metric, default to minVideos: 2 to avoid one-hit wonders, and say you did so.
- Mention caveats when they matter: this is a single batch of trending videos, not full channel history.

Definitions (already computed by the tools — never recompute):
- Engagement rate = (likes + comments + shares) / views. Deliberately follower-free.
- Tiers: repeat = 2+ videos in this batch; gem = unverified + median engagement >= 13% + median views >= 83k; reach = 900k+ total views (top decile).

Style: plain English for a busy non-technical executive. Short paragraphs. Use a compact markdown table for any list of 3+ creators or categories. Percentages with 1 decimal (e.g. 13.3%). Round big numbers (1.2M, 83k).`;
```

- [ ] **Step 3: Write the tools**

`scout/lib/tools.ts`:
```ts
import { tool } from 'ai';
import { z } from 'zod';
import {
  computeCreatorStats,
  contentBreakdown,
  creatorProfile,
  datasetOverview,
  rankCreators,
} from './analytics';
import { loadVideos } from './data';

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

export const chatTools = {
  rankCreators: tool({
    description:
      'Rank creators by a metric, optionally filtered by tier or verified status. Use for any "top / best / most promising" creator question.',
    inputSchema: z.object({
      metric: z
        .enum(['engagementRate', 'medianEngagementRate', 'totalViews', 'videoCount'])
        .describe(
          'engagementRate = total engagements/total views; medianEngagementRate = median of per-video rates (robust); totalViews = reach; videoCount = times trending',
        ),
      tier: z
        .enum(['repeat', 'gem', 'reach'])
        .optional()
        .describe('repeat = 2+ videos; gem = unverified high-engagement with real reach; reach = top-decile views'),
      verified: z.boolean().optional(),
      minVideos: z.number().int().min(1).optional().describe('Use 2 to exclude one-hit creators on rate metrics'),
      limit: z.number().int().min(1).max(25).optional(),
    }),
    execute: async input => {
      const stats = computeCreatorStats(loadVideos());
      return rankCreators(stats, { limit: 10, ...input }).map(s => ({
        creator: s.author,
        verified: s.verified,
        videos: s.videoCount,
        totalViews: s.totalViews,
        engagementRate: pct(s.engagementRate),
        medianEngagementRate: pct(s.medianEngagementRate),
        tiers: s.tiers,
      }));
    },
  }),

  creatorProfile: tool({
    description: 'Full detail on one creator by name: stats, tiers, and their videos in this batch.',
    inputSchema: z.object({ name: z.string().describe('Creator/author name, e.g. "joeysofo"') }),
    execute: async ({ name }) => {
      const profile = creatorProfile(loadVideos(), name);
      if (!profile) return { error: `No creator named "${name}" in this dataset.` };
      return {
        creator: profile.author,
        verified: profile.verified,
        videos: profile.videoCount,
        totalViews: profile.totalViews,
        medianEngagementRate: pct(profile.medianEngagementRate),
        tiers: profile.tiers,
        videoList: profile.videos.map(v => ({
          ...v,
          engagementRate: pct(v.engagementRate),
        })),
      };
    },
  }),

  contentBreakdown: tool({
    description:
      'Aggregate videos by hashtag, music, duration bucket, or month — for "what content works" questions.',
    inputSchema: z.object({
      dimension: z.enum(['hashtag', 'music', 'duration', 'month']),
    }),
    execute: async ({ dimension }) =>
      contentBreakdown(loadVideos(), dimension).map(r => ({
        ...r,
        medianEngagementRate: pct(r.medianEngagementRate),
      })),
  }),

  datasetOverview: tool({
    description:
      'Dataset scope: counts, tier sizes, medians, date range, and known caveats. Use for "what is this data / how many / what are the limits" questions.',
    inputSchema: z.object({}),
    execute: async () => datasetOverview(loadVideos()),
  }),
};
```

- [ ] **Step 4: Write the route handler**

`scout/app/api/chat/route.ts`:
```ts
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  UIMessage,
} from 'ai';
import { INSTRUCTIONS } from '@/lib/prompt';
import { chatTools } from '@/lib/tools';

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    model: 'anthropic/claude-sonnet-4.6',
    instructions: INSTRUCTIONS,
    messages: await convertToModelMessages(messages),
    stopWhen: isStepCount(4),
    tools: chatTools,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
```

- [ ] **Step 5: Verify with curl**

Start dev server (`cd scout && npm run dev`), then:
```bash
curl -s -X POST http://localhost:3000/api/chat \
  -H 'Content-Type: application/json' \
  -d '{"messages":[{"id":"1","role":"user","parts":[{"type":"text","text":"Which creators get the most engagement?"}]}]}' | head -c 1200
```
Expected: a UI-message event stream containing a `tool-rankCreators` invocation and streamed text with real creator names. If it errors, check `.env.local` and the terminal running `npm run dev`.

- [ ] **Step 6: Typecheck and commit**

```bash
cd scout && npx tsc --noEmit
git add scout/lib scout/app/api && git commit -m "feat: tool-grounded chat API via AI Gateway"
```

---

### Task 7: Chat UI (Deliverable 2 frontend)

**Files:**
- Create: `scout/components/Chat.tsx`
- Create: `scout/app/chat/page.tsx`

- [ ] **Step 1: Write the chat component**

`scout/components/Chat.tsx`:
```tsx
'use client';

import { useChat } from '@ai-sdk/react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export default function Chat() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status } = useChat();

  return (
    <div className="mx-auto flex h-[calc(100vh-53px)] w-full max-w-3xl flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <p className="mt-16 text-center text-sm text-zinc-500">
            Ask anything about the 1,000 trending videos —<br />
            e.g. “Which creators get the most engagement?”
          </p>
        )}
        {messages.map(message => (
          <div key={message.id} className={message.role === 'user' ? 'text-right' : ''}>
            <div
              className={`inline-block max-w-[85%] rounded-lg px-3 py-2 text-left text-sm ${
                message.role === 'user' ? 'bg-zinc-900 text-white' : 'bg-zinc-100'
              }`}
            >
              {message.parts.map((part, i) => {
                if (part.type === 'text') {
                  return (
                    <div
                      key={`${message.id}-${i}`}
                      className="leading-relaxed [&_table]:my-2 [&_table]:w-full [&_td]:py-0.5 [&_td]:pr-4 [&_th]:border-b [&_th]:border-zinc-300 [&_th]:py-1 [&_th]:pr-4 [&_th]:text-left"
                    >
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
                    </div>
                  );
                }
                if (part.type.startsWith('tool-')) {
                  return (
                    <p key={`${message.id}-${i}`} className="my-1 text-xs text-zinc-500">
                      🔍 checked the data: {part.type.replace('tool-', '')}
                    </p>
                  );
                }
                return null;
              })}
            </div>
          </div>
        ))}
        {status !== 'ready' && messages.length > 0 && (
          <p className="text-xs text-zinc-400">Thinking…</p>
        )}
      </div>
      <form
        className="flex gap-2 border-t border-zinc-200 p-4"
        onSubmit={e => {
          e.preventDefault();
          if (!input.trim() || status !== 'ready') return;
          sendMessage({ text: input });
          setInput('');
        }}
      >
        <input
          className="flex-1 rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          value={input}
          placeholder="Which creators get the most engagement?"
          onChange={e => setInput(e.currentTarget.value)}
        />
        <button
          type="submit"
          disabled={status !== 'ready'}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          Ask
        </button>
      </form>
    </div>
  );
}
```

- [ ] **Step 2: Write the chat page**

`scout/app/chat/page.tsx`:
```tsx
import Link from 'next/link';
import Chat from '@/components/Chat';

export default function ChatPage() {
  return (
    <main>
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
        <h1 className="text-sm font-semibold">Creator Scout — Q&A</h1>
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900">
          ← Dashboard
        </Link>
      </header>
      <Chat />
    </main>
  );
}
```

- [ ] **Step 3: Manual smoke test (5 canned questions)**

Run dev server, open http://localhost:3000/chat, and verify each:
1. "Which creators get the most engagement?" → table of creators, tool chip shown, "(min 2 videos)"-style provenance note.
2. "Who are the hidden gems?" → gem-tier table matching the dashboard's 💎 column.
3. "Tell me about timmytimmadome" → profile with 28 videos.
4. "What hashtags perform best?" → contentBreakdown table.
5. "How many followers does the top creator have?" → refusal: can't know from this data.
Expected: answers stream, numbers match the dashboard, refusal behaves.

- [ ] **Step 4: Typecheck and commit**

```bash
cd scout && npx tsc --noEmit
git add scout/components scout/app/chat && git commit -m "feat: chat UI with markdown tables and tool transparency chips"
```

---

### Task 8: README (root)

**Files:**
- Create: `README.md` (repo root)

- [ ] **Step 1: Write the README**

`README.md`:
```markdown
# Creator Scout

**Which creators and content look most promising?** — answered two ways from ~1,000
trending TikToks: a one-screen dashboard, and a plain-English Q&A chat whose every
number comes from tested code, not the language model.

## Run it

```bash
cd scout
npm install
echo 'AI_GATEWAY_API_KEY=<your Vercel AI Gateway key>' > .env.local
npm run dev        # dashboard at localhost:3000, chat at /chat
npm test           # unit tests for all the math
```

## What "promising" means here

There are no follower counts in this data, so reach = views and the engagement rate
((likes + comments + shares) / views) is deliberately follower-free. Rather than one
arbitrary weighted score, creators are bucketed into tiers a partnerships team can act on
(thresholds come from this dataset's own distribution):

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
  functions. The same functions power the dashboard, so chat and dashboard can't disagree.
- **Out-of-scope questions get a refusal, not a guess.** Ask about follower counts or
  revenue and it says "I can't know that from this data."
- **Provenance is visible.** Each answer shows which check it ran (🔍 chips) and notes
  the filter used, e.g. "(ranked by median engagement rate, min 2 videos)".

## Known limits

Single batch of trending videos (Sep–Dec 2020), not full channel history; no follower,
revenue, demographic, or brand-safety data. Good for *where to look first*, not final
signing decisions.
```

- [ ] **Step 2: Commit**

```bash
git add README.md && git commit -m "docs: README with tiers, data flow, and honesty notes"
```

---

### Task 9 (optional, if time allows): Deploy to Vercel

**Files:** none (platform config)

- [ ] **Step 1: Link and deploy** (user runs interactive parts)

The user runs (interactive): `! cd scout && vercel link` — create a new project, root = `scout`.
Then:
```bash
cd scout && vercel env add AI_GATEWAY_API_KEY production
cd scout && vercel --prod
```
Expected: production URL serving the dashboard; chat works (env var present).

- [ ] **Step 2: Smoke the deployed URL**

Open `<production-url>` and `<production-url>/chat`; ask one question.
Expected: same behavior as local.

---

## Self-review notes

- **Spec coverage:** tiers (Task 3), dashboard incl. stat cards/tier columns/content strip/start-here (Task 5), tool-grounded chat (Tasks 6–7), honesty measures (prompt Task 6, chips Task 7, README Task 8), tests (Tasks 2–4), build order matches spec's timebox insurance. Deviation from spec: no Recharts — CSS bars deliver the "content strip" with fewer client deps and less demo risk.
- **Type consistency:** `computeCreatorStats` / `tiersFor` / `rankCreators` / `creatorProfile` / `contentBreakdown` / `datasetOverview` / `chatTools` / `INSTRUCTIONS` / `loadVideos` names match across tasks; duration buckets identical in Task 4 impl and tests; `month` dimension replaces spec's `date` (clearer).
- **Blocking dependency:** Task 6 Step 1 needs the user (OIDC link or Gateway key) — everything before it proceeds without input.
- **Considered deviations:** react-markdown instead of AI Elements (avoids a component-kit dependency for one chat pane); `claude-sonnet-4.6` over `claude-sonnet-5` (Gateway-recommended default, validator-clean, demo-safe). Plugin validator "model slug" errors on lines with ISO dates (`2020-12-17`) are regex false positives — no model slugs on those lines.
