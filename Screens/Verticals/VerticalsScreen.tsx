import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View} from 'react-native';
import FastImage from 'react-native-fast-image';
import Video from 'react-native-video';
import Share from 'react-native-share';
import {useFocusEffect, useNavigation} from '@react-navigation/native';
import {AppImage, AppScreen, AppText} from '@/components';
import {MuteIcon, VolumeIcon} from '@/assets/icons';
import {fetchSeasonsForSeries, getDefaultLibrary, getVerticalFeatured} from '@/api/content.api';
import {useAppDispatch} from '@/Hooks/reduxHook';
import {useStorePurchase} from '@/Hooks/useStorePurchase';
import {setPreviewContent} from '@/store/slices/previewContentSlice';
import {setHideTabBar} from '@/store/slices/userSlice';
import {previewContentType, RootNav} from '@/navigation/AppNavigator';
import routes from '@/navigation/routes';
import type {IVODContent} from '@/types/api/content.types';
import colors from '@/configs/colors';
import {buildShareUrl} from '@/Utils/shareLinks';
import {resolvePlaybackSource} from '@/components/video/playbackConfig';
import {getVerticalPreviewSource, shouldShowVerticalPoster, TAB_BAR_HIDE_DELAY_MS} from './verticalFeed.helpers';

const PAGE_SIZE = 20;

