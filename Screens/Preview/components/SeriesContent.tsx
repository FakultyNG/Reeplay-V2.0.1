import {ActivityIndicator, Text, View} from 'react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import LinearGradient from 'react-native-linear-gradient';
import {AppImage, AppText, AppView, TouchableOpacity} from '@/components';
import {
  MiniPlayBtn,
  OpenDropDwn,
  PreviewDownloadIcon,
} from '@/assets/icons';
import LockWhite from '@/assets/icons/lock-white.svg'
import { IDownloadData, IEpisode, ISeasonData, IVODContent } from '@/types/api/content.types';
import {fetchSeasonsForSeries, fetchVODSource} from '@/api/content.api';
import ToastNotification from '@/components/ToastNotifications';
import { getRemoteFileSize } from '@/api/external.api';
import { downloadAndSave, encryptFile, getAESKeys } from '../utils/downloadUtils';
import RNFS from 'react-native-fs';
import DownloadedCompleteIcon from '@/assets/icons/Download.svg';
import { fetchDownloadSource } from '@/api/content.api';
import {useAppPersistStore} from '@/store/zustand.store';
import {
  getEpisodePlaybackUrl,
  normalizeSeriesSeasons,
} from '@/Utils/seriesContent';
import {useStorePurchase} from '@/Hooks/useStorePurchase';

const SERIES_PAGE_SIZE = 10;

interface Props{
 vod:IVODContent
 accessStatus: boolean
 setFullscreenContent: React.Dispatch<React.SetStateAction<IDownloadData | null>>
 makeFullscreen: () => void
}

