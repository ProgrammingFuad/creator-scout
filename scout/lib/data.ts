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
    // booleans arrive as Python-style 'True'/'False' strings in this export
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
