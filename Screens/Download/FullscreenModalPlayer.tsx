import {View, StatusBar, StyleSheet, Text, TouchableOpacity} from 'react-native';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import DynamicVideoComponent, {
  VideoPlayerRef,
} from '@/components/video/DynamicVideoComponent';
import {IDownloadData} from '@/types/api/content.types';
import {resolvePlaybackSource} from '@/components/video/playbackConfig';
import ToastNotification from '@/components/ToastNotifications';
import {fetchVODSource} from '@/api/content.api';

interface Props {
  isFullscreen: boolean;
  setFullscreen: () => void;
  content: IDownloadData;
  isDownloadScreen?: boolean;
  onChangeContent?: (next: IDownloadData) => void;
  minimalUi?: boolean;
  enableMainContentAds?: boolean;
}

const DownloadFullscreenModalPlayer = ({
  content,
  isFullscreen,
  isDownloadScreen,
  setFullscreen,
  onChangeContent,
  minimalUi = false,
  enableMainContentAds = false,
}: Props) => {
  const playerRef = useRef<VideoPlayerRef>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isChangingEpisode, setIsChangingEpisode] = useState(false);
  const playlist = content.playlist;
  const playlistIndex = content.playlistIndex ?? 0;
  const nextEpisode =
    playlist && playlistIndex + 1 < playlist.length
      ? playlist[playlistIndex + 1]
      : undefined;

  useEffect(() => {
    setCountdown(null);
    setCurrentTime(0);
    if (content.seekTo) {
      playerRef.current?.seek(content.seekTo);
    }
  }, [content._id, content.seekTo]);

  const playNextEpisode = useCallback(async () => {
    if (!nextEpisode || !onChangeContent || isChangingEpisode) {
      return;
    }
    try {
      setIsChangingEpisode(true);
      let resolvedEpisode = nextEpisode;
      if (!isDownloadScreen && nextEpisode.type === 'series') {
        const response = await fetchVODSource(nextEpisode._id, 'episode');
        const source = response.ok ? response.data?.data?.source?.trim() : '';
        if (!source) {
          ToastNotification(
            'error',
            response.data?.message ||
              'The next episode is not ready to play. Please try again shortly.',
          );
          setCountdown(null);
          return;
        }
        resolvedEpisode = {
          ...nextEpisode,
          video: source,
          castVideo: source,
          playbackRole: 'main',
        };
      }
      onChangeContent({
        ...resolvedEpisode,
        playlist,
        playlistIndex: playlistIndex + 1,
      });
    } catch {
      ToastNotification(
        'error',
        'Unable to prepare the next episode. Check your connection and try again.',
      );
      setCountdown(null);
    } finally {
      setIsChangingEpisode(false);
    }
  }, [
    isChangingEpisode,
    isDownloadScreen,
    nextEpisode,
    onChangeContent,
    playlist,
    playlistIndex,
  ]);

  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) {
      void playNextEpisode();
      return;
    }
    const timer = setTimeout(() => setCountdown(value => (value == null ? null : value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown, playNextEpisode]);

  const activeSkip = useMemo(() => {
    const ranges = [
      {label: 'Skip Recap', start: content.recapStartSeconds, end: content.recapEndSeconds},
      {label: 'Skip Intro', start: content.introStartSeconds, end: content.introEndSeconds},
    ];
    return ranges.find(range =>
      range.start != null && range.end != null && currentTime >= range.start && currentTime < range.end,
    );
  }, [content.introEndSeconds, content.introStartSeconds, content.recapEndSeconds, content.recapStartSeconds, currentTime]);

  return (
    <View className="flex-1">
      <StatusBar hidden />

      <View className="w-full h-full overflow-hidden bg-black">
        <DynamicVideoComponent
          key={content._id}
          ref={playerRef}
          endWithThumbnail={!nextEpisode}
          thumbnail={{
            uri: content.landscapePhoto,
          }}
          source={resolvePlaybackSource(content.video, 'vod')}
          castSourceUrl={content.castVideo}
          autoplay
          onError={() =>
            ToastNotification(
              'error',
              'This video could not be played. Please try again shortly.',
            )
          }
          showDuration={true}
          isFullscreen={isFullscreen}
          onToggleFullScreen={setFullscreen}
          type={content.type}
          isTime={false}
          isSaveProgress={!isDownloadScreen}
          enableMainContentAds={enableMainContentAds}
          playbackRole={
            content.playbackRole === 'trailer' ? 'trailer' : 'main'
          }
          seekTo={content.seekTo}
          onProgress={event => setCurrentTime(event.currentTime)}
          onEnd={() => nextEpisode && onChangeContent ? setCountdown(8) : undefined}
          handleNEXT={
            nextEpisode && onChangeContent
              ? () => void playNextEpisode()
              : undefined
          }
          minimalUi={minimalUi}
          showQualityControl={!isDownloadScreen}
          contentData={{
            _id: content._id,
            desc: content.desc,
            logo: null,
            title: content.title,
            viewsCount: content.viewsCount,
            vidClass: content.vidClass,
            seriesTitle: content.seriesTitle,
            seasonNumber: content.seasonNumber,
            episodeNumber: content.episodeNumber,
            episodeTitle: content.episodeTitle,
            releaseYear: content.releaseYear,
            runtime: content.runtime,
            isReeplayOriginal: content.isReeplayOriginal,
            recapStartSeconds: content.recapStartSeconds,
            recapEndSeconds: content.recapEndSeconds,
            introStartSeconds: content.introStartSeconds,
            introEndSeconds: content.introEndSeconds,
            ...(content.watchedDocumentId && {
              watchedDocumentId: content.watchedDocumentId,
              seekTo: content.seekTo,
            }),
          }}
        />
        {activeSkip ? (
          <TouchableOpacity
            onPress={() => playerRef.current?.seek(activeSkip.end!)}
            style={styles.skipButton}>
            <Text style={styles.skipText}>{activeSkip.label}</Text>
            <Text style={styles.skipArrow}>›</Text>
          </TouchableOpacity>
        ) : null}
        {countdown != null && nextEpisode ? (
          <View style={styles.nextCard}>
            <Text style={styles.eyebrow}>UP NEXT IN {countdown}s</Text>
            <Text numberOfLines={1} style={styles.nextTitle}>
              S{nextEpisode.seasonNumber} E{nextEpisode.episodeNumber} · {nextEpisode.episodeTitle || nextEpisode.title}
            </Text>
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => setCountdown(null)} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={isChangingEpisode}
                onPress={() => void playNextEpisode()}
                style={styles.playButton}>
                <View style={[styles.progressFill, {width: `${((8 - countdown) / 8) * 100}%`}]} />
                <Text style={styles.playText}>Play now</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
};

export default DownloadFullscreenModalPlayer;

const styles = StyleSheet.create({
  skipButton: {
    position: 'absolute', right: 30, bottom: 62, zIndex: 1200,
    flexDirection: 'row', alignItems: 'center', borderRadius: 8,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(8,8,10,0.88)', paddingHorizontal: 16, paddingVertical: 10,
  },
  skipText: {color: '#fff', fontSize: 13, fontWeight: '700'},
  skipArrow: {color: '#fff', fontSize: 22, lineHeight: 18, marginLeft: 9},
  nextCard: {
    position: 'absolute', right: 28, bottom: 28, zIndex: 1300, width: 310,
    borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(10,10,13,0.96)', padding: 16,
  },
  eyebrow: {color: '#EE2726', fontSize: 10, fontWeight: '800', letterSpacing: 1.2},
  nextTitle: {color: '#fff', fontSize: 15, fontWeight: '700', marginTop: 7},
  actions: {flexDirection: 'row', justifyContent: 'flex-end', marginTop: 14, gap: 9},
  cancelButton: {justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 9},
  cancelText: {color: 'rgba(255,255,255,0.68)', fontSize: 12, fontWeight: '600'},
  playButton: {
    minWidth: 110, overflow: 'hidden', borderRadius: 8, backgroundColor: '#8f1717',
    paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center',
  },
  progressFill: {position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#EE2726'},
  playText: {color: '#fff', fontSize: 12, fontWeight: '800'},
});
