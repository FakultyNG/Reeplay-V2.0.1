import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions, View} from 'react-native';
import FastImage from 'react-native-fast-image';
import Video from 'react-native-video';
import Share from 'react-native-share';
import {useNavigation} from '@react-navigation/native';
import {AppImage, AppScreen, AppText} from '@/components';
import {MuteIcon, VolumeIcon} from '@/assets/icons';
import {getDefaultLibrary} from '@/api/content.api';
import {useAppDispatch} from '@/Hooks/reduxHook';
import {setPreviewContent} from '@/store/slices/previewContentSlice';
import {previewContentType, RootNav} from '@/navigation/AppNavigator';
import routes from '@/navigation/routes';
import type {IVODContent} from '@/types/api/content.types';
import colors from '@/configs/colors';
import {buildShareUrl} from '@/Utils/shareLinks';

const PAGE_SIZE = 20;

const VerticalsScreen = () => {
  const {height, width} = useWindowDimensions();
  const [items, setItems] = useState<IVODContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [failedTrailerIds, setFailedTrailerIds] = useState<Set<string>>(new Set());
  const navigation = useNavigation<RootNav>();
  const dispatch = useAppDispatch();
  const viewabilityConfig = useRef({itemVisiblePercentThreshold: 75});
  const onViewableItemsChanged = useRef(({viewableItems}: {viewableItems: Array<{index?: number | null}>}) => {
    const index = viewableItems[0]?.index;
    if (typeof index === 'number') setActiveIndex(index);
  }).current;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const response = await getDefaultLibrary({
      pagination: {page: 1, limit: PAGE_SIZE},
      filters: {type: 'series', format: 'vertical', sort: 'newest'},
    });
    if (response.ok && response.data) {
      setItems((response.data.data ?? []).filter(item => item.format === 'vertical'));
    } else {
      setError(response.data?.message || 'Verticals could not be loaded.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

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
        showsVerticalScrollIndicator={false}
        decelerationRate="fast"
        viewabilityConfig={viewabilityConfig.current}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({item, index}) => (
          <Pressable onPress={() => openTitle(item)} style={[styles.slide, {height, width}]}>
            <AppImage
              source={{uri: item.portraitPhoto || item.landscapePhoto, priority: FastImage.priority.high}}
              style={StyleSheet.absoluteFillObject}
              resizeMode={FastImage.resizeMode.cover}
            />
            {Boolean(item.trailer) && activeIndex === index && !failedTrailerIds.has(item._id) ? (
              <Video
                source={{uri: item.trailer}}
                style={StyleSheet.absoluteFillObject}
                resizeMode="cover"
                muted={muted}
                repeat
                paused={false}
                playInBackground={false}
                playWhenInactive={false}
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
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={muted ? 'Unmute trailer' : 'Mute trailer'} onPress={event => {event.stopPropagation(); setMuted(value => !value);}} style={styles.iconButton}>{muted ? <VolumeIcon width={20} height={20} /> : <MuteIcon width={18} height={20} />}</Pressable>
            </View>
            <View style={styles.copy}>
              <AppText style={styles.title}>{item.title}</AppText>
              <AppText style={styles.subtitle} numberOfLines={2}>{item.subtitle || item.description}</AppText>
              <View style={styles.bottomRow}>
                <AppText style={styles.access}>{item.vidClass === 'free' ? 'FREE TO WATCH' : 'SEASON PASS'}</AppText>
                <View style={styles.watchButton}><AppText style={styles.watchButtonText}>View episodes  ›</AppText></View>
              </View>
            </View>
            <View style={styles.swipeHint}><AppText style={styles.swipeArrow}>↑</AppText><AppText style={styles.swipeText}>SWIPE FOR MORE</AppText></View>
          </Pressable>
        )}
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
