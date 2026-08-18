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
        .describe(
          'repeat = 2+ videos; gem = unverified high-engagement with real reach; reach = top-decile views',
        ),
      verified: z.boolean().optional(),
      minVideos: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe('Use 2 to exclude one-hit creators on rate metrics'),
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
    description:
      'Full detail on one creator by name: stats, tiers, and their videos in this batch.',
    inputSchema: z.object({
      name: z.string().describe('Creator/author name, e.g. "joeysofo"'),
    }),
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
