import {StyleSheet, View} from 'react-native';
import React, {useEffect, useRef, useState} from 'react';
import {WebView} from 'react-native-webview';
import {ResizeMode} from 'react-native-video';
import DynamicVideoComponent, {
  VideoPlayerRef,
} from '@/components/video/DynamicVideoComponent';
import {IVODContent} from '@/types/api/content.types';
import {
  getYouTubeEmbedUrl,
  maxBitRateForQuality,
  resolvePlaybackSource,
} from '@/components/video/playbackConfig';
import {fetchVODSource} from '@/api/content.api';
import FastImage from 'react-native-fast-image';

export interface VideoOrientationProps {
  setFullscreen: () => void;
  isFullscreen: boolean;
  content: IVODContent;
  suppressTrailerPlayback?: boolean;
}

const fillStyle = StyleSheet.create({
  fill: {
    width: '100%',
    height: '100%',
  },
});

const P_Header = ({
  setFullscreen,
  isFullscreen,
  content,
  suppressTrailerPlayback = false,
}: VideoOrientationProps) => {
  const playerRef = useRef<VideoPlayerRef>(null);
  const [videoURL, setVideoURL] = useState<string>('');

  useEffect(() => {
    let active = true;

    async function handleVideo() {
      if (suppressTrailerPlayback && !isFullscreen) {
        setVideoURL('');
        return;
      }
      const sourceType =
        !isFullscreen || content.type === 'series' ? 'trailer' : 'vod';
      const response = await fetchVODSource(content._id, sourceType);
      if (active) {
        setVideoURL(
          response.ok && response.data
            ? response.data.data.source
            : sourceType === 'trailer'
              ? content.trailer ?? ''
              : '',
        );
      }
    }

    handleVideo().catch(() => {
      if (active) {
        setVideoURL(
          !isFullscreen || content.type === 'series'
            ? content.trailer ?? ''
            : '',
        );
      }
    });
    return () => {
      active = false;
    };
  }, [
    content._id,
    content.trailer,
    content.type,
    isFullscreen,
    suppressTrailerPlayback,
  ]);

  const coverUri = content.landscapePhoto || content.portraitPhoto;
  const youtubeEmbedUrl = getYouTubeEmbedUrl(videoURL);
  const isTrailerPlayback = !isFullscreen || content.type === 'series';

  if (suppressTrailerPlayback && !isFullscreen) {
    return (
      <FastImage
        source={{uri: coverUri}}
        style={fillStyle.fill}
        resizeMode={FastImage.resizeMode.cover}
      />
    );
  }

  return (
    <View style={fillStyle.fill} className="overflow-hidden">
      {youtubeEmbedUrl ? (
        <WebView
          key={youtubeEmbedUrl}
          source={{uri: youtubeEmbedUrl}}
          style={fillStyle.fill}
          javaScriptEnabled
          domStorageEnabled
          allowsFullscreenVideo
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
        />
      ) : (
        <DynamicVideoComponent
        ref={playerRef}
        endWithThumbnail
        endThumbnail={{uri: coverUri}}
        thumbnail={{uri: coverUri}}
        autoplay
        source={resolvePlaybackSource(videoURL, 'vod')}
        maxBitRateOverride={
          isTrailerPlayback ? maxBitRateForQuality('720p') : undefined
        }
        playbackRole={isTrailerPlayback ? 'trailer' : 'main'}
        onError={e => console.log(e)}
        showDuration={true}
        isFullscreen={isFullscreen}
        onToggleFullScreen={setFullscreen}
        type={content.type}
        isTime={false}
        isSaveProgress={isFullscreen && content.type !== 'series' && Boolean(videoURL)}
        enableMainContentAds={
          isFullscreen && content.type !== 'series' && Boolean(videoURL)
        }
        resizeMode={ResizeMode.COVER}
        style={fillStyle.fill}
        customStyles={{
          wrapper: fillStyle.fill,
          video: fillStyle.fill,
          videoWrapper: fillStyle.fill,
          thumbnail: fillStyle.fill,
          thumbnailImage: {width: '100%', height: '100%'},
        }}
        contentData={{
          _id: content._id,
          desc: content.description,
          logo: null,
          title: content.title,
          viewsCount: content.viewsCount,
          vidClass: content.vidClass,
        }}
        />
      )}
    </View>
  );
};

export default P_Header;
