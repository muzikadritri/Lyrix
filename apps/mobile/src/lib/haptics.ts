import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { core } from '../core';

const ios = Platform.OS === 'ios';
const android = Platform.OS === 'android';
const enabled = () => (ios || android) && core.settings.getState().haptics;
const swallow = () => undefined;

/**
 * Android plays haptics through the system's own feedback constants
 * (View.performHapticFeedback): they follow the user's "Touch feedback"
 * setting, feel like the rest of the OS and need no VIBRATE permission. The
 * richer constants arrived in Android 11 and 14, with older fallbacks.
 */
const apiLevel = android ? Number(Platform.Version) : 0;
const A = Haptics.AndroidHaptics;
function androidHaptic(modern: Haptics.AndroidHaptics, minApi: number, fallback: Haptics.AndroidHaptics) {
  Haptics.performAndroidHapticsAsync(apiLevel >= minApi ? modern : fallback).catch(swallow);
}

/** Haptic vocabulary used across the app; all calls respect the Haptics setting. */
export const haptics = {
  /** Moving between discrete values: tabs, segments, lyric lines. */
  selection() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Segment_Tick, 34, A.Clock_Tick);
    else Haptics.selectionAsync().catch(swallow);
  },
  /** A switch flipped on or off. */
  toggle(on: boolean) {
    if (!enabled()) return;
    if (android) androidHaptic(on ? A.Toggle_On : A.Toggle_Off, 34, A.Clock_Tick);
    else Haptics.selectionAsync().catch(swallow);
  },
  /** Light physical tap: buttons that change playback. */
  tap() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Keyboard_Tap, 0, A.Keyboard_Tap);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(swallow);
  },
  /** Firmer tap: play / pause. */
  press() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Virtual_Key, 0, A.Virtual_Key);
    else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(swallow);
  },
  success() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Confirm, 30, A.Virtual_Key);
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(swallow);
  },
  warning() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Reject, 30, A.Long_Press);
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(swallow);
  },
  error() {
    if (!enabled()) return;
    if (android) androidHaptic(A.Reject, 30, A.Long_Press);
    else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(swallow);
  },
};
