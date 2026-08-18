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
