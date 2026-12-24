import {
  Modal,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import React, { useState } from 'react';
import { AppButton, AppText, AppView, TouchableOpacity } from '@/components';
import colors from '@/configs/colors';
import Size from '@/Utils/useResponsiveSize';
import fonts from '@/configs/fonts';
import { EyeIcon, EyeIcon_C } from '@/assets/icons';
import useToggle from '@/Hooks/useToggle';
import { useNavigation } from '@react-navigation/native';
import routes from '@/navigation/routes';
import {
  handleAppleLoginAPI,
  handleGoogleLoginAPI,
  handleLoginAPI,
  handleSignUpAPI,
  resendToken,
} from '@/api/auth.api';
import { WEB_CLIENT_ID } from '@env';
import {
  getProfileDetails,
  armAuthGrace,
  replaceInterests,
  updateProfileName,
} from '@/api/profile.api';
import { useAppDispatch } from '@/Hooks/reduxHook';
import { setCredentials } from '@/store/slices/userSlice';
import { hasUserDetails } from '@/Screens/Splashscreen/Splashscreen';
import { HAS_SET_NEWPIN } from '../GetStartedScreen';
import { saveTokens } from '@/Utils/secureTokenStorage';
import {authRemove, authSet} from '@/Utils/authMmkv';
import { bannerApi, fetchEnums } from '@/api/content.api';
import { setBannerContent, setCategories, setGenres } from '@/store/slices/bannerSlice.slice';
import GoogleIcon from '@/assets/icons/LOGO.svg'
import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { AuthParamsNavigator } from '@/navigation/AuthNavigation';
import { RootNav } from '@/navigation/AppNavigator';
import { useAppPersistStore } from '@/store/zustand.store';
import PrivacyScreen from '@/Screens/support/PrivacyScreen';
import TermScreen from '@/Screens/support/TermScreen';
import {clearGuestInterestPreferences, getGuestInterestPreferences} from '@/Utils/interestPreferences';
import {useGuestAccessStore} from '@/store/guestAccess.store';
import {registerCurrentNotificationDevice} from '@/Utils/notificationDevice';
import { appleAuth, AppleButton } from '@invertase/react-native-apple-authentication';


const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const HAS_SKIPPED = 'SKIPPED';

const isProviderPlaceholderName = (firstName?: string, lastName?: string) => {
  const fullName = `${firstName ?? ''} ${lastName ?? ''}`.trim().toLowerCase();
  return !fullName || /^(apple|google)(\s+user)?$/.test(fullName);
};

const displayNameFromEmail = (email?: string) => {
  const localPart = email?.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
  if (!localPart) return '';
  return localPart
    .split(/\s+/)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
    .slice(0, 80);
};

GoogleSignin.configure({
  webClientId: WEB_CLIENT_ID,
  offlineAccess: true,
  forceCodeForRefreshToken: true,
});

interface Props {
  screen: string;
  trigger?: () => void;
  setEmail?: React.Dispatch<React.SetStateAction<string>>;
  isSession?: boolean
}

const confirmInterestMerge = () => new Promise<boolean>(resolve => {
  Alert.alert(
    'Keep your interests?',
    'Use the interests you chose as a guest to personalise this account.',
    [
      {text: 'Not now', style: 'cancel', onPress: () => resolve(false)},
      {text: 'Use interests', onPress: () => resolve(true)},
    ],
    {cancelable: false},
  );
});

const AuthFormComponent = ({
  screen,
  trigger,
  setEmail: setResetEmail,
  isSession
}: Props) => {
  const dispatch = useAppDispatch();
  const nav = useNavigation<AuthParamsNavigator>();
  const { reset } = useNavigation<RootNav>();
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [preferredName, setPreferredName] = useState<string>('');
  const [toogle, setToogle] = useToggle(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [socialNamePrompt, setSocialNamePrompt] = useState<{
    userId: string;
    forceCreatePin: boolean;
  } | null>(null);
  const [socialName, setSocialName] = useState('');
  const [socialNameError, setSocialNameError] = useState('');
  const [savingSocialName, setSavingSocialName] = useState(false);
  const { setIsSessionExpired } = useAppPersistStore()
  const [modal, setModal] = useState<'privacy' | 'terms' | null>(null)

  async function resetState() {
    setEmail('');
    setPassword('');
    setPreferredName('');
    setError('');
    await authRemove(HAS_SKIPPED);
    useGuestAccessStore.getState().setGuest(false);
  }

  async function completeLogin(
    res: any,
    forceCreatePin = false,
    suggestedSocialName = '',
    skipSocialNamePrompt = false,
  ) {
    const raw = res.data as unknown as Record<string, unknown>;
    const loginData = (raw.data ?? raw) as {
      accessToken?: string;
      refreshToken?: string;
      token?: string;
      access_token?: string;
      refresh_token?: string;
    };
    const accessToken = loginData.accessToken ?? loginData.token ?? loginData.access_token;
    const refreshToken = loginData.refreshToken ?? loginData.refresh_token;

    if (!accessToken) {
      setError('Login succeeded but no access token was returned.');
      setTimeout(() => setError(''), 5000);
      return;
    }

    await saveTokens({accessToken, refreshToken});
    armAuthGrace(60_000);
    setIsSessionExpired(false);

    let profileRes = await getProfileDetails();
    const banner = await bannerApi();
    const categories = await fetchEnums('categories');
    const genres = await fetchEnums('genres');
    if (banner.ok && banner.data) dispatch(setBannerContent(banner.data.data));
    if (categories.ok && Array.isArray(categories.data?.data)) dispatch(setCategories(categories.data.data));
    if (genres.ok && Array.isArray(genres.data?.data)) dispatch(setGenres(genres.data.data));

    if (!profileRes.ok || !profileRes.data) {
      setError('Logged in but could not load your profile. Try again.');
      setTimeout(() => setError(''), 5000);
      return;
    }

    const guestPreferences = await getGuestInterestPreferences();
    if (guestPreferences.genreIds.length > 0 && await confirmInterestMerge()) {
      const merged = await replaceInterests({genreIds: guestPreferences.genreIds, categoryIds: []});
      if (merged.ok) {
        await clearGuestInterestPreferences();
        profileRes = await getProfileDetails();
      }
    }
    if (!profileRes.ok || !profileRes.data) {
      setError('Logged in but could not refresh your profile. Try again.');
      setTimeout(() => setError(''), 5000);
      return;
    }

    const profile = profileRes.data.data.profile;
    if (
      !skipSocialNamePrompt &&
      isProviderPlaceholderName(profile.first_name, profile.last_name)
    ) {
      const suggestedName =
        suggestedSocialName.trim() || displayNameFromEmail(profile.email);
      setSocialName(suggestedName);
      setSocialNameError('');
      setSocialNamePrompt({
        userId: profile._id,
        forceCreatePin,
      });
      return;
    }

    if (profileRes.data.data.profile.settings_info.allow_notifications) {
      await registerCurrentNotificationDevice();
    }
    await authSet(hasUserDetails, JSON.stringify(profileRes.data.data));
    if (profileRes.data.data.profile.pin) await authSet(HAS_SET_NEWPIN, profileRes.data.data.profile.pin);
    dispatch(setCredentials(profileRes.data.data));
    armAuthGrace(60_000);
    setIsSessionExpired(false);

    resetState();

    if (forceCreatePin) {
      nav.replace(routes.SET_PIN);
      return;
    }

    if (!isSession) reset({index: 0, routes: [{name: routes.TAB_MAIN}]});
  }

  async function saveSocialName() {
    const trimmedName = socialName.trim();
    if (!socialNamePrompt || trimmedName.length < 2) {
      setSocialNameError('Enter a name with at least 2 characters.');
      return;
    }

    try {
      setSavingSocialName(true);
      setSocialNameError('');
      const response = await updateProfileName(trimmedName, socialNamePrompt.userId);
      if (!response.ok) {
        setSocialNameError('Could not save your name. Please try again.');
        return;
      }

      // Re-run the normal completion path so the refreshed name is stored in
      // Redux/MMKV before navigation. The prompt is explicitly skipped here.
      const profileRes = await getProfileDetails();
      if (!profileRes.ok || !profileRes.data) {
        setSocialNameError('Name saved, but your profile could not be refreshed.');
        return;
      }
      setSocialNamePrompt(null);
      setSocialName('');
      if (profileRes.data.data.profile.settings_info.allow_notifications) {
        await registerCurrentNotificationDevice();
      }
      await authSet(hasUserDetails, JSON.stringify(profileRes.data.data));
      if (profileRes.data.data.profile.pin) {
        await authSet(HAS_SET_NEWPIN, profileRes.data.data.profile.pin);
      }
      dispatch(setCredentials(profileRes.data.data));
      armAuthGrace(60_000);
      setIsSessionExpired(false);
      resetState();
      if (socialNamePrompt.forceCreatePin) {
        nav.replace(routes.SET_PIN);
      } else if (!isSession) {
        reset({index: 0, routes: [{name: routes.TAB_MAIN}]});
      }
    } catch {
      setSocialNameError('Could not save your name. Please try again.');
    } finally {
      setSavingSocialName(false);
    }
  }

  async function handleLogin() {
    if (email === '' && password === '') {
      setError('Invalid Credentials');
      setTimeout(() => setError(''), 2000);
      return;
    }

    try {
      setLoading(true);
      if (!regex.test(email)) {
        setError('Enter a valid email address.');
        return;
      }
      const res = await handleLoginAPI({email: email.trim(), password});
      if (res.ok && res.data) {
        await completeLogin(res);
        return;
      }

      const loginMessage = res.data?.message?.split(':').pop()?.trim() ?? '';
      if (loginMessage.toLowerCase() === 'user account not verified, check your email for verification code') {
        nav.navigate(routes.VEERIFY_PHONE, {userDetails: {email}});
      } else {
        setError(loginMessage || 'Couldn’t sign you in. Please try again.');
        setTimeout(() => setError(''), 5000);
      }
    } catch {
      setError('Couldn’t sign you in. Please try again.');
      setTimeout(() => setError(''), 2000);
    } finally {
      setLoading(false);
    }
  }

  async function handleAppleLogin() {
    if (Platform.OS !== 'ios') return;

    try {
      setLoading(true);
      const credential = await appleAuth.performRequest({
        requestedOperation: appleAuth.Operation.LOGIN,
        requestedScopes: [appleAuth.Scope.FULL_NAME, appleAuth.Scope.EMAIL],
      });
      if (!credential.identityToken) throw new Error('Apple did not return an identity token');

      const res = await handleAppleLoginAPI({
        identityToken: credential.identityToken,
        firstName: credential.fullName?.givenName ?? undefined,
        lastName: credential.fullName?.familyName ?? undefined,
      });
      const appleSuggestedName = [
        credential.fullName?.givenName,
        credential.fullName?.familyName,
      ]
        .filter(Boolean)
        .join(' ');
      if (res.ok && res.data) await completeLogin(res, true, appleSuggestedName);
      else setError(res.data?.message?.split(':').pop()?.trim() || 'Couldn’t sign you in with Apple.');
    } catch (error: any) {
      if (error?.code !== appleAuth.Error.CANCELED) {
        setError('Couldn’t sign you in with Apple. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    try {
      setLoading(true);
      setError('');

      if (Platform.OS === 'android') {
        await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog: true});
      }

      const googleSignInResult = await GoogleSignin.signIn();
      const {idToken} = await GoogleSignin.getTokens();

      if (!idToken) {
        throw new Error('Google did not return an ID token');
      }

      const res = await handleGoogleLoginAPI({idToken});
      if (res.ok && res.data) {
        const googleUser =
          (googleSignInResult as any)?.data?.user ??
          (googleSignInResult as any)?.user;
        const googleSuggestedName =
          googleUser?.name ||
          [googleUser?.givenName, googleUser?.familyName]
            .filter(Boolean)
            .join(' ');
        await completeLogin(res, false, googleSuggestedName);
      } else {
        setError(
          res.data?.message?.replace(/^[^:]*:\s*/, '') ||
            'Couldn’t continue with Google. Please try again.',
        );
      }
    } catch (error: any) {
      if (error?.code !== statusCodes.SIGN_IN_CANCELLED) {
        setError('Google sign-in failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleRest() {
    if (email === '') {
      setError('Enter your email address.');
      setTimeout(() => {
        setError('');
      }, 2000);
    } else {
      if (regex.test(email)) {
        setLoading(true);
        //Auth endpoint
        const res = await resendToken({ email: email.trim() });
        console.log(res)
        if (res.ok) {
          setLoading(false);
          setResetEmail && setResetEmail(email.trim());
          if (trigger) trigger();
          resetState();
        } else {
          const msg = res.data ? res.data.message : '';
          setError(msg.split(':')[1]);
          setTimeout(() => {
            setError('');
          }, 2000);
          setLoading(false);
        }
      } else {
        setError('Invalid Email');
        setTimeout(() => {
          setError('');
        }, 2000);
      }
    }
  }

  async function handleSignUp() {
    const trimmedEmail = email.trim();
    const trimmedName = preferredName.trim();

    if (!trimmedName || !trimmedEmail || !password) {
      setError('Complete all required fields.');
      return;
    }

    if (!regex.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    if (!/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{8,}$/.test(password)) {
      setError('Password must contain upper and lowercase letters, a number, and at least 8 characters.');
      return;
    }

    setError('');
    setLoading(true);

    try {
          let userData = {
            email: trimmedEmail,
          };

          const res = await handleSignUpAPI({
            name: trimmedName,
            email: trimmedEmail,
            password,
          });
          if (res.ok && res.data) {
            nav.navigate(routes.VEERIFY_PHONE, {
              userDetails: userData,
            });
            resetState();
          } else {
            const serverMessage = res.data?.message?.replace(/^[^:]*:\s*/, '');
            setError(
              serverMessage ||
                (res.problem === 'TIMEOUT_ERROR'
                  ? 'Registration timed out while sending the verification email. Please try again.'
                  : 'Registration failed. Please try again.'),
            );
          }
    } catch (error) {
      console.error('[auth] registration failed', error);
      setError('Registration failed. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppView className="w-full pt-7 pb-[18px] items-center">
      {screen === 'reset' && (
        <AppText className="text-xl text-white font-MANROPE_600 text-center mt-4 mb-6">
          Reset your password
        </AppText>
      )}
      {error !== '' && screen !== 'signUp' && (
        <AppText className="font-MANROPE_500 text-sm text-red mb-4 -mt-2">
          {error}
        </AppText>
      )}

      {screen === 'signUp' && (
        <TextInput
          placeholder="Preferred name (What should we call you?)"
          value={preferredName}
          onChangeText={setPreferredName}
          placeholderTextColor={colors.GREY_100}
          autoCapitalize="words"
          autoCorrect={false}
          style={[styles.textInput, {marginBottom: Size.calcHeight(20)}]}
        />
      )}
      <TextInput
        placeholder="Email address"
        value={email}
        onChangeText={setEmail}
        placeholderTextColor={colors.GREY_100}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          styles.textInput,
          Platform.OS === 'android' && {
            fontSize: Size.calcHeight(14.5),
            paddingTop: Size.calcHeight(14),
            paddingBottom: Size.calcHeight(15),
          },
        ]}
      />

      {screen !== 'reset' && (
        <AppView
          style={[
            styles.textInput,
            Platform.OS === 'android' && [
              styles.adjust,
              { paddingTop: 2, paddingBottom: 3 },
            ],
          ]}
          className="flex-row items-center my-6 mt-5 mb-5">
          <TextInput
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            placeholderTextColor={colors.GREY_100}
            secureTextEntry={toogle}
            style={[styles.text, { flex: 1 }]}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <TouchableOpacity
            onPress={setToogle}
            className="mx-3 mr-5"
            style={Platform.OS === 'android' && { marginRight: 15 }}>
            {!toogle ? <EyeIcon /> : <EyeIcon_C />}
          </TouchableOpacity>
        </AppView>
      )}

      {screen === 'reset' && (
        <AppView className="w-full mt-2">
          <AppButton
            title="Reset password"
            isLoading={loading}
            bgColor={colors.RED}
            onPress={() => handleRest()}
            style={{
              marginTop: Size.calcHeight(24),
              borderRadius: 4,
              width: '100%',
              paddingVertical: Size.calcHeight(16),
            }}
            labelStyle={{ fontSize: 16 }}
          />
        </AppView>
      )}

      {screen === 'login' && (
        <>
          <AppView style={{ marginTop: Size.calcHeight(24) }} className="w-full">
            <AppButton
              isLoading={loading}
              title="Login"
              bgColor={colors.RED}
              onPress={handleLogin}
              style={{
                borderRadius: 4,
                width: '100%',
                paddingVertical: Size.calcHeight(15.8),
              }}
              labelStyle={{ fontSize: 16 }}
            />
          </AppView>

          {Platform.OS === 'ios' && (
            <AppView className="w-full items-center" style={{marginTop: Size.calcHeight(18)}}>
              <View style={styles.loginDivider}>
                <View style={styles.loginDividerLine} />
                <AppText style={styles.loginDividerText}>or continue with</AppText>
                <View style={styles.loginDividerLine} />
              </View>
              <AppleButton
                buttonStyle={AppleButton.Style.BLACK}
                buttonType={AppleButton.Type.SIGN_IN}
                onPress={handleAppleLogin}
                style={styles.appleButton}
              />
            </AppView>
          )}

          {Platform.OS === 'android' && <TouchableOpacity
            activeOpacity={0.7}
            disabled={loading}
            onPress={handleGoogleLogin}
            style={styles.googleButton}>
            <GoogleIcon />
            <AppText style={styles.googleButtonText}>Continue with Google</AppText>
          </TouchableOpacity>}

          {/* {!isSession && <AppButton
            title="Skip"
            bgColor={colors.GREY_700}
            onPress={handleSkip}
            style={{
              marginTop: Size.calcHeight(16),
              borderRadius: 4,
              width: '100%',
              paddingVertical: Size.calcHeight(16),
            }}
            labelStyle={{ fontSize: 16 }}
          />} */}
        </>
      )}

      {screen === 'signUp' && (
        <AppView style={{ marginTop: Size.calcHeight(15) }} className="w-full">
          {error !== '' && (
            <AppText className="font-MANROPE_500 text-sm text-red mb-3 text-center">
              {error}
            </AppText>
          )}
          <AppButton
            isLoading={loading}
            isDisable={loading}
            title="Create account"
            bgColor={colors.RED}
            onPress={handleSignUp}
            style={{
              borderRadius: 4,
              width: '100%',
              paddingVertical: Size.calcHeight(15.8),
            }}
            labelStyle={{ fontSize: 16 }}
          />

          {Platform.OS === 'ios' && (
            <AppView className="w-full items-center" style={{marginTop: Size.calcHeight(18)}}>
              <View style={styles.loginDivider}>
                <View style={styles.loginDividerLine} />
                <AppText style={styles.loginDividerText}>or continue with</AppText>
                <View style={styles.loginDividerLine} />
              </View>
              <AppleButton
                buttonStyle={AppleButton.Style.BLACK}
                buttonType={AppleButton.Type.SIGN_UP}
                onPress={handleAppleLogin}
                style={styles.appleButton}
              />
            </AppView>
          )}
          {Platform.OS === 'android' && (
            <TouchableOpacity
              activeOpacity={0.7}
              disabled={loading}
              onPress={handleGoogleLogin}
              style={styles.googleButton}>
              <GoogleIcon />
              <AppText style={styles.googleButtonText}>Continue with Google</AppText>
            </TouchableOpacity>
          )}
        </AppView>
      )}

      {screen === 'signUp' && (
        <>
          <AppText
            style={{ fontFamily: fonts.INTER_400 }}
            className="mt-4 text-[13px] text-[#9095A0] text-center">
            By signing up, you agree to REEPLAY's
          </AppText>
          <AppView className="mt-1 mb-4 flex-row items-center justify-center gap-x-1">
            <Pressable onPress={() => setModal('terms')}>
              <AppText style={[styles.privacyText, styles.underline]}>
                Terms of Service
              </AppText>
            </Pressable>
            <AppText style={[styles.privacyText, { color: '#9095A0' }]}>
              and
            </AppText>
            <Pressable
              onPress={() => setModal('privacy')}>
              <AppText style={[styles.privacyText, styles.underline]}>
                Privacy Policy
              </AppText>
            </Pressable>
          </AppView>
        </>
      )}

      {screen === 'login' && !isSession && (
        <Pressable
          onPress={() => nav.navigate(routes.SIGNUP_SCREEN)}
          style={{ marginTop: Size.calcHeight(38) }}>
          <AppText className="font-MANROPE_400 text-base text-red">
            Create new account
          </AppText>
        </Pressable>
      )}

      {(screen === 'login' || screen === 'signUp') && !isSession && (
        <AppView
          style={Platform.OS === 'android' && { marginTop: screen !== 'login' ? -5 : 1 }}
          className="flex-row items-center mt-3">
          <AppText className="text-base text-[#BCC1CA] font-MANROPE_400 text-center">
            {screen === 'login'
              ? 'Forgot your Password?'
              : 'Already had an account?'}
          </AppText>
          <Pressable
            onPress={() =>
              nav.navigate(
                screen === 'login'
                  ? routes.RESET_PASSWORD_SCREEN
                  : routes.LOGIN_SCREEN,
              )
            }>
            <AppText
              style={[
                Platform.OS === 'android' && {
                  fontSize: 14,
                },
                { color: screen === 'login' ? '#379AE6' : colors.RED },
              ]}
              className="font-MANROPE_400 text-base ml-1">
              {screen === 'login' ? 'Reset it' : 'Log in'}
            </AppText>
          </Pressable>
        </AppView>
      )}

      <Modal
        visible={socialNamePrompt !== null}
        transparent
        animationType="fade"
        onRequestClose={() => undefined}>
        <View style={styles.socialNameBackdrop}>
          <View style={styles.socialNameCard}>
            <AppText style={styles.socialNameTitle}>What should we call you?</AppText>
            <AppText style={styles.socialNameDescription}>
              Add a name to finish setting up your account.
            </AppText>
            <TextInput
              placeholder="Your name"
              value={socialName}
              onChangeText={value => {
                setSocialName(value);
                setSocialNameError('');
              }}
              placeholderTextColor={colors.GREY_100}
              autoCapitalize="words"
              autoCorrect={false}
              autoFocus
              editable={!savingSocialName}
              style={styles.socialNameInput}
            />
            {socialNameError !== '' && (
              <AppText style={styles.socialNameError}>{socialNameError}</AppText>
            )}
            <AppButton
              title="Continue"
              bgColor={colors.RED}
              onPress={saveSocialName}
              isLoading={savingSocialName}
              isDisable={savingSocialName}
              style={styles.socialNameButton}
              labelStyle={{fontSize: 16}}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={modal !== null} onRequestClose={() => setModal(null)} animationType='slide'>
        {modal === 'privacy' ?
          <PrivacyScreen handleFunc={() => setModal(null)} />
          :
          <TermScreen handleFunc={() => setModal(null)} />
        }
      </Modal>
    </AppView>
  );
};

export default AuthFormComponent;

const styles = StyleSheet.create({
  textInput: {
    width: '100%',
    borderColor: '#BCC1CA73',
    borderWidth: 1,
    fontFamily: fonts.MANROPE_400,
    fontSize: Platform.OS === 'ios' ? Size.calcHeight(16) : Size.calcHeight(16),
    color: '#BCC1CA',
    paddingLeft:
      Platform.OS === 'ios' ? Size.calcHeight(20) : Size.calcHeight(26),
    paddingTop:
      Platform.OS === 'ios' ? Size.calcHeight(18) : Size.calcHeight(15),
    paddingBottom:
      Platform.OS === 'ios' ? Size.calcHeight(19) : Size.calcHeight(19),
    borderRadius: 4,
    height: 53
  },
  adjust: {
    paddingVertical: Size.calcHeight(3),
    paddingLeft: Size.calcHeight(18),
  },
  text: {
    fontFamily: fonts.MANROPE_400,
    fontSize: Platform.OS === 'ios' ? Size.calcHeight(16) : Size.calcHeight(16),
    color: '#BCC1CA',
  },
  center: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  privacyText: {
    fontFamily: fonts.INTER_400,
    fontSize: Size.calcHeight(14),
    color: '#379AE6',
  },
  underline: {
    textDecorationLine: 'underline',
    textDecorationColor: '#379AE6',
  },
  loginDivider: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Size.calcHeight(14),
  },
  loginDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#454954',
  },
  loginDividerText: {
    color: '#9095A0',
    fontFamily: fonts.INTER_400,
    fontSize: Size.calcHeight(12),
    marginHorizontal: Size.calcHeight(12),
  },
  appleButton: {
    width: '100%',
    height: Size.calcHeight(52),
  },
  googleButton: {
    width: '100%',
    minHeight: Size.calcHeight(44),
    marginTop: Size.calcHeight(14),
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#454954',
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Size.calcHeight(10),
  },
  googleButtonText: {
    color: '#171A1F',
    fontFamily: fonts.MANROPE_500,
    fontSize: Size.calcHeight(14),
  },
  socialNameBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    paddingHorizontal: Size.calcHeight(22),
  },
  socialNameCard: {
    backgroundColor: '#171A1F',
    borderRadius: 8,
    padding: Size.calcHeight(22),
    borderWidth: 1,
    borderColor: '#454954',
  },
  socialNameTitle: {
    color: '#FFFFFF',
    fontFamily: fonts.MANROPE_600,
    fontSize: Size.calcHeight(20),
    marginBottom: Size.calcHeight(8),
  },
  socialNameDescription: {
    color: '#BCC1CA',
    fontFamily: fonts.MANROPE_400,
    fontSize: Size.calcHeight(14),
    marginBottom: Size.calcHeight(18),
  },
  socialNameInput: {
    width: '100%',
    height: 53,
    borderColor: '#BCC1CA73',
    borderWidth: 1,
    borderRadius: 4,
    color: '#FFFFFF',
    fontFamily: fonts.MANROPE_400,
    fontSize: Size.calcHeight(16),
    paddingHorizontal: Size.calcHeight(16),
  },
  socialNameError: {
    color: colors.RED,
    fontFamily: fonts.MANROPE_400,
    fontSize: Size.calcHeight(12),
    marginTop: Size.calcHeight(8),
  },
  socialNameButton: {
    width: '100%',
    borderRadius: 4,
    paddingVertical: Size.calcHeight(15.8),
    marginTop: Size.calcHeight(18),
  },
});
