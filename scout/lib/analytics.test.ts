import { describe, expect, it } from 'vitest';
import {
  computeCreatorStats,
  contentBreakdown,
  creatorProfile,
  datasetOverview,
  engagementRate,
  median,
  rankCreators,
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
    expect(
      rankCreators(s, { metric: 'totalViews', verified: false }).map(x => x.author),
    ).toEqual(['u']);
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
