import {StatusBar} from 'react-native';
import React, {useEffect, useRef, useState} from 'react';
import {AppScreen, AppView} from '@/components';
import colors from '@/configs/colors';
import useToggle from '@/Hooks/useToggle';
import {useRoute} from '@react-navigation/native';
import {PreviewScreenRoute} from '@/types/typings';
import {useAppSelector} from '@/Hooks/reduxHook';
import {selectUserProfilePic} from '@/store/slices/userSlice';
import {IReplyDetails} from '@/types/api/comment.types';
import {IDownloadData} from '@/types/api/content.types';
import {useCommentHook} from './utils/commentHook';
import {OrientationInjectedProps} from '@/components/OrientationWrapper';
import DownloadFullscreenModalPlayer from '../Download/FullscreenModalPlayer';
import PreviewCommentPanel from './components/PreviewCommentPanel';
import PreviewTitleBar from './components/PreviewTitleBar';
import PreviewStatsRow from './components/PreviewStatsRow';
import PreviewHero from './components/PreviewHero';
import PreviewRatingPanel from './components/PreviewRatingPanel';
import PreviewDetailsBody from './components/PreviewDetailsBody';
import PreviewPortraitScroll from './components/PreviewPortraitScroll';
import {usePreviewActions} from './hooks/usePreviewActions';
import {usePreviewDownload} from './hooks/usePreviewDownload';
import {usePreviewExitCover} from './hooks/usePreviewExitCover';
import {requireRegisteredUser} from '@/Utils/guestAccess';
import ToastNotification from '@/components/ToastNotifications';
import {fetchVODSource} from '@/api/content.api';
import {useStorePurchase} from '@/Hooks/useStorePurchase';

