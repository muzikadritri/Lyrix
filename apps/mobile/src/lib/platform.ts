import { Platform } from 'react-native';

function webPreviewWantsMaterial(): boolean {
  if (Platform.OS !== 'web' || typeof location === 'undefined') return false;
  return new URLSearchParams(location.search).get('ui') === 'material';
}

/**
 * Which design language the UI speaks. iOS gets Liquid Glass, SF Symbols and
 * Apple navigation patterns; Android gets Material 3: tonal surfaces, ripples,
 * a navigation bar, bottom sheets and dialogs.
 *
 * Components branch on this flag rather than on `Platform.OS`, so the web
 * preview can show the Android design with `?ui=material` (used for
 * screenshots). Native-only APIs such as BackHandler still check the OS.
 */
export const material: boolean = Platform.OS === 'android' || webPreviewWantsMaterial();

/** What UI copy calls this device: "iPhone" on iOS, "phone" on Android. */
export const deviceNoun: string = material ? 'phone' : 'iPhone';
