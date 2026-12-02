import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useEffect, useState } from 'react';
import { material } from '../lib/platform';
import { useAppTheme } from '../theme';

let liquidGlass: boolean | null = null;
/** True on iOS 26+ where the system Liquid Glass material exists. */
export function hasLiquidGlass(): boolean {
  if (liquidGlass === null) {
    try {
      liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
    } catch {
      liquidGlass = false;
    }
  }
  return liquidGlass;
}

function useReduceTransparency(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let mounted = true;
    AccessibilityInfo.isReduceTransparencyEnabled().then((v) => mounted && setReduce(v)).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduce);
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

export interface GlassProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  radius?: number;
  /** `regular` reads as frosted; `clear` lets more of the content through. */
  variant?: 'regular' | 'clear';
  /** Force light-on-dark styling (used over artwork on the lyrics screen). */
  tone?: 'auto' | 'dark';
  /** Respond to touches with the iOS 26 interactive glass highlight. */
  interactive?: boolean;
  tintColor?: string;
}

/**
 * Liquid Glass surface. iOS 26 renders the system material (with lensing and
 * interactive highlights); earlier iOS versions fall back to a UIVisualEffect
 * blur with a hairline highlight, and the web preview to CSS backdrop-filter.
 * The Material design (Android) has no glass: it gets a solid tonal surface,
 * or, over the artwork on the lyrics screen, a near-opaque dark one (no blur
 * to hide the lyrics scrolling underneath) and light tonal pills.
 */
export function Glass({ children, style, radius = 22, variant = 'regular', tone = 'auto', interactive, tintColor }: GlassProps) {
  const theme = useAppTheme();
  const reduceTransparency = useReduceTransparency();
  const dark = tone === 'dark' || theme.isDark;
  const shape: ViewStyle = { borderRadius: radius, overflow: 'hidden' };

  if (material) {
    const fill =
      tintColor ??
      (tone === 'dark' ? (variant === 'clear' ? 'rgba(255,255,255,0.14)' : 'rgb(20,19,25)') : theme.colors.containerHigh);
    return <View style={[shape, { backgroundColor: fill }, style]}>{children}</View>;
  }

  if (hasLiquidGlass() && !reduceTransparency) {
    return (
      <GlassView
        glassEffectStyle={variant}
        isInteractive={interactive}
        tintColor={tintColor}
        colorScheme={tone === 'dark' ? 'dark' : 'auto'}
        style={[shape, style]}
      >
        {children}
      </GlassView>
    );
  }

  if (reduceTransparency) {
    return (
      <View style={[shape, { backgroundColor: dark ? '#1C1B22' : '#FFFFFF' }, style]}>
        {children}
      </View>
    );
  }

  return (
    <View style={[shape, style]}>
      <BlurView
        tint={dark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
        intensity={variant === 'clear' ? 40 : 80}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            backgroundColor: tintColor ?? (dark ? 'rgba(28,27,34,0.42)' : 'rgba(255,255,255,0.5)'),
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.85)',
          },
        ]}
      />
      {children}
    </View>
  );
}
