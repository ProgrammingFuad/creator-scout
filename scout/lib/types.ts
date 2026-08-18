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
