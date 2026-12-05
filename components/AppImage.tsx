import React, {useEffect, useMemo, useState} from 'react';
import FastImage, {
  type FastImageProps,
  type Source,
} from 'react-native-fast-image';

/**
 * Shared remote-image renderer.
 *
 * Poster URLs are immutable once uploaded, but a short CDN/network failure must
 * not leave FastImage's failed request on screen for the rest of the session.
 * Retry once with a cache-busting query and web cache semantics, then forward
 * the error so callers can still apply their own artwork fallback.
 */
const AppImage = ({source, onError, onLoad, ...props}: FastImageProps) => {
  const sourceUri =
    source && typeof source !== 'number' ? source.uri?.trim() ?? '' : '';
  const [retryVersion, setRetryVersion] = useState(0);

  useEffect(() => {
    setRetryVersion(0);
  }, [sourceUri]);

  const resilientSource = useMemo<FastImageProps['source']>(() => {
    if (
      retryVersion === 0 ||
      !source ||
      typeof source === 'number' ||
      !sourceUri ||
      !/^https?:\/\//i.test(sourceUri)
    ) {
      return source;
    }

    const signedUrl = /[?&](?:x-amz-signature|signature|token)=/i.test(sourceUri);
    const separator = sourceUri.includes('?') ? '&' : '?';
    return {
      ...(source as Source),
      uri: signedUrl
        ? sourceUri
        : `${sourceUri}${separator}reeplay_retry=${retryVersion}`,
      cache: FastImage.cacheControl.web,
    };
  }, [retryVersion, source, sourceUri]);

  return (
    <FastImage
      {...props}
      source={resilientSource}
      onLoad={event => {
        onLoad?.(event);
      }}
      onError={() => {
        if (
          retryVersion === 0 &&
          sourceUri &&
          /^https?:\/\//i.test(sourceUri)
        ) {
          setRetryVersion(Date.now());
          return;
        }
        onError?.();
      }}
    />
  );
};

export default AppImage;
