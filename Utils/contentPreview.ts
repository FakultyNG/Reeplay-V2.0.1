export type PreviewContentTypeKey = 'film' | 'tv series' | 'music video';

/** Resolve catalogue API content types to the matching preview experience. */
export function getPreviewContentTypeKey(
  contentType?: string | null,
): PreviewContentTypeKey {
  const normalized = (contentType ?? '').trim().toLowerCase();

  if (normalized.includes('series')) return 'tv series';
  if (normalized === 'video' || normalized.includes('music-video')) {
    return 'music video';
  }

  return 'film';
}
