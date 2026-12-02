import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export function Button({
  title,
  onPress,
  icon,
  variant = 'primary',
  size = 'regular',
  loading,
  disabled,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'plain' | 'destructive';
  size?: 'regular' | 'small' | 'large';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors } = useAppTheme();
  const bg = {
    primary: colors.accent,
    secondary: colors.surfaceStrong,
    plain: 'transparent',
    destructive: 'rgba(255,77,94,0.14)',
  }[variant];
  const fg = {
    primary: colors.textOnAccent,
    secondary: colors.text,
    plain: colors.accent,
    destructive: colors.danger,
  }[variant];
  const height = size === 'large' ? 52 : size === 'small' ? 34 : 44;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      style={[
        styles.base,
        { backgroundColor: bg, height, paddingHorizontal: size === 'small' ? 14 : 20, borderRadius: height / 2, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.inner}>
          {icon ? <Icon name={icon} size={size === 'small' ? 14 : 17} color={fg} weight="semibold" /> : null}
          <Text variant={size === 'small' ? 'footnote' : 'headline'} weight="600" style={{ color: fg }}>
            {title}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});
