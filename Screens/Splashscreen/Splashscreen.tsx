import {
  Image,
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
import {
  getIOSLaunchIconVisibleAt,
  IOS_STATIC_ICON_MAX_MS,
  IOS_STATIC_ICON_MIN_MS,
} from '@/Utils/iosLaunchSequence';

export const HAS_ONBOARD = AUTH_MMKV_KEYS.HAS_ONBOARD;
export const hasUserDetails = AUTH_MMKV_KEYS.USER;
const HAS_LOCK_APP = AUTH_MMKV_KEYS.HAS_LOCK_APP;
const iosLaunchIcon = require('../../android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png');

const Splashscreen = () => {
  const navigation = useNavigation<SplashScreenProps>();
  const dispatch = useAppDispatch();
  const setIsSessionExpired = useAppPersistStore(s => s.setIsSessionExpired);
  const hasNavigated = useRef(false);
  const splashDeadlineReached = useRef(false);
  const [animationLoaded, setAnimationLoaded] = useState(false);
  const [showStaticIcon, setShowStaticIcon] = useState(Platform.OS === 'ios');
  const animationLoadedRef = useRef(false);
  const animationStartedRef = useRef(false);
  const lottieRef = useRef<LottieView>(null);

  const startIOSAnimation = useCallback((reason: string) => {
    if (Platform.OS !== 'ios' || animationStartedRef.current) return;
    animationStartedRef.current = true;
    setShowStaticIcon(false);
    recordStartupStage(`splash_animation_started_${reason}`);
    requestAnimationFrame(() => lottieRef.current?.play());
  }, []);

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
      // A corrupted/temporarily unavailable secure store must not strand the
      // user on the splash screen. Onboarding is the safest recovery route.
      recordStartupFailure('splash_navigation_state', error);
      replaceWith('onboarding', 'storage_error');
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
    if (Platform.OS !== 'ios') return undefined;

    const elapsed = Date.now() - getIOSLaunchIconVisibleAt();
    const minimumDelay = Math.max(0, IOS_STATIC_ICON_MIN_MS - elapsed);
    const maximumDelay = Math.max(0, IOS_STATIC_ICON_MAX_MS - elapsed);
    const minimumTimer = setTimeout(() => {
      recordStartupStage('ios_static_splash_minimum_elapsed');
      if (animationLoadedRef.current) startIOSAnimation('ready');
    }, minimumDelay);
    const maximumTimer = setTimeout(
      () => startIOSAnimation('deadline'),
      maximumDelay,
    );

    return () => {
      clearTimeout(minimumTimer);
      clearTimeout(maximumTimer);
    };
  }, [startIOSAnimation]);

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
  }, [dispatch, setIsSessionExpired]);

  useEffect(() => {
    // dotLottie completion callbacks have occasionally not fired in iOS
    // release builds. Always continue after a short bounded splash interval.
    recordStartupStage('splash_timeout_armed');
    const fallback = setTimeout(() => {
      splashDeadlineReached.current = true;
      recordStartupStage('splash_timeout');
      // The deadline must be independent of an earlier MMKV/auth read. The
      // previous guarded call could not recover from a stalled first attempt.
      replaceWith('onboarding', 'timeout');
    }, Platform.OS === 'ios' ? 6500 : 3500);
    return () => {
      clearTimeout(fallback);
      if (!splashDeadlineReached.current) {
        recordStartupStage('splash_timeout_cancelled');
      }
    };
  }, [replaceWith]);

  return (
    <View style={[styles.center, styles.container]}>
      <StatusBar hidden />
      {(Platform.OS === 'ios' ? showStaticIcon : !animationLoaded) && (
        <Image
          source={
            Platform.OS === 'ios'
              ? iosLaunchIcon
              : require('@/assets/images/smallLogo.png')
          }
          resizeMode="contain"
          style={[
            styles.fallbackLogo,
            Platform.OS === 'ios' && styles.iosFallbackLogo,
          ]}
        />
      )}
      <LottieView
        ref={lottieRef}
        source={require('@/assets/lottie/ReeplaySplash.lottie')}
        autoPlay={Platform.OS !== 'ios'}
        loop={false}
        speed={1}
        resizeMode="contain"
        style={styles.animation}
        onAnimationLoaded={() => {
          recordStartupStage('splash_animation_loaded');
          animationLoadedRef.current = true;
          setAnimationLoaded(true);
          if (
            Platform.OS === 'ios' &&
            Date.now() - getIOSLaunchIconVisibleAt() >= IOS_STATIC_ICON_MIN_MS
          ) {
            startIOSAnimation('loaded');
          }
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
  fallbackLogo: {
    width: 140,
    height: 140,
    zIndex: 2,
  },
  iosFallbackLogo: {
    width: 260,
    height: 260,
  },
});