const SeriesContent = ({vod, accessStatus, setFullscreenContent, makeFullscreen}:Props) => {
      const [seasons, setSeasons]= useState<ISeasonData[]>([]);
      const [page, setPage] = useState<number>(1);
      const [hasMore, setHasMore] = useState<boolean>(true);
      const [loading, setLoading] = useState<boolean>(false);
      const [expandedSeasons, setExpandedSeasons] = useState<Set<string>>(new Set());
      const [loadError, setLoadError] = useState('');

      const handleGetSeasons = useCallback(async (requestedPage?: number, replace = false) => {
      try {
        setLoading(true);
        setLoadError('');
        const res = await fetchSeasonsForSeries({_id:vod._id, pagination:{page: requestedPage ?? 1, limit: SERIES_PAGE_SIZE}});
        if (res.ok && res.data) {
          const data = normalizeSeriesSeasons(res.data.data);
          setHasMore(data.length === SERIES_PAGE_SIZE);

          if (replace) setExpandedSeasons(new Set());

          setSeasons(prev =>{
            const current = replace ? [] : prev;
            const existing = new Set(current.map(x => x._id));
            const merged = [
              ...current,
              ...data.filter(x => !existing.has(x._id)),
            ];
            return merged
          })
          if (requestedPage) setPage(requestedPage);
        } else {
          const message = res.data?.message || 'Unable to load seasons.';
          setLoadError(message);
          ToastNotification('error', message);
          setHasMore(false);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to load seasons.';
        setLoadError(message);
        ToastNotification('error', message);
        setHasMore(false);
      } finally {
        setLoading(false);
      }
    }, [vod._id]);
    const loadMore = useCallback(() => {
      if (!hasMore || loading) return;
      handleGetSeasons(page + 1);
    }, [page, hasMore, loading, handleGetSeasons]);

    const refreshSeasons = useCallback(
      () => handleGetSeasons(1, true),
      [handleGetSeasons],
    );

    const sections = [...seasons]
      .sort((a, b) => a.serial_number - b.serial_number)
      .map(x => ({
      title: x.serial_number,
      seasonId: x._id,
      canView: vod.vidClass === 'free' || Boolean(x.canView),
      accessEndsAt: x.accessEndsAt,
      data: Array.isArray(x.episodes)
        ? [...x.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
        : [],
    }));

    const toggleSection = (seasonId:string) => {
    setExpandedSeasons((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(seasonId)) {
        newSet.delete(seasonId);
      } else {
        newSet.add(seasonId);
      }
      return newSet;
    });
  };

    const playlist = sections.flatMap(section =>
      section.canView
        ? section.data
            .map(episode => createEpisodeData(episode, vod, section.title))
        : [],
    );

    useEffect(() =>{
      setPage(1);
      setHasMore(true);
      setSeasons([]);
      setExpandedSeasons(new Set());
      handleGetSeasons(1, true);
    }, [vod._id, accessStatus, handleGetSeasons]);
  return (
    <AppView className="mt-5 border-t border-white/10 pt-5">
      <AppText className="font-ROBOTO_700 text-white text-[20px]">Episodes</AppText>
      <AppText className="mt-1 font-ROBOTO_400 text-white/55 text-[12px]">
        Choose a season, then play or resume an episode.
      </AppText>

      <AppView className="mt-4 gap-y-3">
        {!loading && loadError && sections.length === 0 ? (
          <View className="items-center rounded-2xl border border-white/10 bg-white/[0.035] px-5 py-7">
            <AppText className="text-center font-ROBOTO_500 text-white text-[14px]">
              Episodes couldn’t load
            </AppText>
            <AppText className="mt-2 text-center font-ROBOTO_400 text-white/55 text-[12px]">
              Check your connection and try again.
            </AppText>
            <TouchableOpacity
              onPress={() => handleGetSeasons(1, true)}
              className="mt-4 rounded-full bg-red px-5 py-2.5">
              <AppText className="font-ROBOTO_700 text-white text-[12px]">Retry</AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {!loading && !loadError && sections.length === 0 ? (
          <View className="items-center rounded-2xl border border-white/10 bg-white/[0.035] px-5 py-7">
            <AppText className="text-center font-ROBOTO_500 text-white text-[14px]">
              No episodes available yet
            </AppText>
          </View>
        ) : null}

        {sections.map(section => {
          const isExpanded = expandedSeasons.has(section.seasonId);
          return (
            <View key={section.seasonId} className="overflow-hidden rounded-[18px] border border-white/15 bg-[#101010]">
              <TouchableOpacity
                onPress={() => toggleSection(section.seasonId)}
                activeOpacity={0.78}
                className="min-h-[66px] flex-row items-center justify-between px-3.5 py-2.5">
                <View className="flex-1 flex-row items-center">
                  <View className="mr-3 h-10 w-10 items-center justify-center rounded-xl border border-red/40 bg-red/15">
                    <AppText className="font-ROBOTO_700 text-red text-[14px]">{section.title}</AppText>
                  </View>
                  <View>
                    <AppText className="font-ROBOTO_700 text-white text-[15px]">Season {section.title}</AppText>
                    <AppText className="mt-1 font-ROBOTO_400 text-white/55 text-[12px]">
                      {section.data.length} {section.data.length === 1 ? 'episode' : 'episodes'}
                    </AppText>
                  </View>
                </View>
                {!section.canView ? (
                  <SeasonPurchaseButton
                    videoId={vod._id}
                    seasonId={section.seasonId}
                    onGranted={refreshSeasons}
                  />
                ) : null}
                <View className="h-9 w-9 items-center justify-center rounded-full bg-white/[0.07]" style={{transform: [{rotateZ: isExpanded ? '0deg' : '-90deg'}]}}><OpenDropDwn /></View>
              </TouchableOpacity>

              {isExpanded ? (
                <View className="gap-y-4 border-t border-white/[0.08] p-3.5">
                  {section.data.length === 0 ? (
                    <AppText className="py-5 text-center font-ROBOTO_400 text-white/55 text-[12px]">
                      No episodes have been added to this season yet.
                    </AppText>
                  ) : null}
                  {section.data.map(series => (
                    <SeriesView
                      key={series._id}
                      item={series}
                      vod={vod}
                      seasonNumber={section.title}
                      accessStatus={section.canView}
                      playlist={playlist}
                      playlistIndex={playlist.findIndex(entry => entry._id === series._id)}
                      makeFullscreen={makeFullscreen}
                      setFullscreenContent={setFullscreenContent}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
        {loading ? <ActivityIndicator color="#EE2726" className="my-4" /> : null}
        {hasMore && !loading ? (
          <TouchableOpacity onPress={loadMore} className="self-center rounded-full border border-white/15 px-5 py-2.5">
            <AppText className="font-ROBOTO_500 text-white text-[12px]">Load more seasons</AppText>
          </TouchableOpacity>
        ) : null}
      </AppView>
    </AppView>
  );
};

export default SeriesContent;

const SeasonPurchaseButton = ({
  videoId,
  seasonId,
  onGranted,
}: {
  videoId: string;
  seasonId: string;
  onGranted: () => void | Promise<void>;
}) => {
  const {connected, busy, displayPrice, prepare, purchase} =
    useStorePurchase(onGranted);

  useEffect(() => {
    if (!connected) return;
    void prepare({videoId, seasonId});
  }, [connected, prepare, seasonId, videoId]);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={displayPrice ? `Buy season for ${displayPrice}` : 'Loading season price'}
      disabled={busy || !displayPrice}
      onPress={() => purchase({videoId, seasonId})}
      className={`mr-3 min-w-[64px] rounded-lg bg-red px-3 py-2 ${
        busy || !displayPrice ? 'opacity-70' : ''
      }`}>
      <AppText className="text-center font-ROBOTO_700 text-white text-[11px]">
        {displayPrice}
      </AppText>
    </TouchableOpacity>
  );
};

interface SeriesViewProps {
  item: IEpisode
  vod: IVODContent
  seasonNumber: number
  accessStatus: boolean
  playlist: IDownloadData[]
  playlistIndex: number
  makeFullscreen: () => void
  setFullscreenContent: React.Dispatch<React.SetStateAction<IDownloadData | null>>
}

const SeriesView = ({
 item,
 vod,
 seasonNumber,
 accessStatus,
 playlist,
 playlistIndex,
 makeFullscreen,
 setFullscreenContent
}: SeriesViewProps) => {
  const [downloadPercentage, setDownloadPercentage] = useState(0);
  const [size, setSize] = useState<string>('');
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [isResolvingPlayback, setIsResolvingPlayback] = useState(false);
  const lastUpdateRef = useRef(Date.now());
  const {hasDownloadById,addDownload} = useAppPersistStore()
  const isDownloaded = hasDownloadById(item._id);
  const itemData:IDownloadData = {...createEpisodeData(item, vod, seasonNumber), size};
  const handlePlay = async () => {
    if (!accessStatus || isResolvingPlayback) return;
    try {
      setIsResolvingPlayback(true);
      const response = await fetchVODSource(item._id, 'episode');
      const source = response.ok ? response.data?.data?.source?.trim() : '';
      if (!source) {
        ToastNotification(
          'error',
          response.data?.message ||
            'This episode is not ready to play. Please try again shortly.',
        );
        return;
      }
      setFullscreenContent({
        ...itemData,
        video: source,
        castVideo: source,
        playbackRole: 'main',
        playlist,
        playlistIndex,
      });
      makeFullscreen();
    } catch {
      ToastNotification(
        'error',
        'Unable to prepare this episode. Check your connection and try again.',
      );
    } finally {
      setIsResolvingPlayback(false);
    }
  };
  
  async function handleDownload() {
          if (!item.videoUploadId) {
            ToastNotification('error', 'Download source is unavailable');
            return;
          }
          const sourceResponse = await fetchDownloadSource(item.videoUploadId);
          const downloadURL = sourceResponse.ok && sourceResponse.data
            ? sourceResponse.data.data.source
            : '';
          if (!downloadURL) {
            ToastNotification('error', sourceResponse.data?.message ?? 'Download source is unavailable');
            return;
          }
          const keys = await getAESKeys();
            if (!keys) {
              ToastNotification('error', 'This download isn’t available right now.');
              return;
            }
            const { key, iv } = keys;
  
            const fileSize = await getRemoteFileSize(downloadURL);
            const sizeInMB = fileSize ? (fileSize / (1024 * 1024)).toFixed(2) : null;
            if(sizeInMB) setSize(sizeInMB)
  
            setDownloadPercentage(0);
            setIsDownloading(true);
  
          const path = await downloadAndSave({
            url: downloadURL,
            filename: `${item._id}.mp4`,
             onProgress: (percent) => {
              const now = Date.now();
              const minUpdateInterval = 200;
              if (percent === 100 || now - lastUpdateRef.current > minUpdateInterval) {
                setDownloadPercentage(percent);
                lastUpdateRef.current = now;
              }
            },
          });
  
          if (!path) {
            ToastNotification('error','Download failed');
            return;
          }
            const encryptedPath = `${RNFS.DocumentDirectoryPath}/${item._id}.enc`;
            try {
              setIsDownloading(true)
              await encryptFile(path, encryptedPath, key, iv);
              console.log('Encryption successful:', encryptedPath);
  
          addDownload({
            _id:item._id,
            title:item.title,
            pg:vod.pg,
            portraitPhoto:vod.portraitPhoto,
            landscapePhoto:vod.landscapePhoto,
            video: encryptedPath,
            castVideo: downloadURL,
            size:sizeInMB,
            desc:item.description,
            type:'series',
            seriesTitle: vod.title,
            seasonNumber,
            episodeNumber: item.episodeNumber,
            episodeTitle: item.title,
            viewsCount:item.viewsCount,
            vidClass:vod.vidClass
          })
        } catch (error) {
          console.error('Encryption failed:', error);
          ToastNotification('error', 'Encryption failed');
        }finally{
          setIsDownloading(false)
        }
      }

  return (
    <TouchableOpacity
      disabled={!accessStatus || isResolvingPlayback}
      onPress={() => void handlePlay()}
      activeOpacity={0.82}
      className="overflow-hidden rounded-[16px] border border-white/15 bg-[#171717]">
      <View className="relative h-[152px] w-full overflow-hidden">
        <AppImage
          source={{uri: vod.landscapePhoto || vod.portraitPhoto}}
          style={{width: '100%', height: '100%'}}
          resizeMode="cover"
        />
        <LinearGradient
          colors={['rgba(0,0,0,0.04)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.96)']}
          locations={[0, 0.42, 1]}
          style={{position: 'absolute', top: 0, right: 0, bottom: 0, left: 0}}
        />

        <View className="absolute left-3 right-3 top-3 flex-row items-start justify-between">
          <View className="rounded-full bg-red px-2.5 py-1">
            <AppText className="font-ROBOTO_700 text-[10px] text-white">
              S{seasonNumber} · EPISODE {item.episodeNumber}
            </AppText>
          </View>
          <View className="flex-row items-center gap-x-2">
            <View className="h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65">
              {isResolvingPlayback ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : !accessStatus ? (
                <LockWhite />
              ) : (
                <MiniPlayBtn />
              )}
            </View>
            <TouchableOpacity
              disabled={isDownloading || isDownloaded || !accessStatus}
              onPress={event => {
                event.stopPropagation();
                void handleDownload();
              }}
              className={`h-9 min-w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 px-2 ${
                isDownloading || isDownloaded || !accessStatus ? 'opacity-50' : ''
              }`}>
              {isDownloaded ? <DownloadedCompleteIcon /> : <PreviewDownloadIcon />}
              {isDownloading ? (
                <Text className="mt-0.5 text-center font-ROBOTO_700 text-[8px] text-white">
                  {downloadPercentage}%
                </Text>
              ) : null}
            </TouchableOpacity>
          </View>
        </View>

        <View className="absolute bottom-0 left-0 right-0 px-3.5 pb-3">
          <AppText numberOfLines={1} className="font-ROBOTO_700 text-[16px] text-white">
            {item.title || `Episode ${item.episodeNumber}`}
          </AppText>
          {item.description ? (
            <AppText numberOfLines={1} className="mt-1 font-ROBOTO_400 text-[11px] leading-[15px] text-white/70">
              {item.description}
            </AppText>
          ) : null}
          {item.durationWatched && item.durationWatched > 5 ? (
            <AppText className="mt-2 font-ROBOTO_700 text-[10px] uppercase tracking-[1px] text-red">
              Continue watching
            </AppText>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
};

function createEpisodeData(item: IEpisode, vod: IVODContent, seasonNumber: number): IDownloadData {
  return {
    _id: item._id,
    desc: item.description,
    landscapePhoto: vod.landscapePhoto,
    portraitPhoto: vod.portraitPhoto,
    pg: vod.pg,
    size: null,
    title: item.title,
    seriesTitle: vod.title,
    seasonNumber,
    episodeNumber: item.episodeNumber,
    episodeTitle: item.title,
    type: vod.type,
    vidClass: vod.vidClass,
    video: getEpisodePlaybackUrl(item),
    viewsCount: item.viewsCount,
    seekTo: item.durationWatched && item.durationWatched > 5 ? item.durationWatched : undefined,
    playbackRole: item.video ? 'main' : 'trailer',
    recapStartSeconds: item.recapStartSeconds,
    recapEndSeconds: item.recapEndSeconds,
    introStartSeconds: item.introStartSeconds,
    introEndSeconds: item.introEndSeconds,
  };
}
