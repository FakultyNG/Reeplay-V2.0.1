import {
  View,
  Animated,
  Dimensions,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import React, { Fragment, useCallback, useEffect, useState } from 'react';
import FastImage from 'react-native-fast-image';
import {
  AppButton,
  AppText,
  AppView,
  ContentAccessBadge,
} from '@/components';
import Size from '@/Utils/useResponsiveSize';
import colors from '@/configs/colors';
import {InfoIcon, SmPlayIcon} from '@/assets/icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import routes from '@/navigation/routes';
import { previewContentType, RootNav } from '@/navigation/AppNavigator';
import LinearGradient from 'react-native-linear-gradient';
import { AnimatedLin } from '../homeShared';
import { FadeIn, FadeOut } from 'react-native-reanimated';
import { ILiveContent, IVODContent } from '@/types/api/content.types';
import AppModal from '@/components/AppModal';
import LiveInfoModal from '@/Screens/Live/components/LiveInfoModal';
import { useAppDispatch } from '@/Hooks/reduxHook';
import { setPreviewContent } from '@/store/slices/previewContentSlice';
import {
  fetchSeasonsForSeries,
  hasPaidContentStatus,
} from '@/api/content.api';
import { getWatchTag } from '@/Utils/contentUtils';
import { setFullVideoProps } from '@/store/slices/fullScreenVideo.slice';
import {requireRegisteredUser} from '@/Utils/guestAccess';
import {useStorePurchase} from '@/Hooks/useStorePurchase';
import {normalizeSeriesSeasons} from '@/Utils/seriesContent';
import type {StorePriceTarget} from '@/Utils/storePricing';

const ITEM_WIDTH = Size.getWidth() * 0.88;
const WIDTH = Dimensions.get('window').width;


interface Props {
  item: IVODContent | ILiveContent;
  translate?: Animated.AnimatedInterpolation<string | number>;
  currentIndex: boolean;
  live?: boolean;
  colors: string[];
  watchLive?:() => void
   handleVODPlay?: () => Promise<void>
}

const Caurosel = ({
  item,
  colors: colorsArr,
  currentIndex,
  live,
  watchLive,
  handleVODPlay
}: Props) => {
  const { navigate } = useNavigation<RootNav>();
  const [imgLoad, setImgLoad] = useState<boolean>(false);
  const [posterUri, setPosterUri] = useState(
    'adminId' in item ? item.portraitPhoto || item.landscapePhoto : '',
  );
  const [modal, setModal] = useState<string|null>(null);
  const isFocused = useIsFocused();
  const dispatch = useAppDispatch()
  const [contentIsPaid, setContentIsPaid] = useState<boolean>(item && 'adminId' in item ? false : !!(item as ILiveContent)?.canView)
  const [featuredSeasonId, setFeaturedSeasonId] = useState<string | null>(null);
  const [isResolvingPlayback, setIsResolvingPlayback] = useState(false);
  const isSeriesContent =
    !live &&
    'adminId' in item &&
    (item.type ?? '').toLowerCase().includes('series');

  const handleContentStatusUpdate = useCallback(async () => {
            if (!item?._id) {
              setContentIsPaid(false);
              return;
            }
            if (isSeriesContent) {
              // Series access is purchased per season, so resolve the featured
              // card against the season represented by its play/purchase button.
              if (!featuredSeasonId) {
                setContentIsPaid(false);
                return;
              }
              const res = await hasPaidContentStatus({
                contentType: 'season',
                _id: featuredSeasonId,
              });
              setContentIsPaid(Boolean(res.ok && res.data?.data?.canView));
            } else if(item.vidClass === 'free'){
              setContentIsPaid(true);
            }else{
              const res = await hasPaidContentStatus({contentType: live ?'live':'vod', _id:item._id})
              if(res.ok && res.data){
                setContentIsPaid(res.data.data.canView)
              } else {
                // Silent fail on home hero — toasting here spams FAILED for every carousel slide.
                setContentIsPaid(false);
              }
            }
          }, [featuredSeasonId, isSeriesContent, item, live]);

  const handlePurchaseGranted = useCallback(
    (target: StorePriceTarget) => {
      if (
        target.videoId === item._id &&
        (!isSeriesContent || target.seasonId === featuredSeasonId)
      ) {
        setContentIsPaid(true);
      }
    },
    [featuredSeasonId, isSeriesContent, item._id],
  );

  const {
    displayPrice: storeDisplayPrice,
    prepare: prepareStorePurchase,
    purchase: purchaseFromStore,
  } = useStorePurchase(handlePurchaseGranted);

   useEffect(() => {
     if (!item) {
       setImgLoad(false);
       return;
     }
    if (isFocused) {
      handleContentStatusUpdate();
    }
  }, [handleContentStatusUpdate, isFocused, item]);

  useEffect(() => {
    if (!isSeriesContent || !('adminId' in item) || item.vidClass === 'free') {
      setFeaturedSeasonId(null);
      return;
    }

    let active = true;
    setFeaturedSeasonId(null);
    void fetchSeasonsForSeries({
      _id: item._id,
      pagination: {page: 1, limit: 50},
    }).then(response => {
      if (!active || !response.ok || !response.data?.data?.length) return;
      const firstSeason = normalizeSeriesSeasons(response.data.data).sort(
        (a, b) => a.serial_number - b.serial_number,
      )[0];
      setFeaturedSeasonId(firstSeason?._id ?? null);
    });

    return () => {
      active = false;
    };
  }, [isSeriesContent, item]);

  useEffect(() => {
    if (
      live ||
      !('adminId' in item) ||
      item.vidClass === 'free' ||
      contentIsPaid
    ) return;
    if (isSeriesContent) {
      if (featuredSeasonId) {
        void prepareStorePurchase({
          videoId: item._id,
          seasonId: featuredSeasonId,
        });
      }
      return;
    }
    void prepareStorePurchase({videoId: item._id});
  }, [
    contentIsPaid,
    featuredSeasonId,
    isSeriesContent,
    item,
    live,
    prepareStorePurchase,
  ]);

  useEffect(() => {
    if ('adminId' in item) {
      setPosterUri(item.portraitPhoto || item.landscapePhoto);
    }
  }, [item]);

  const displayImageUri =
    item && live && 'start' in item ? item.coverPhoto ?? '' : posterUri;

  useEffect(() => {
    if (!displayImageUri) {
      setImgLoad(false);
      return;
    }

    setImgLoad(true);
    // A failed native image callback must never leave an endless loader over
    // otherwise usable featured controls.
    const timeout = setTimeout(() => setImgLoad(false), 6000);
    return () => clearTimeout(timeout);
  }, [displayImageUri]);

  if (!item) {
    return <View style={{width: WIDTH, height: 410}} />;
  }

  const title = item.title ?? '';
  const contentType = item.type ?? '';
  const isMusicVideo =
    !live &&
    contentType.toLowerCase().replace(/[\s_-]+/g, '-') === 'music-video';
  const artistName =
    'adminId' in item ? item.artistName?.trim() : undefined;
  const openPreview = () => {
    dispatch(setPreviewContent(item as IVODContent));
    navigate(routes.PREVIEW_SCREEN, {
      content: contentType.toLowerCase().includes('series')
        ? previewContentType['tv series']
        : contentType.toLowerCase().includes('video')
          ? previewContentType['music video']
          : previewContentType.film,
      videoURL: 'adminId' in item ? item.trailer ?? '' : '',
    });
  };

  const openPaywallOrPlay = async () => {
    if (isResolvingPlayback) return;
    if (isSeriesContent) {
      if (item.vidClass === 'free' && handleVODPlay) {
        try {
          setIsResolvingPlayback(true);
          await handleVODPlay();
        } finally {
          setIsResolvingPlayback(false);
        }
        return;
      }
      openPreview();
      return;
    }
    if (contentIsPaid) {
      if (live) {
        watchLive?.();
        dispatch(setFullVideoProps(item));
        return;
      }
      if (handleVODPlay) {
        try {
          setIsResolvingPlayback(true);
          await handleVODPlay();
        } finally {
          setIsResolvingPlayback(false);
        }
      }
      return;
    }
    if (!requireRegisteredUser()) return;
    if (!live && 'adminId' in item) {
      void purchaseFromStore({videoId: item._id});
      return;
    }
    navigate(routes.MAIN, {
      screen: routes.SUBSCRIPTION_SCREEN,
      params: {
        tab: getWatchTag(item.vidClass, live ?? false),
        currency: item.currency,
        amount: `${item.amount}`,
        stage: 'paymentSummary',
        metadata: live ? {liveId: item._id} : {videoId: item._id},
      },
    });
  };

  return (
    <Animated.View
      style={{
        width: WIDTH,
        position: 'relative',
        alignItems: 'center',
        overflow: 'hidden',
        flex: 1,
        flexGrow: 2,
      }}>
      {!live && colorsArr.length > 0 && (
        <AppView
          style={{width: ITEM_WIDTH, height: '55%', bottom: -1}}
          className="overflow-hidden absolute z-[1] rounded-b-[7px]"
          pointerEvents="none">
          <LinearGradient
            colors={colorsArr}
            locations={[0, 0.35, 0.75, 1]}
            style={{
              width: ITEM_WIDTH,
              height: '100%',
            }}
          />
        </AppView>
      )}

      {live && currentIndex && (
        <AnimatedLin
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(300)}
          colors={['transparent', 'rgba(0, 0, 0, 0.8)', 'rgb(0, 0, 0)']}
          style={[
            {
              bottom: -1,
              zIndex: 1,
              width: ITEM_WIDTH,
              position: 'absolute',
              height: '60%',
            },
          ]}
        />
      )}

      {imgLoad && (
        <AppView className="absolute w-full h-full items-center justify-center z-10">
          <ActivityIndicator size={'large'} color={colors.RED} />
        </AppView>
      )}

      {(live && 'start' in item && item.coverPhoto) && (
        <FastImage
          source={{
            uri: item.coverPhoto,
            priority: FastImage.priority.high,
            cache: FastImage.cacheControl.immutable,
          }}
          onLoadEnd={() => setImgLoad(false)}
          onError={() => setImgLoad(false)}
          style={{
            width: ITEM_WIDTH,
            position: 'absolute',
            height: '100%',
            borderRadius: 7,
          }}
        />
      )}

      {("adminId" in item && !live) && <FastImage
        source={{
          uri: posterUri,
          priority: FastImage.priority.high,
          cache: FastImage.cacheControl.immutable,
        }}
        onLoadEnd={() => setImgLoad(false)}
        onError={() => {
          if (
            posterUri === item.portraitPhoto &&
            item.landscapePhoto &&
            item.landscapePhoto !== item.portraitPhoto
          ) {
            setPosterUri(item.landscapePhoto);
            return;
          }
          setImgLoad(false);
        }}
        style={{
          width: ITEM_WIDTH,
          position: 'absolute',
          height: '100%',
          borderRadius: 7,
        }}
      />}

      <AppView className="absolute bottom-4 z-10 items-center">
        <View className='flex-row items-center gap-x-1.5 mb-1'>
        {live && <TouchableOpacity
        activeOpacity={.7}
        // onPress={() => } TODO: ADD DESCRIPTION MODAL
        >
        <ContentAccessBadge
          contentType={item.vidClass}
          isReeplayOriginal={item.isReeplayOriginal}
        />
        </TouchableOpacity>}
        <AppText className="text-white text-sm uppercase font-MANROPE_400 mt-[2px]">
          {contentType}
        </AppText>
        </View>
        <AppText
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
          style={{
            maxWidth: ITEM_WIDTH - Size.calcWidth(24),
            fontSize: Math.min(40, Math.max(26, Size.calcWidth(40))),
            lineHeight: Math.min(49, Math.max(32, Size.calcWidth(49))),
            textShadowColor: 'rgba(0, 0, 0, 0.9)',
            textShadowOffset: {width: 0, height: 2},
            textShadowRadius: 7,
          }}
          className="font-LEXEND_700 text-white mb-1 text-center">
          {title}
        </AppText>
        {!live && (
          <AppView className="flex-row items-center justify-center">
            {isMusicVideo ? (
              artistName ? (
                <AppText className="font-ROBOTO_400 text-sm text-grey_200">
                  {artistName}
                </AppText>
              ) : null
            ) : (
              'adminId' in item &&
              Array.isArray(item.genre) &&
              item.genre.map((tag, i) => {
                return (
                  <Fragment key={tag?._id ?? i}>
                    <AppText className="font-ROBOTO_400 text-sm text-grey_200">
                      {tag?.name}
                    </AppText>
                    {i !== item.genre.length - 1 && (
                      <AppView className="w-1.5 h-1.5 rounded-full bg-white mt-[2.5px] mx-1.5" />
                    )}
                  </Fragment>
                );
              })
            )}
          </AppView>
        )}

        <AppView className="flex-row items-center justify-center mt-1.5">
          <AppButton
            bgColor={live ? colors.GREY_600 : colors.RED}
            onPress={() => (!live ? openPreview() : setModal('live'))}
            replaceDefaultContent={
                <InfoIcon />
            }
            style={{
              width: Size.calcHeight(85),
              borderRadius: 4,
              borderTopRightRadius: 0,
              borderBottomRightRadius: 0,
              marginRight: 2,
              paddingVertical: 17.5,
            }}
          />
          <AppButton
            bgColor={colors.RED}
            onPress={() => void openPaywallOrPlay()}
            isDisable={isResolvingPlayback}
            style={{
              width: Size.calcHeight(152),
              borderRadius: 4,
              borderTopLeftRadius: 0,
              borderBottomLeftRadius: 0,
              paddingVertical: 17,
            }}
            replaceDefaultContent={
              <AppView className="flex-row items-center justify-center">
                {isResolvingPlayback ? (
                  <ActivityIndicator size="small" color={colors.WHITE} />
                ) : !contentIsPaid &&
                !(isSeriesContent && item.vidClass === 'free') ? (
                  <AppText className="text-[15px] text-white font-ROBOTO_700">
                    {isSeriesContent
                      ? storeDisplayPrice
                      : live
                      ? `${item.currency ?? ''}${item.amount ?? ''}`
                      : storeDisplayPrice}
                  </AppText>
                ) : (
                  <>
                    <SmPlayIcon />
                    <AppText className="text-[15px] text-white font-ROBOTO_700 ml-[10px]">
                      {live ? 'Watch' : 'Play'}
                    </AppText>
                  </>
                )}
              </AppView>
            }
          />
        </AppView>
      </AppView>

      <AppModal 
        isModalVisible={modal !== null}
        handleClose={() => setModal(null)}
        style={{padding:0, margin:0, marginLeft:0, height:Size.hp(50)}}
        hideCloseBtn
        hideLoge
        replaceDefaultContent={
          <>
          {modal === 'live' && <LiveInfoModal 
              item={item}
              handleClose={() => setModal(null)}
              isBanner
            />
          }
          </>
        }
      />
    </Animated.View>
  );
};

export default Caurosel;
