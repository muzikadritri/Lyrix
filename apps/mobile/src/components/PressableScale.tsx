import { motion } from '@lyrix/shared';
import type { ReactNode } from 'react';
import {
  Pressable,
  type GestureResponderEvent,
  type PressableAndroidRippleConfig,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { material } from '../lib/platform';
import { useAppTheme } from '../theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Scale while pressed. */
  scaleTo?: number;
  /** Dim while pressed. */
  dimTo?: number;
  /** Material ripple colour (defaults to the theme's); the immersive player passes a light one. */
  rippleColor?: string;
}

/**
 * The default touch feedback in Lyrix. iOS: a spring "squish". Material
 * (Android): a ripple drawn over the content, clipped to the view's corners.
 */
export function PressableScale(props: PressableScaleProps) {
  return material ? <RipplePressable {...props} /> : <SpringPressable {...props} />;
}

function SpringPressable({ style, children, scaleTo = 0.96, dimTo = 1, onPressIn, onPressOut, rippleColor: _ripple, ...rest }: PressableScaleProps) {
  const pressed = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * pressed.value }],
    opacity: 1 - (1 - dimTo) * pressed.value,
  }));
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        pressed.value = withSpring(1, motion.spring.snappy);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        pressed.value = withSpring(0, motion.spring.gentle);
        onPressOut?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}

function RipplePressable({ style, children, scaleTo: _scale, dimTo: _dim, rippleColor, ...rest }: PressableScaleProps) {
  const ripple = useRipple({ color: rippleColor, foreground: true });
  return (
    <Pressable {...rest} android_ripple={ripple} style={style}>
      {children}
    </Pressable>
  );
}

/**
 * Material ripple config for `Pressable`. Use `borderless` with a `radius`
 * for icon buttons; bounded ripples follow the view's border radius.
 */
export function useRipple(options: Partial<PressableAndroidRippleConfig> = {}): PressableAndroidRippleConfig | undefined {
  const { colors } = useAppTheme();
  if (!material) return undefined;
  return { ...options, color: options.color ?? colors.ripple };
}
