export const TAB_BAR_HIDE_DELAY_MS = 2500;

export const shouldShowVerticalPoster = ({
  hasTrailer,
  trailerFailed,
  trailerReady,
}: {
  hasTrailer: boolean;
  trailerFailed: boolean;
  trailerReady: boolean;
}) => !hasTrailer || trailerFailed || !trailerReady;
