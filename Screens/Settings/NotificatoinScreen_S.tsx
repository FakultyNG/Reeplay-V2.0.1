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
  const [newArrivalsEnabled, setNewArrivalsEnabled] = useState(settings.new_arrivals);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setNotificationsEnabled(settings.allow_notifications);
    setNewArrivalsEnabled(settings.new_arrivals);
  }, [settings]);

  const savePreferences = async (changes: {allow_notifications?: boolean; new_arrivals?: boolean}, nextMaster: boolean, nextArrivals: boolean) => {
    if (saving) return;
    const previousMaster = notificationsEnabled;
    const previousArrivals = newArrivalsEnabled;
    setNotificationsEnabled(nextMaster);
    setNewArrivalsEnabled(nextArrivals);
    setSaving(true);

    try {
      if (nextMaster || nextArrivals) {
        const registered = await registerCurrentNotificationDevice();
        if (!registered) throw new Error('Please allow notifications in your device settings.');
      }
      const response = await setNotificationPreferences(changes);
      if (!response.ok) throw new Error(response.data?.message || 'Unable to save notification settings.');
      if (!nextMaster) await unregisterNotificationDevice();

      const profile = await getProfileDetails();
      if (profile.ok && profile.data) dispatch(setCredentials(profile.data.data));
    } catch (error) {
      setNotificationsEnabled(previousMaster);
      setNewArrivalsEnabled(previousArrivals);
      Alert.alert('Notifications not updated', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const updateMasterPreference = (value: boolean) => {
    savePreferences(
      {allow_notifications: value, ...(value ? {} : {new_arrivals: false})},
      value,
      value ? newArrivalsEnabled : false,
    );
  };

  const updateNewArrivalsPreference = (value: boolean) => {
    savePreferences(
      {allow_notifications: value ? true : notificationsEnabled, new_arrivals: value},
      value ? true : notificationsEnabled,
      value,
    );
  };

  return (
    <AppScreen containerStyle={styles.screen}>
      <AppView className="px-5">
        <AppHeader />
        <AppText className="font-LEXEND_600 text-white text-xl mt-7">Notifications</AppText>
        <AppText className="font-MANROPE_400 text-sm text-grey_200 mt-2 mb-5">
          Choose which Reeplay notifications you want to receive. New arrivals are off until you opt in.
        </AppText>
      </AppView>
      <AppView style={styles.card}>
        <PreferenceRow
          title="Allow notifications"
          description="Master switch for push notifications on this device."
          value={notificationsEnabled}
          disabled={saving}
          onToggle={updateMasterPreference}
        />
        <PreferenceRow
          title="New arrivals"
          description="Get notified when newly published content is ready to watch."
          value={newArrivalsEnabled}
          disabled={saving || !notificationsEnabled}
          onToggle={updateNewArrivalsPreference}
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
