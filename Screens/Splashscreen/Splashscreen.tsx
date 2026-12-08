import {
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useNavigation} from '@react-navigation/native';
import {SplashScreenProps} from '@/types/typings';
import routes from '@/navigation/routes';
import {useAppDispatch} from '@/Hooks/reduxHook';
import {setCredentials} from '@/store/slices/userSlice';
import {HAS_SET_NEWPIN} from '../authentication/GetStartedScreen';
import LottieView from 'lottie-react-native';
import {authGet, authSet, AUTH_MMKV_KEYS} from '@/Utils/authMmkv';
import {useAppPersistStore} from '@/store/zustand.store';
import {preloadStartupContent} from '@/Utils/startupContentBootstrap';
import {
  recordStartupFailure,
  recordStartupStage,
} from '@/Utils/startupDiagnostics';
import {preloadWelcomeAds} from '@/Utils/welcomeAdBootstrap';
import Video from 'react-native-video';
import {
  getCachedSplashSound,
  refreshSplashSoundCache,
} from '@/Utils/splashSound';

export const HAS_ONBOARD = AUTH_MMKV_KEYS.HAS_ONBOARD;
export const hasUserDetails = AUTH_MMKV_KEYS.USER;
const HAS_LOCK_APP = AUTH_MMKV_KEYS.HAS_LOCK_APP;

const Splashscreen = () => {
  const navigation = useNavigation<SplashScreenProps>();
  const dispatch = useAppDispatch();
  const setIsSessionExpired = useAppPersistStore(s => s.setIsSessionExpired);
  const hasNavigated = useRef(false);
  const splashDeadlineReached = useRef(false);
  const animationRef = useRef<LottieView>(null);
  const splashSound = useRef(getCachedSplashSound()).current;
  const [animationReady, setAnimationReady] = useState(false);
  const [audioReady, setAudioReady] = useState(!splashSound.enabled);
  const [playIntro, setPlayIntro] = useState(false);

  const replaceWith = useCallback((destination: 'auth' | 'onboarding', reason: string) => {
    if (hasNavigated.current) return;

    recordStartupStage(`splash_replace_${destination}_requested`);

    try {
      hasNavigated.current = true;
      if (destination === 'auth') {
        navigation.replace(routes.AUTH);
      } else {
        navigation.replace(routes.ONBOARDING_SCREEN);
      }
      recordStartupStage(`splash_replace_${destination}_returned`);
      recordStartupStage(`splash_navigation_reason_${reason}`);
    } catch (error) {
      hasNavigated.current = false;
      recordStartupFailure('splash_navigation_replace', error);
    }
  }, [navigation]);

  const handleNav = useCallback(async () => {
    if (hasNavigated.current) return;

    recordStartupStage('splash_auth_state_read_started');
    try {
      const hasOnboard = await authGet(HAS_ONBOARD);
      recordStartupStage('splash_auth_state_read_finished');
      if (hasOnboard) {
        recordStartupStage('splash_to_auth');
        replaceWith('auth', 'stored_state');
      } else {
        await authSet(HAS_ONBOARD, 'true');
        recordStartupStage('splash_to_onboarding');
        replaceWith('onboarding', 'stored_state');
      }
    } catch (error) {
      // A storage failure must not replay onboarding for an existing install.
      // The normal first-install path above remains the only path that opens it.
      recordStartupFailure('splash_navigation_state', error);
      replaceWith('auth', 'storage_error');
    }
  }, [replaceWith]);

  async function setDefaultLockState() {
    const lockState = await authGet(HAS_LOCK_APP);
    if (!lockState) {
      await authSet(HAS_LOCK_APP, 'true');
    }
  }

  useEffect(() => {
    recordStartupStage('splash_mounted');
    return () => recordStartupStage('splash_unmounted');
  }, []);

  useEffect(() => {
    // Never show session modal on splash / public bootstrap.
    setIsSessionExpired(false);

    const getUser = async () => {
      const user = await authGet(hasUserDetails);
      if (user) {
        const userDetails = JSON.parse(user);
        dispatch(setCredentials(userDetails));
        if (userDetails.profile.pin) {
          await authSet(HAS_SET_NEWPIN, userDetails.profile.pin);
        }
      }
    };

    void getUser().catch(error =>
      recordStartupFailure('splash_user_restore', error),
    );
    void setDefaultLockState().catch(error =>
      recordStartupFailure('splash_lock_state', error),
    );
    // Do not await this: public home data warms while the animation plays and
    // navigation remains controlled only by the local splash asset.
    preloadStartupContent().catch(() => {
      // Startup remains cache-first when the network is unavailable.
    });
    if (Platform.OS === 'ios') void preloadWelcomeAds();
    // Cache admin changes for the next launch. Startup always uses the last
    // known local setting and never waits on a network request.
    void refreshSplashSoundCache().catch(() => undefined);
  }, [dispatch, setIsSessionExpired]);

  useEffect(() => {
    if (!splashSound.enabled || audioReady) return;
    const audioLoadDeadline = setTimeout(() => setAudioReady(true), 700);
    return () => clearTimeout(audioLoadDeadline);
  }, [audioReady, splashSound.enabled]);

  useEffect(() => {
    if (!animationReady || !audioReady || playIntro) return;
    setPlayIntro(true);
    requestAnimationFrame(() => animationRef.current?.play(0, 102));
  }, [animationReady, audioReady, playIntro]);

  useEffect(() => {
    // dotLottie completion callbacks have occasionally not fired in iOS
    // release builds. Always continue after a short bounded splash interval.
    recordStartupStage('splash_timeout_armed');
    const fallback = setTimeout(() => {
      splashDeadlineReached.current = true;
      recordStartupStage('splash_timeout');
      // The deadline must be independent of an earlier MMKV/auth read. The
      // previous guarded call could not recover from a stalled first attempt.
      void handleNav();
    }, Platform.OS === 'ios' ? 6500 : 4500);
    return () => {
      clearTimeout(fallback);
      if (!splashDeadlineReached.current) {
        recordStartupStage('splash_timeout_cancelled');
      }
    };
  }, [handleNav]);

  return (
    <View style={[styles.center, styles.container]}>
      <StatusBar hidden />
      <LottieView
        ref={animationRef}
        source={require('@/assets/lottie/ReeplaySplash.lottie')}
        autoPlay={false}
        loop={false}
        speed={1}
        resizeMode="contain"
        style={styles.animation}
        onAnimationLoaded={() => {
          recordStartupStage('splash_animation_loaded');
          setAnimationReady(true);
        }}
        onAnimationFinish={() => {
          recordStartupStage('splash_animation_finished');
          void handleNav();
        }}
        onAnimationFailure={error => {
          recordStartupFailure('splash_animation', error);
          void handleNav();
        }}
      />
      {splashSound.enabled ? (
        <Video
          source={splashSound.source}
          paused={!playIntro}
          repeat={false}
          muted={false}
          volume={1}
          playInBackground={false}
          playWhenInactive={false}
          ignoreSilentSwitch="obey"
          onLoad={() => setAudioReady(true)}
          onError={() => setAudioReady(true)}
          style={styles.audio}
        />
      ) : null}
    </View>
  );
};

export default Splashscreen;

const styles = StyleSheet.create({
  center: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: '#000000',
    position: 'relative',
  },
  animation: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
    zIndex: 1,
  },
  audio: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0,
  },
});