const VerticalsScreen = () => {
  const {height, width} = useWindowDimensions();
  const [items, setItems] = useState<IVODContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [activeSeasonId, setActiveSeasonId] = useState<string | null>(null);
  const [playNonce, setPlayNonce] = useState(0);
  const [failedTrailerIds, setFailedTrailerIds] = useState<Set<string>>(new Set());
  const [readyTrailerIds, setReadyTrailerIds] = useState<Set<string>>(new Set());
  const navigation = useNavigation<RootNav>();
  const dispatch = useAppDispatch();
  const {displayPrice, prepare} = useStorePurchase();
  const itemsRef = useRef<IVODContent[]>([]);
  const tabBarTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIndexRef = useRef(0);
  const positions = useRef<Record<string, number>>({});
  const videoRefs = useRef<Record<string, {seek: (time: number) => void} | null>>({});
  const viewabilityConfig = useRef({itemVisiblePercentThreshold: 75});
  const activateIndex = useCallback((index: number) => {
    if (index < 0 || index >= itemsRef.current.length || index === activeIndexRef.current) return;
    activeIndexRef.current = index;
    setActiveIndex(index);
    setPaused(false);
    const nextId = itemsRef.current[index]?._id;
    if (nextId) {
      positions.current[nextId] = 0;
      setReadyTrailerIds(previous => {
        if (!previous.has(nextId)) return previous;
        const next = new Set(previous);
        next.delete(nextId);
        return next;
      });
    }
    setPlayNonce(value => value + 1);
  }, []);
  const onViewableItemsChanged = useRef(({viewableItems}: {viewableItems: Array<{index?: number | null}>}) => {
    const index = viewableItems[0]?.index;
    if (typeof index === 'number') activateIndex(index);
  }).current;

  const showTabBarTemporarily = useCallback(() => {
    dispatch(setHideTabBar(false));
    if (tabBarTimer.current) clearTimeout(tabBarTimer.current);
    tabBarTimer.current = setTimeout(() => dispatch(setHideTabBar(true)), TAB_BAR_HIDE_DELAY_MS);
  }, [dispatch]);

  useFocusEffect(useCallback(() => {
    dispatch(setHideTabBar(true));
    setPaused(false);
    return () => {
      if (tabBarTimer.current) clearTimeout(tabBarTimer.current);
      dispatch(setHideTabBar(false));
      setPaused(true);
    };
  }, [dispatch]));

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const ranked = await getVerticalFeatured({page: 1, limit: PAGE_SIZE});
    if (ranked.ok && ranked.data) {
      const verticals = (ranked.data.data ?? []).filter(item => item.format === 'vertical');
      if (verticals.length) {
        setItems(verticals);
        itemsRef.current = verticals;
      } else {
        const fallback = await getDefaultLibrary({
          pagination: {page: 1, limit: PAGE_SIZE},
          filters: {type: 'series', format: 'vertical', sort: 'newest'},
        });
        const fallbackItems = fallback.ok && fallback.data ? (fallback.data.data ?? []).filter(item => item.format === 'vertical') : [];
        setItems(fallbackItems);
        itemsRef.current = fallbackItems;
      }
    } else {
      setError(ranked.data?.message || 'Verticals could not be loaded.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const item = items[activeIndex];
    setActiveSeasonId(null);
    if (!item || item.vidClass === 'free') return;
    let current = true;
    void fetchSeasonsForSeries({
      _id: item._id,
      pagination: {page: 1, limit: 1},
    }).then(response => {
      if (!current || !response.ok || !response.data) return;
      setActiveSeasonId(response.data.data?.[0]?._id ?? null);
    });
    return () => { current = false; };
  }, [activeIndex, items]);

  useEffect(() => {
    const item = items[activeIndex];
    if (!item || item.vidClass === 'free' || !activeSeasonId) return;
    void prepare({videoId: item._id, seasonId: activeSeasonId});
  }, [activeIndex, activeSeasonId, items, prepare]);

  const openTitle = (item: IVODContent) => {
    dispatch(setPreviewContent(item));
    navigation.navigate(routes.PREVIEW_SCREEN, {
      content: previewContentType['tv series'],
      videoURL: '',
      vertical: true,
    });
  };

  return (
    <AppScreen edges={[]} containerStyle={styles.screen}>
      {loading ? <ActivityIndicator color={colors.RED} style={styles.loader} /> : null}
      {!loading && error ? (
        <View style={styles.empty}>
          <AppText style={styles.emptyTitle}>Verticals are unavailable</AppText>
          <AppText style={styles.emptyBody}>{error}</AppText>
          <Pressable onPress={() => void load()} style={styles.retry}><AppText style={styles.retryText}>Try again</AppText></Pressable>
        </View>
      ) : null}
      {!loading && !error && items.length === 0 ? (
        <View style={styles.empty}>
          <AppText style={styles.emptyTitle}>New verticals are coming soon</AppText>
          <AppText style={styles.emptyBody}>Short, episodic stories made for your screen.</AppText>
        </View>
      ) : null}
      <FlatList
        data={items}
        keyExtractor={item => item._id}
        pagingEnabled
        snapToInterval={height}
        snapToAlignment="start"
        disableIntervalMomentum
        getItemLayout={(_, index) => ({length: height, offset: height * index, index})}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        scrollEventThrottle={16}
        viewabilityConfig={viewabilityConfig.current}
        onViewableItemsChanged={onViewableItemsChanged}
        onMomentumScrollEnd={event => {
          const nextIndex = Math.max(0, Math.min(
            items.length - 1,
            Math.round(event.nativeEvent.contentOffset.y / height),
          ));
          activateIndex(nextIndex);
        }}
        renderItem={({item, index}) => {
          const previewSource = getVerticalPreviewSource({
            trailer: item.trailer,
            video: item.video,
            isFree: item.vidClass === 'free',
          });
          return (
          <Pressable onPress={() => {setPaused(value => !value); showTabBarTemporarily();}} style={[styles.slide, {height, width}]}> 
            {shouldShowVerticalPoster({
              hasTrailer: Boolean(previewSource),
              trailerFailed: failedTrailerIds.has(item._id),
              trailerReady: readyTrailerIds.has(item._id),
            }) && (
              <AppImage
                source={{uri: item.portraitPhoto || item.landscapePhoto, priority: FastImage.priority.high}}
                style={StyleSheet.absoluteFillObject}
                resizeMode={FastImage.resizeMode.cover}
              />
            )}
            {Boolean(previewSource) && activeIndex === index && !failedTrailerIds.has(item._id) ? (
              <Video
                source={resolvePlaybackSource(previewSource, 'vod')}
                style={[StyleSheet.absoluteFillObject, {opacity: readyTrailerIds.has(item._id) ? 1 : 0}]}
                resizeMode="cover"
                muted={muted}
                repeat
                ref={ref => {videoRefs.current[item._id] = ref;}}
                key={`${item._id}-${playNonce}`}
                paused={paused || activeIndex !== index}
                playInBackground={false}
                playWhenInactive={false}
                onLoad={() => {
                  const position = positions.current[item._id] || 0;
                  if (position > 0) videoRefs.current[item._id]?.seek(position);
                }}
                onReadyForDisplay={() => setReadyTrailerIds(previous => {
                  if (previous.has(item._id)) return previous;
                  const next = new Set(previous);
                  next.add(item._id);
                  return next;
                })}
                onProgress={({currentTime}) => {positions.current[item._id] = currentTime;}}
                onError={() => setFailedTrailerIds(previous => {
                  const next = new Set(previous);
                  next.add(item._id);
                  return next;
                })}
              />
            ) : null}
            <View style={styles.scrim} />
            <View style={styles.topMeta}>
              <View>
                <AppText style={styles.brand}>REEPLAY</AppText>
                <AppText style={styles.verticalLabel}>VERTICAL SERIES</AppText>
                {item.verticalFeatured ? <View style={styles.featuredBadge}><AppText style={styles.featuredBadgeText}>FEATURED</AppText></View> : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute trailer' : 'Mute trailer'} onPress={event => {event.stopPropagation(); setMuted(value => !value);}} style={styles.iconButton}>{muted ? <MuteIcon width={18} height={20} /> : <VolumeIcon width={20} height={20} />}</Pressable>
            </View>
            <View style={styles.copy}>
              <AppText style={styles.title}>{item.title}</AppText>
              <AppText style={styles.subtitle} numberOfLines={2}>{item.subtitle || item.description}</AppText>
              <View style={styles.bottomRow}>
                <AppText style={styles.access}>{item.vidClass === 'free' ? 'FREE TO WATCH' : displayPrice}</AppText>
                <Pressable onPress={event => {event.stopPropagation(); openTitle(item);}} style={styles.watchButton}><AppText style={styles.watchButtonText}>View episodes  ›</AppText></Pressable>
              </View>
            </View>
            <View style={styles.swipeHint}><AppText style={styles.swipeArrow}>↑</AppText><AppText style={styles.swipeText}>SWIPE FOR MORE</AppText></View>
          </Pressable>
          );
        }}
      />
    </AppScreen>
  );
};

const shareTitle = async (item: IVODContent) => {
  await Share.open({
    title: item.title,
    subject: `Watch ${item.title} on Reeplay`,
    message: `Watch “${item.title}” on Reeplay.`,
    url: buildShareUrl('series', item._id),
    failOnCancel: false,
  }).catch(() => undefined);
};

export default VerticalsScreen;

const styles = StyleSheet.create({
  screen: {paddingHorizontal: 0, paddingBottom: 0, backgroundColor: '#050505'},
  slide: {backgroundColor: '#090909', overflow: 'hidden'},
  scrim: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.28)'},
  topMeta: {position: 'absolute', top: 58, left: 24, right: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  iconButton: {alignItems: 'center', backgroundColor: 'transparent', height: 36, justifyContent: 'center', width: 36},
  brand: {color: '#fff', fontSize: 12, letterSpacing: 2.5, fontWeight: '800'},
  verticalLabel: {color: 'rgba(255,255,255,0.78)', fontSize: 9, fontWeight: '700', letterSpacing: 1.25, marginTop: 4},
  featuredBadge: {alignSelf: 'flex-start', backgroundColor: 'rgba(238,39,38,0.9)', borderRadius: 8, marginTop: 5, paddingHorizontal: 7, paddingVertical: 3},
  featuredBadgeText: {color: '#fff', fontSize: 7, fontWeight: '800', letterSpacing: 0.8},
  copy: {position: 'absolute', left: 24, right: 24, bottom: 150},
  title: {color: '#fff', fontSize: 34, lineHeight: 39, fontWeight: '800'},
  subtitle: {color: 'rgba(255,255,255,0.78)', fontSize: 14, lineHeight: 20, marginTop: 10, maxWidth: 340},
  bottomRow: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 20},
  access: {color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 1.2},
  watchButton: {backgroundColor: colors.RED, borderRadius: 24, paddingHorizontal: 17, paddingVertical: 12},
  watchButtonText: {color: '#fff', fontSize: 12, fontWeight: '800'},
  swipeHint: {position: 'absolute', bottom: 92, right: 22, alignItems: 'center'},
  swipeArrow: {color: '#fff', fontSize: 22, lineHeight: 22},
  swipeText: {color: 'rgba(255,255,255,0.68)', fontSize: 8, fontWeight: '800', letterSpacing: 1.1, marginTop: 3},
  loader: {flex: 1},
  empty: {alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 30},
  emptyTitle: {color: '#fff', fontSize: 20, fontWeight: '800', textAlign: 'center'},
  emptyBody: {color: 'rgba(255,255,255,0.6)', fontSize: 14, marginTop: 8, textAlign: 'center'},
  retry: {backgroundColor: colors.RED, borderRadius: 22, marginTop: 20, paddingHorizontal: 20, paddingVertical: 11},
  retryText: {color: '#fff', fontWeight: '800'},
});
