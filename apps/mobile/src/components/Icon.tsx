import { MaterialSymbols_400Regular_Filled } from '@expo-google-fonts/material-symbols/400Regular_Filled';
import type { SymbolWeight } from 'expo-symbols';
import outlined from 'expo-symbols/androidWeights/regular';
import * as Font from 'expo-font';
import { Platform, StyleSheet, Text, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import { ICONS, type IconName } from './icons';

export type { IconName } from './icons';

const OUTLINED = outlined.name;
const FILLED = 'MaterialSymbols_400Regular_Filled';

let loading: Promise<void> | null = null;

/**
 * Loads the Material Symbols fonts (outlined and filled). The root layout
 * awaits this behind the splash screen, so icons draw in their first frame
 * instead of popping in once the font arrives.
 */
export function loadIconFonts(): Promise<void> {
  loading ??= Font.loadAsync({ [OUTLINED]: outlined.font, [FILLED]: MaterialSymbols_400Regular_Filled }).catch(() => {
    loading = null;
  });
  return loading;
}

/**
 * Material Symbols for Android and the web preview: one glyph from the
 * Material Symbols Outlined font (or its filled cut for selected states),
 * sized to a square box like SF Symbols on iOS. `weight` is accepted for API
 * parity with Icon.ios.tsx; Material uses a single 400 weight.
 */
export function Icon({
  name,
  size = 22,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
}) {
  const icon = ICONS[name];
  const fill = 'fill' in icon && icon.fill;
  return (
    <View style={[{ width: size, height: size }, styles.box, style]} pointerEvents="none" aria-hidden>
      <Text
        allowFontScaling={false}
        style={[
          styles.glyph,
          { fontFamily: fill ? FILLED : OUTLINED, fontSize: size, lineHeight: size, width: size, height: size, color },
        ]}
      >
        {String.fromCharCode(icon.glyph)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  glyph: {
    textAlign: 'center',
    ...(Platform.OS === 'android' ? { includeFontPadding: false, textAlignVertical: 'center' as const } : null),
    ...(Platform.OS === 'web' ? ({ userSelect: 'none' } as object) : null),
  },
});
