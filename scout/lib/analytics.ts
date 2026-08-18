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
