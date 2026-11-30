/**
 * @format
 */

// Must load before NavigationContainer or any screen imports. Loading gesture
// handler later can terminate the iOS release bundle before React mounts.
import 'react-native-gesture-handler';
import 'react-native-reanimated';

import React, {useEffect} from 'react';
import {AppRegistry, AppState, Platform} from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import messaging from '@react-native-firebase/messaging';
import notifee, {
  EventType,
  AndroidImportance,
  AndroidStyle,
} from '@notifee/react-native';
import {notifyNotificationReceived, queueNotificationOpen} from './Utils/notificationNavigation';
import {recordStartupFailure, recordStartupStage} from './Utils/startupDiagnostics';

const IOS_NOTIFICATION_BOOTSTRAP_DELAY_MS = 4000;
let notificationListenersRegistered = false;

const onMessageReceived = async message => {
  try {
  const data = message.data || {};
  // Android/iOS already renders notification payloads while backgrounded.
  // Only create our own notification for foreground or data-only messages.
  if (AppState.currentState !== 'active' && message.notification) return;
  
  const channelId = await notifee.createChannel({
    id: data.type || 'default',
    name: 'Default Channel',
    importance: AndroidImportance.HIGH,
  });

  await notifee.displayNotification({
    title: data.title || message.notification?.title || 'New Notification',
    body: data.body || message.notification?.body || 'Touch to open',
    data: {...data, _messageId: message.messageId || ''},
    android: {
      channelId,
      smallIcon: 'ic_notification',
    color: '#FF1313',
      largeIcon: 'ic_launcher', 
      pressAction: {
        id: 'default',
      },
      style: { 
        type: AndroidStyle.BIGTEXT, 
        text: data.body || 'New message received',
      },
      importance: AndroidImportance.HIGH,
    },
    ios: {
      attachments: data.image ? [
        {
          url: data.image,
        },
      ] : [],
      foregroundPresentationOptions: {
        badge: true,
        sound: true,
        banner: true,
        list: true,
      },
    },
  });
  if (AppState.currentState === 'active') {
    await notifee.incrementBadgeCount();
    notifyNotificationReceived({...data, _messageId: message.messageId || ''});
  }
  } catch (error) {
    recordStartupFailure('notification_message_handler', error);
  }
};

const registerNotificationListeners = () => {
  if (notificationListenersRegistered) return;
  notificationListenersRegistered = true;
  recordStartupStage('notification_bootstrap_started');

  try {
    recordStartupStage('messaging_background_handler_registration_started');
    messaging().setBackgroundMessageHandler(onMessageReceived);
    recordStartupStage('messaging_background_handler_registered');

    messaging().onMessage(onMessageReceived);
    recordStartupStage('messaging_foreground_handler_registered');

    notifee.onBackgroundEvent(async ({type, detail}) => {
      const {notification} = detail;

      if (type === EventType.PRESS) {
        queueNotificationOpen(notification?.data);
        if (notification?.id) await notifee.cancelNotification(notification.id);
      }
    });

    notifee.onForegroundEvent(async ({type, detail}) => {
      const {notification} = detail;
      if (type === EventType.PRESS) {
        queueNotificationOpen(notification?.data);
        if (notification?.id) await notifee.cancelNotification(notification.id);
      }
    });

    recordStartupStage('notification_bootstrap_complete');
  } catch (error) {
    recordStartupFailure('notification_listener_registration', error);
  }
};

/**
 * iOS may synchronously initialize Firebase Messaging the first time messaging()
 * is accessed. Keep that optional native work out of main.jsbundle evaluation,
 * otherwise React Native cannot invoke the registered component provider and
 * the native root remains blank. Android keeps its established early bootstrap.
 */
const IOSDeferredNotificationRoot = () => {
  useEffect(() => {
    recordStartupStage('ios_notification_bootstrap_scheduled');
    const timer = setTimeout(
      registerNotificationListeners,
      IOS_NOTIFICATION_BOOTSTRAP_DELAY_MS,
    );

    return () => clearTimeout(timer);
  }, []);

  return React.createElement(App);
};

// Register the React Native root before optional notification listeners. The
// provider marker proves that native startReactNative dispatched runApplication.
AppRegistry.registerComponent(appName, () => {
  recordStartupStage('app_component_provider_invoked');
  return Platform.OS === 'ios' ? IOSDeferredNotificationRoot : App;
});
recordStartupStage('app_registry_registered');

if (Platform.OS !== 'ios') {
  registerNotificationListeners();
}
