import {Pressable, StyleSheet, View} from 'react-native';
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
import {BigClose, FullscreenIcon} from '@/assets/icons';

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
  youtubeFullscreenButton: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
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
      if (suppressTrailerPlayback) {
        setVideoURL('');
        return;
      }
      const response = await fetchVODSource(content._id, 'trailer');
      if (active) {
        setVideoURL(
          response.ok && response.data
            ? response.data.data.source
            : content.trailer ?? '',
        );
      }
    }

    handleVideo().catch(() => {
      if (active) {
        setVideoURL(content.trailer ?? '');
      }
    });
    return () => {
      active = false;
    };
  }, [
    content._id,
    content.trailer,
    suppressTrailerPlayback,
  ]);

  const coverUri = content.landscapePhoto || content.portraitPhoto;
  const youtubeEmbedUrl = getYouTubeEmbedUrl(videoURL);

  if (suppressTrailerPlayback) {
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
        <>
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              isFullscreen ? 'Exit fullscreen' : 'View fullscreen'
            }
            hitSlop={8}
            onPress={setFullscreen}
            style={({pressed}) => [
              fillStyle.youtubeFullscreenButton,
              {opacity: pressed ? 0.7 : 1},
            ]}>
            {isFullscreen ? (
              <BigClose />
            ) : (
              <FullscreenIcon width={24} height={24} />
            )}
          </Pressable>
        </>
      ) : (
        <DynamicVideoComponent
        ref={playerRef}
        endWithThumbnail
        endThumbnail={{uri: coverUri}}
        thumbnail={{uri: coverUri}}
        autoplay
        source={resolvePlaybackSource(videoURL, 'vod')}
        maxBitRateOverride={maxBitRateForQuality('720p')}
        playbackRole="trailer"
        onError={e => console.log(e)}
        showDuration={true}
        isFullscreen={isFullscreen}
        onToggleFullScreen={setFullscreen}
        type={content.type}
        isTime={false}
        isSaveProgress={false}
        enableMainContentAds={false}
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