const PreviewScreen = ({
  isFullscreen,
  makeFullscreen,
  makePortrait,
}: OrientationInjectedProps) => {
  const userPic = useAppSelector(selectUserProfilePic);
  const [loading_r, setLoading_r] = useState(false);
  const [addRatting, setAddRating] = useToggle(false);
  const [isComment, setIsComment] = useState(false);
  const route = useRoute<PreviewScreenRoute>();
  const [replyDetails, setRepliesDetails] = useState<IReplyDetails | null>(
    null,
  );
  const [commentTxt, setCommentTxt] = useState('');
  const [rating, setRating] = useState(0);
  const [seeMore, setSeeMore] = useState(false);
  const [isFullscreenContent, setFullscreenContent] =
    useState<IDownloadData | null>(null);
  const [isResolvingPlayback, setIsResolvingPlayback] = useState(false);
  const autoPlayAttemptedRef = useRef(false);

  const {showExitCover, headerMountKey} = usePreviewExitCover(isFullscreen);

  const {
    previewContent,
    addWatchList_boolean,
    loading,
    commentCount,
    vodRating,
    accessStatus,
    contentType,
    contentPrice,
    handleAddRating,
    handleAddWatchList,
    handleShare,
    getCommentCount,
    markAccessGranted,
  } = usePreviewActions({
    isFullscreen,
    isComment,
    rating,
    setRating,
    setLoading_r,
  });

  const {isDownloaded, isDownloading, downloadPercentage, handleDownload} =
    usePreviewDownload(previewContent);

  const content = route.params.content;
  const autoPlayMain = route.params.autoPlayMain === true;
  const {
    connected: storeConnected,
    displayPrice: storeDisplayPrice,
    prepare: prepareStorePurchase,
    purchase: purchaseFromStore,
  } = useStorePurchase(markAccessGranted);

  useEffect(() => {
    if (
      storeConnected &&
      previewContent.vidClass !== 'free' &&
      previewContent.type !== 'series'
    ) {
      void prepareStorePurchase({videoId: previewContent._id});
    }
  }, [
    prepareStorePurchase,
    previewContent._id,
    previewContent.type,
    previewContent.vidClass,
    storeConnected,
  ]);

  const {addCommentFunc, loading: loadingComment} = useCommentHook({
    handleFinalFunc: () => getCommentCount(),
    resetFunc: () => [setCommentTxt(''), setRepliesDetails(null)],
    text: commentTxt,
    vodId: previewContent._id,
    ...(replyDetails && {
      parentCommentId: replyDetails.commentId,
      parentReplyId: replyDetails.replyId,
      reply: true,
    }),
  });

  useEffect(() => {
    if (!isFullscreen) {
      setFullscreenContent(null);
    }
  }, [isFullscreen]);

  const handleWatchPress = async () => {
    if (accessStatus) {
      if (isResolvingPlayback) return;

      // Series main playback starts from an episode card, where the episode
      // source and progress metadata are already available.
      if (previewContent.type === 'series') {
        ToastNotification('info', 'Select an episode to start watching.');
        return;
      }

      try {
        setIsResolvingPlayback(true);
        const response = await fetchVODSource(previewContent._id, 'vod');
        const source = response.ok ? response.data?.data?.source?.trim() : '';

        if (!source) {
          ToastNotification(
            'error',
            response.data?.message ||
              'This video is not ready to play. Please try again shortly.',
          );
          return;
        }

        setFullscreenContent({
          _id: previewContent._id,
          title: previewContent.title,
          pg: previewContent.pg,
          landscapePhoto: previewContent.landscapePhoto,
          portraitPhoto: previewContent.portraitPhoto,
          video: source,
          castVideo: source,
          size: null,
          desc: previewContent.description,
          type: previewContent.type,
          vidClass: previewContent.vidClass,
          viewsCount: previewContent.viewsCount,
          playbackRole: 'main',
          releaseYear: previewContent.releaseDate,
          runtime: previewContent.runtime,
          isReeplayOriginal: previewContent.isReeplayOriginal,
        });
        makeFullscreen();
      } catch {
        ToastNotification(
          'error',
          'Unable to prepare this video. Check your connection and try again.',
        );
      } finally {
        setIsResolvingPlayback(false);
      }
      return;
    }
    if (!requireRegisteredUser()) return;
    if (previewContent.type === 'series') {
      ToastNotification('info', 'Choose a season below to unlock it.');
      return;
    }
    await purchaseFromStore({videoId: previewContent._id});
  };

  useEffect(() => {
    if (
      !autoPlayMain ||
      autoPlayAttemptedRef.current ||
      !accessStatus ||
      !previewContent._id ||
      previewContent.type === 'series' ||
      isFullscreen
    ) {
      return;
    }

    autoPlayAttemptedRef.current = true;
    void handleWatchPress();
    // This is a one-shot route intent. Playback state changes must not replay it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlayMain, accessStatus, isFullscreen, previewContent._id, previewContent.type]);

  return (
    <>
      {!(isFullscreenContent && isFullscreen) && (
        <AppScreen
          isFullscreen={isFullscreen}
          containerStyle={{
            position: 'relative',
            paddingBottom: 0,
            paddingHorizontal: 0,
            flex: 1,
          }}
          className="bg-black">
          <StatusBar
            hidden={isFullscreen}
            translucent
            backgroundColor={colors.DEEP_BLACK}
          />

          <PreviewHero
            isFullscreen={isFullscreen}
            headerMountKey={headerMountKey}
            showExitCover={showExitCover}
            previewContent={previewContent}
            onToggleFullscreen={
              isFullscreen ? makePortrait : makeFullscreen
            }
            suppressTrailerPlayback={autoPlayMain}
          />

          {!isFullscreen && (
            <>
              <AppView style={{flex: 1}}>
                <PreviewTitleBar
                  previewContent={previewContent}
                  loading={loading}
                  inWatchlist={addWatchList_boolean}
                  onWatchlist={handleAddWatchList}
                  onShare={handleShare}
                />

                {!addRatting && (
                  <PreviewStatsRow
                    previewContent={previewContent}
                    commentCount={commentCount}
                    accessStatus={accessStatus}
                    onRate={() => {
                      if (!requireRegisteredUser()) return;
                      if (!accessStatus) {
                        ToastNotification(
                          'info',
                          'Watch access is required before rating this title.',
                        );
                        return;
                      }
                      setIsComment(false);
                      setAddRating();
                    }}
                    onToggleComments={() => setIsComment(!isComment)}
                  />
                )}

                <PreviewPortraitScroll
                  isComment={isComment}
                  showingRating={addRatting}
                  commentPanel={
                    isComment ? (
                      <PreviewCommentPanel
                        commentCount={commentCount}
                        commentTxt={commentTxt}
                        setCommentTxt={setCommentTxt}
                        replyDetails={replyDetails}
                        setRepliesDetails={setRepliesDetails}
                        userPic={userPic}
                        vodId={previewContent._id}
                        loadingComment={loadingComment}
                        addCommentFunc={addCommentFunc}
                        onClose={() => setIsComment(false)}
                      />
                    ) : null
                  }
                  ratingPanel={
                    <PreviewRatingPanel
                      rating={rating}
                      setRating={setRating}
                      previewContent={previewContent}
                      vodRating={vodRating}
                      loading={loading_r}
                      onSubmit={async () => {
                        const saved = await handleAddRating();
                        if (saved) setAddRating();
                      }}
                      onClose={setAddRating}
                    />
                  }
                  detailsBody={
                    <PreviewDetailsBody
                      content={content}
                      previewContent={previewContent}
                      contentType={contentType}
                      contentPrice={
                        !accessStatus && previewContent.type !== 'series'
                          ? storeDisplayPrice
                          : contentPrice
                      }
                      seeMore={seeMore}
                      setSeeMore={setSeeMore}
                      isDownloaded={isDownloaded}
                      isDownloading={isDownloading}
                      downloadPercentage={downloadPercentage}
                      accessStatus={accessStatus}
                      onDownload={handleDownload}
                      onWatch={handleWatchPress}
                      makeFullscreen={makeFullscreen}
                      setFullscreenContent={setFullscreenContent}
                    />
                  }
                />
              </AppView>

            </>
          )}
        </AppScreen>
      )}

      {isFullscreenContent && isFullscreen && (
        <DownloadFullscreenModalPlayer
          isFullscreen={isFullscreen}
          content={isFullscreenContent}
          onChangeContent={setFullscreenContent}
          minimalUi
          enableMainContentAds={isFullscreenContent.playbackRole === 'main'}
          setFullscreen={() =>
            isFullscreen
              ? [makePortrait(), setFullscreenContent(null)]
              : makeFullscreen()
          }
        />
      )}
    </>
  );
};

export default PreviewScreen;
