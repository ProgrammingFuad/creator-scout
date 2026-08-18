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

const TIER_MARK: Record<Tier, string> = { gem: '◆', repeat: '↻', reach: '★' };

function TierBoard({
  mark,
  title,
  note,
  creators,
  stat,
}: {
  mark: Tier;
  title: string;
  note: string;
  creators: CreatorStats[];
  stat: (s: CreatorStats) => string;
}) {
  return (
    <section className="px-6 first:pl-0 last:pr-0">
      <h3 className="font-display text-[22px] font-bold leading-tight">
        <span className="mr-1.5 text-accent">{TIER_MARK[mark]}</span>
        {title}
      </h3>
      <p className="mt-1 mb-3 text-[10px] uppercase leading-relaxed tracking-[0.14em] text-ink/55">
        {note}
      </p>
      <ol>
        {creators.map((s, i) => (
          <li
            key={s.author}
            className="group flex items-baseline gap-2 border-b border-ink/15 py-[7px] text-[13px] transition-colors hover:bg-ink/5"
          >
            <span className="w-5 shrink-0 font-display text-[17px] font-bold text-accent">
              {i + 1}
            </span>
            <span className="truncate font-medium">{s.author}</span>
            <span className="shrink-0 text-[10px] tracking-widest text-ink/45">
              {s.tiers.filter(t => t !== mark).map(t => TIER_MARK[t]).join(' ')}
            </span>
            <span className="ml-auto shrink-0 font-bold tabular-nums">{stat(s)}</span>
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
    rankCreators(stats, { metric: 'medianEngagementRate', tier: 'gem', minVideos: 2, limit: 1 })[0] ??
    gems[0];

  const hashtags = contentBreakdown(videos.filter(v => v.hashtag), 'hashtag').slice(0, 6);
  const durations = [...contentBreakdown(videos, 'duration')].sort(
    (a, b) => parseInt(a.key) - parseInt(b.key),
  );
  const maxDurEr = Math.max(...durations.map(d => d.medianEngagementRate));

  const figures = [
    { label: 'Videos in batch', value: overview.videos.toLocaleString() },
    { label: 'Distinct creators', value: overview.creators.toLocaleString() },
    { label: 'Median engagement', value: pct(overview.medianVideoEngagementRate) },
    {
      label: 'Unverified share',
      value: pct((overview.creators - overview.verifiedCreators) / overview.creators),
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-8 py-5">
      {/* Masthead */}
      <header
        className="rise flex items-end justify-between gap-6 border-b-2 border-t-[7px] border-ink pb-3 pt-2 [border-top-style:double]"
      >
        <h1 className="font-display text-[40px] font-black leading-none tracking-tight">
          Creator Scout
        </h1>
        <div className="flex items-end gap-5">
          <div className="text-right text-[10px] uppercase leading-relaxed tracking-[0.16em] text-ink/60">
            <p className="text-ink/85">
              Trending brief · {overview.dateRange.from} — {overview.dateRange.to}
            </p>
            <p>Every figure computed by tested code — never estimated</p>
          </div>
          <Link
            href="/chat"
            className="shrink-0 border-2 border-ink px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] transition-colors hover:bg-ink hover:text-paper"
          >
            Ask the desk →
          </Link>
        </div>
      </header>

      {/* Lede */}
      {headline ? (
        <div
          className="rise flex items-baseline justify-between gap-8 border-b border-ink/25 py-4"
          style={{ animationDelay: '0.07s' }}
        >
          <p className="font-display text-[25px] leading-snug">
            Start with{' '}
            <span className="font-bold text-accent underline decoration-2 underline-offset-4">
              {headline.author}
            </span>
            {' '}— unverified, trended {headline.videoCount}× this quarter, holding{' '}
            <span className="font-bold">{pct(headline.medianEngagementRate)}</span> median
            engagement on {fmt(headline.medianViews)} median views.
          </p>
          <p className="hidden shrink-0 -rotate-2 border-2 border-accent px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-accent md:block">
            The pick
          </p>
        </div>
      ) : null}

      {/* Figures strip */}
      <div
        className="rise grid grid-cols-4 divide-x divide-ink/20 border-b border-ink/25"
        style={{ animationDelay: '0.14s' }}
      >
        {figures.map(f => (
          <div key={f.label} className="px-5 py-3 first:pl-0 last:pr-0">
            <p className="font-display text-[30px] font-semibold leading-none tabular-nums">
              {f.value}
            </p>
            <p className="mt-1.5 text-[10px] uppercase tracking-[0.16em] text-ink/55">
              {f.label}
            </p>
          </div>
        ))}
      </div>

      {/* The board */}
      <div className="rise pt-4" style={{ animationDelay: '0.21s' }}>
        <div className="mb-1 flex items-center gap-3">
          <span className="h-px flex-1 bg-ink/25" />
          <h2 className="text-[11px] font-bold uppercase tracking-[0.3em]">
            The board — where to focus
          </h2>
          <span className="h-px flex-1 bg-ink/25" />
        </div>
        <div className="grid grid-cols-3 divide-x divide-ink/20 pt-2">
          <TierBoard
            mark="gem"
            title="Hidden gems"
            note="Unverified · ≥13% median engagement · ≥83k median views — the signing shortlist"
            creators={gems}
            stat={s => pct(s.medianEngagementRate)}
          />
          <TierBoard
            mark="repeat"
            title="Repeat trenders"
            note="2+ videos in this batch — trending twice in three months isn't luck"
            creators={repeat}
            stat={s => `${s.videoCount}×`}
          />
          <TierBoard
            mark="reach"
            title="Proven reach"
            note="900k+ total views — mass appeal, but pricier and contested"
            creators={reach}
            stat={s => fmt(s.totalViews)}
          />
        </div>
      </div>

      {/* What's working */}
      <div
        className="rise mt-4 grid grid-cols-2 divide-x divide-ink/20 border-t border-ink/25 pt-3"
        style={{ animationDelay: '0.28s' }}
      >
        <section className="pr-6">
          <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em]">
            Working hashtags
          </h2>
          <ul>
            {hashtags.map(h => (
              <li
                key={h.key}
                className="flex items-baseline justify-between border-b border-ink/10 py-[5px] text-[12px]"
              >
                <span className="font-medium">#{h.key}</span>
                <span className="tabular-nums text-ink/55">
                  {h.videos} videos · {pct(h.medianEngagementRate)} median
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="pl-6">
          <h2 className="mb-2 text-[11px] font-bold uppercase tracking-[0.3em]">
            Engagement by length
          </h2>
          <ul className="space-y-[7px] pt-1">
            {durations.map(d => (
              <li key={d.key} className="flex items-center gap-3 text-[12px]">
                <span className="w-12 shrink-0 text-ink/55">{d.key}</span>
                <div className="h-[11px] flex-1 bg-ink/10">
                  <div
                    className={
                      d.medianEngagementRate === maxDurEr ? 'h-full bg-accent' : 'h-full bg-ink'
                    }
                    style={{ width: `${(d.medianEngagementRate / maxDurEr) * 100}%` }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right font-bold tabular-nums">
                  {pct(d.medianEngagementRate)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Colophon */}
      <footer
        className="rise mt-4 flex items-baseline justify-between border-t-2 border-ink pt-2 text-[9px] uppercase tracking-[0.18em] text-ink/50"
        style={{ animationDelay: '0.35s' }}
      >
        <p>Source: public TikTok trending export · {overview.videos} videos · single batch, not channel history</p>
        <p>◆ gem · ↻ repeat · ★ reach — interrogate any figure at /chat</p>
      </footer>
    </main>
  );
}
