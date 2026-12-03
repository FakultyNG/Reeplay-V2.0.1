import {useEffect, useRef, useState} from 'react';

/** Briefly cover the trailer after rotation without remounting/restarting playback. */
export function usePreviewExitCover(isFullscreen: boolean) {
  const [showExitCover, setShowExitCover] = useState(false);
  const wasFullscreenRef = useRef(isFullscreen);
  const exitCoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (wasFullscreenRef.current && !isFullscreen) {
      setShowExitCover(true);
      if (exitCoverTimerRef.current) {
        clearTimeout(exitCoverTimerRef.current);
      }
      exitCoverTimerRef.current = setTimeout(() => {
        setShowExitCover(false);
        exitCoverTimerRef.current = null;
      }, 500);
    }
    wasFullscreenRef.current = isFullscreen;
  }, [isFullscreen]);

  useEffect(() => {
    return () => {
      if (exitCoverTimerRef.current) {
        clearTimeout(exitCoverTimerRef.current);
      }
    };
  }, []);

  return {showExitCover, headerMountKey: 0};
}
