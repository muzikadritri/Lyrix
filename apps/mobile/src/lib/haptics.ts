import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { core } from '../core';

const enabled = () => Platform.OS === 'ios' && core.settings.getState().haptics;
const swallow = () => undefined;

/** Haptic vocabulary used across the app; all calls respect the Haptics setting. */
export const haptics = {
  /** Moving between discrete values: tabs, segments, lyric lines. */
  selection() {
    if (enabled()) Haptics.selectionAsync().catch(swallow);
  },
  /** Light physical tap: buttons that change playback. */
  tap() {
    if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(swallow);
  },
  /** Firmer tap: play / pause. */
  press() {
    if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(swallow);
  },
  success() {
    if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(swallow);
  },
  warning() {
    if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(swallow);
  },
  error() {
    if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(swallow);
  },
};
