export const TAB_BAR_HIDE_DELAY_MS = 2500;

export const getVerticalPreviewSource = ({
  trailer,
  video,
  isFree,
}: {
  trailer?: string | null;
  video?: string | null;
  isFree: boolean;
}) => trailer?.trim() || (isFree ? video?.trim() || '' : '');

export const shouldShowVerticalPoster = ({
  hasTrailer,
  trailerFailed,
  trailerReady,
}: {
  hasTrailer: boolean;
  trailerFailed: boolean;
  trailerReady: boolean;
}) => !hasTrailer || trailerFailed || !trailerReady;
