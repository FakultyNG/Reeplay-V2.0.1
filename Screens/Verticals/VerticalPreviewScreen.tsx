import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View} from 'react-native';
import FastImage from 'react-native-fast-image';
import Share from 'react-native-share';
import {useNavigation} from '@react-navigation/native';
import {ArrowLeft, PlayVideoIcon, ShareIcon} from '@/assets/icons';
import {AppImage, AppScreen, AppText} from '@/components';
import {fetchSeasonsForSeries, fetchVODSource} from '@/api/content.api';
import {useAppSelector} from '@/Hooks/reduxHook';
import {selectPreviewVODContent} from '@/store/slices/previewContentSlice';
import {RootNav} from '@/navigation/AppNavigator';
import routes from '@/navigation/routes';
import type {IEpisode, ISeasonData} from '@/types/api/content.types';
import colors from '@/configs/colors';
import {buildShareUrl} from '@/Utils/shareLinks';
import {useStorePurchase} from '@/Hooks/useStorePurchase';

const VerticalPreviewScreen = () => {
  const {height, width} = useWindowDimensions();
  const navigation = useNavigation<RootNav>();
  const content = useAppSelector(selectPreviewVODContent);
  const [seasons, setSeasons] = useState<ISeasonData[]>([]);
  const [seasonIndex, setSeasonIndex] = useState(0);
  const [episode, setEpisode] = useState<IEpisode | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const response = await fetchSeasonsForSeries({
      _id: content._id,
      pagination: {page: 1, limit: 20},
    });
    const next = response.ok && response.data ? response.data.data ?? [] : [];
    setSeasons(next);
    setSeasonIndex(0);
    const firstSeasonEpisodes = [...(next[0]?.episodes ?? [])].sort(
      (a, b) => Number(a.episodeNumber) - Number(b.episodeNumber),
    );
    setEpisode(firstSeasonEpisodes[0] ?? null);
    setLoading(false);
  }, [content._id]);

  useEffect(() => { void load(); }, [load]);

  const season = seasons[seasonIndex];
  const episodes = useMemo(
    () => [...(season?.episodes ?? [])].sort(
      (a, b) => Number(a.episodeNumber) - Number(b.episodeNumber),
    ),
    [season],
  );
  const seasonCanView = content.vidClass === 'free' || Boolean(season?.canView);
  const {connected, busy, displayPrice, prepare, purchase} = useStorePurchase(load);

  useEffect(() => {
    if (!connected || !season?._id || seasonCanView) return;
    void prepare({videoId: content._id, seasonId: season._id});
  }, [connected, content._id, prepare, season?._id, seasonCanView]);

  const playEpisode = async (selected: IEpisode) => {
    setEpisode(selected);
    setPlaying(true);
    const response = await fetchVODSource(selected._id, 'episode');
    const source = response.ok ? response.data?.data?.source?.trim() : '';
    if (!source) { setPlaying(false); return; }
    navigation.navigate(routes.FULL_SCREEN_VIDEO, {
      videoURL: source,
      type: 1,
      title: `${content.title} · Episode ${selected.episodeNumber}`,
      coverImg: content.portraitPhoto,
      _id: selected._id,
      vertical: true,
    });
    setPlaying(false);
  };

  const shareContent = async () => {
    await Share.open({
      title: content.title,
      subject: `Watch ${content.title} on Reeplay`,
      message: `Watch “${content.title}” on Reeplay.`,
      url: buildShareUrl('series', content._id),
      failOnCancel: false,
    }).catch(() => undefined);
  };

  return (
    <AppScreen edges={[]} containerStyle={styles.screen}>
      <View style={[styles.hero, {height: Math.min(height * 0.67, width * 1.22)}]}>
        <AppImage source={{uri: content.portraitPhoto || content.landscapePhoto, priority: FastImage.priority.high}} style={StyleSheet.absoluteFillObject} resizeMode={FastImage.resizeMode.cover} />
        <View style={styles.heroShade} />
        <Pressable onPress={() => navigation.goBack()} style={styles.back}><ArrowLeft width={18} height={18} /></Pressable>
        <View style={styles.brandLockup}><AppText style={styles.brand}>REEPLAY</AppText><AppText style={styles.verticalLabel}>VERTICAL SERIES</AppText></View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Share ${content.title}`} onPress={() => void shareContent()} style={styles.share}><ShareIcon width={18} height={18} /></Pressable>
        <View style={styles.heroCopy}>
          <AppText style={styles.kicker}>VERTICAL SERIES</AppText>
          <AppText style={styles.title}>{content.title}</AppText>
          <AppText style={styles.tagline} numberOfLines={2}>{content.subtitle || content.description}</AppText>
        </View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <View style={styles.sectionHeader}><AppText style={styles.sectionEyebrow}>EPISODES</AppText>{loading ? <ActivityIndicator color={colors.RED} /> : null}</View>
        {seasons.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasonRow}>{seasons.map((item, index) => <Pressable key={item._id} onPress={() => {setSeasonIndex(index); setEpisode([...item.episodes ?? []].sort((a, b) => Number(a.episodeNumber) - Number(b.episodeNumber))[0] ?? null);}} style={[styles.seasonChip, seasonIndex === index && styles.seasonChipActive]}><AppText style={[styles.seasonText, seasonIndex === index && styles.seasonTextActive]}>Season {item.serial_number}</AppText></Pressable>)}</ScrollView> : null}
        {season && content.vidClass !== 'free' ? (
          <View style={styles.purchaseRow}>
            <View>
            <AppText style={styles.purchaseTitle}>Season {season.serial_number}</AppText>
            </View>
            {seasonCanView ? <AppText style={styles.unlocked}>UNLOCKED</AppText> : <Pressable accessibilityRole="button" accessibilityLabel={displayPrice ? `Buy season for ${displayPrice}` : 'Loading season price'} disabled={busy || !displayPrice} onPress={() => void purchase({videoId: content._id, seasonId: season._id})} style={[styles.purchaseButton, (busy || !displayPrice) && styles.purchaseButtonDisabled]}><AppText style={styles.purchasePrice}>{displayPrice || 'Loading…'}</AppText></Pressable>}
          </View>
        ) : null}
        <View style={styles.episodeList}>{episodes.map(item => <Pressable key={item._id} onPress={() => void playEpisode(item)} style={[styles.episode, episode?._id === item._id && styles.episodeActive]}><View style={styles.episodeNumber}><AppText style={styles.numberText}>{String(item.episodeNumber).padStart(2, '0')}</AppText></View><View style={styles.episodeCopy}><AppText style={styles.episodeTitle} numberOfLines={1}>{item.title || `Episode ${item.episodeNumber}`}</AppText><AppText style={styles.episodeDescription} numberOfLines={1}>{item.description}</AppText></View><PlayVideoIcon width={20} height={20} /></Pressable>)}</View>
        {!loading && episodes.length === 0 ? <AppText style={styles.empty}>Episodes will appear here when this season is published.</AppText> : null}
        {playing ? <AppText style={styles.loadingText}>Preparing episode…</AppText> : null}
      </ScrollView>
    </AppScreen>
  );
};

export default VerticalPreviewScreen;

const styles = StyleSheet.create({
  screen: {backgroundColor: '#070707', paddingHorizontal: 0, paddingBottom: 0},
  hero: {backgroundColor: '#111', overflow: 'hidden'},
  heroShade: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.3)'},
  back: {alignItems: 'center', height: 36, justifyContent: 'center', left: 16, position: 'absolute', top: 48, width: 30},
  brandLockup: {left: 56, position: 'absolute', top: 48},
  brand: {color: '#fff', fontSize: 12, fontWeight: '800', letterSpacing: 2.5},
  verticalLabel: {color: 'rgba(255,255,255,0.78)', fontSize: 9, fontWeight: '700', letterSpacing: 1.25, marginTop: 4},
  share: {alignItems: 'center', backgroundColor: 'transparent', height: 36, justifyContent: 'center', position: 'absolute', right: 16, top: 48, width: 36},
  heroCopy: {bottom: 24, left: 22, position: 'absolute', right: 22},
  kicker: {color: '#ff5656', fontSize: 10, fontWeight: '800', letterSpacing: 1.5},
  title: {color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 6},
  tagline: {color: 'rgba(255,255,255,0.76)', fontSize: 13, lineHeight: 19, marginTop: 8},
  body: {padding: 22, paddingBottom: 50, paddingTop: 34},
  sectionHeader: {alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between'},
  sectionEyebrow: {color: '#ff5656', fontSize: 10, fontWeight: '800', letterSpacing: 1.4},
  seasonRow: {gap: 8, paddingVertical: 18},
  seasonChip: {borderColor: 'rgba(255,255,255,0.15)', borderRadius: 20, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 9},
  seasonChipActive: {backgroundColor: colors.RED, borderColor: colors.RED},
  seasonText: {color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: '700'},
  seasonTextActive: {color: '#fff'},
  episodeList: {gap: 10, marginTop: 16},
  episode: {alignItems: 'center', backgroundColor: '#111', borderColor: 'rgba(255,255,255,0.08)', borderRadius: 16, borderWidth: 1, flexDirection: 'row', minHeight: 72, paddingHorizontal: 12},
  episodeActive: {borderColor: 'rgba(255,70,70,0.6)'},
  episodeNumber: {alignItems: 'center', backgroundColor: 'rgba(238,39,38,0.14)', borderRadius: 11, height: 42, justifyContent: 'center', width: 42},
  numberText: {color: '#ff5656', fontSize: 13, fontWeight: '800'},
  episodeCopy: {flex: 1, marginHorizontal: 12},
  episodeTitle: {color: '#fff', fontSize: 14, fontWeight: '800'},
  episodeDescription: {color: 'rgba(255,255,255,0.5)', fontSize: 11, marginTop: 5},
  empty: {color: 'rgba(255,255,255,0.55)', fontSize: 13, marginTop: 25, textAlign: 'center'},
  loadingText: {color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 18, textAlign: 'center'},
  purchaseRow: {alignItems: 'center', backgroundColor: '#151515', borderColor: 'rgba(255,255,255,0.08)', borderRadius: 16, borderWidth: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 14, paddingVertical: 12},
  purchaseTitle: {color: '#fff', fontSize: 13, fontWeight: '800'},
  purchaseSubtitle: {color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 4},
  purchaseButton: {backgroundColor: colors.RED, borderRadius: 18, minWidth: 70, paddingHorizontal: 13, paddingVertical: 9},
  purchaseButtonDisabled: {opacity: 0.6},
  purchasePrice: {color: '#fff', fontSize: 12, fontWeight: '800', textAlign: 'center'},
  unlocked: {color: '#73e6a1', fontSize: 10, fontWeight: '800', letterSpacing: 0.7},
});
