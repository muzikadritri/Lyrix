import { SymbolView, type SymbolWeight } from 'expo-symbols';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';
import { ICONS, type IconName } from './icons';

export type { IconName } from './icons';

/** SF Symbols are system glyphs on iOS: nothing to load. */
export function loadIconFonts(): Promise<void> {
  return Promise.resolve();
}

/**
 * iOS renders SF Symbols natively: they scale with the system font and pick
 * up weight. Android and the web preview use Icon.tsx.
 */
export function Icon({
  name,
  size = 22,
  color,
  weight = 'regular',
  style,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
  weight?: SymbolWeight;
  style?: StyleProp<ViewStyle>;
}) {
  const icon = ICONS[name];
  return (
    <SymbolView
      name={{ ios: icon.ios, android: icon.material, web: icon.material }}
      size={size}
      tintColor={color}
      weight={weight}
      type="monochrome"
      resizeMode="scaleAspectFit"
      style={style}
    />
  );
}
