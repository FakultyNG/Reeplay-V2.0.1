import React, {useEffect, useState} from 'react';
import {Alert, StyleSheet} from 'react-native';
import {AppHeader, AppScreen, AppText, AppView} from '@/components';
import ToggleButton from '@/components/ToggleButton';
import {useAppDispatch, useAppSelector} from '@/Hooks/reduxHook';
import {selectUser, setCredentials} from '@/store/slices/userSlice';
import {
  getProfileDetails,
  setNotificationPreferences,
} from '@/api/profile.api';
import {
  registerCurrentNotificationDevice,
  unregisterNotificationDevice,
} from '@/Utils/notificationDevice';

const NotificatoinScreen_S = () => {
  const dispatch = useAppDispatch();
  const settings = useAppSelector(selectUser).settings_info;
  const [notificationsEnabled, setNotificationsEnabled] = useState(settings.allow_notifications);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNotificationsEnabled(settings.allow_notifications);
  }, [settings]);

  const updatePreference = async (value: boolean) => {
    if (saving) return;
    const previous = notificationsEnabled;
    setNotificationsEnabled(value);
    setSaving(true);

    try {
      if (value) {
        const registered = await registerCurrentNotificationDevice();
        if (!registered) throw new Error('Please allow notifications in your device settings.');
      }
      const response = await setNotificationPreferences({allow_notifications: value});
      if (!response.ok) throw new Error(response.data?.message || 'Unable to save notification settings.');
      if (!value) await unregisterNotificationDevice();

      const profile = await getProfileDetails();
      if (profile.ok && profile.data) dispatch(setCredentials(profile.data.data));
    } catch (error) {
      setNotificationsEnabled(previous);
      Alert.alert('Notifications not updated', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppScreen containerStyle={styles.screen}>
      <AppView className="px-5">
        <AppHeader />
        <AppText className="font-LEXEND_600 text-white text-xl mt-7">Notifications</AppText>
        <AppText className="font-MANROPE_400 text-sm text-grey_200 mt-2 mb-5">
          Control all Reeplay push notifications from one setting. Upcoming reminders are included.
        </AppText>
      </AppView>
      <AppView style={styles.card}>
        <PreferenceRow
          title="Allow notifications"
          description="Master switch for push notifications on this device."
          value={notificationsEnabled}
          disabled={saving}
          onToggle={updatePreference}
        />
      </AppView>
    </AppScreen>
  );
};

const PreferenceRow = ({title, description, value, disabled, onToggle}: {
  title: string;
  description: string;
  value: boolean;
  disabled: boolean;
  onToggle: (value: boolean) => void;
}) => (
  <AppView style={styles.row}>
    <AppView style={styles.copy}>
      <AppText className="font-MANROPE_600 text-sm text-white">{title}</AppText>
      <AppText className="font-MANROPE_400 text-xs text-grey_200 mt-1 leading-5">{description}</AppText>
    </AppView>
    <ToggleButton isOn={value} onToggle={onToggle} disabled={disabled} />
  </AppView>
);

export default NotificatoinScreen_S;

const styles = StyleSheet.create({
  screen: {paddingTop: 20, paddingHorizontal: 0},
  card: {marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', backgroundColor: '#171717'},
  row: {minHeight: 82, paddingHorizontal: 16, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#343434'},
  copy: {flex: 1, paddingRight: 20},
});
