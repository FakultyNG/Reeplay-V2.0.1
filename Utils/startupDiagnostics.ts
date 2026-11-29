import crashlytics from '@react-native-firebase/crashlytics';
import {NativeModules, Platform} from 'react-native';

type NativeStartupDiagnostics = {
  log: (marker: string) => void;
};

const normalizeStage = (stage: string): string => {
  const normalized = stage.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return normalized.slice(0, 80) || 'unknown_startup_stage';
};

const writeUnifiedLog = (stage: string) => {
  if (Platform.OS !== 'ios') return;

  try {
    const diagnostics = NativeModules.ReeplayStartupDiagnostics as
      | NativeStartupDiagnostics
      | undefined;
    diagnostics?.log(normalizeStage(stage));
  } catch {
    // Native diagnostics must never become a prerequisite for startup.
  }
};

const normalizeError = (value: unknown): Error => {
  if (value instanceof Error) return value;
  if (typeof value === 'string') return new Error(value);

  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error('Unknown startup error');
  }
};

/**
 * Records a startup checkpoint without allowing diagnostics to become a new
 * startup failure. Do not include tokens, URLs, user data, or other secrets.
 */
export const recordStartupStage = (stage: string) => {
  writeUnifiedLog(stage);

  try {
    console.info(`[startup] ${stage}`);
  } catch {
    // Console forwarding is optional in release builds.
  }

  try {
    crashlytics().log(`[startup] ${stage}`);
  } catch {
    // Crash reporting must never be a prerequisite for rendering the app.
  }
};

/** Records a non-fatal startup failure and the stage where it occurred. */
export const recordStartupFailure = (stage: string, value: unknown) => {
  const error = normalizeError(value);
  writeUnifiedLog(`failure_${stage}`);
  try {
    crashlytics().log(`[startup] failure: ${stage}`);
    crashlytics().recordError(error, `startup_${stage}`);
  } catch {
    // Preserve the original app flow if Crashlytics is unavailable.
  }

  console.warn(`[startup] ${stage} failed`, error);
};
