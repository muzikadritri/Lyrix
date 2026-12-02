import { Pressable, StyleSheet, View } from 'react-native';
import { material } from '../lib/platform';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';
import { useRipple } from './PressableScale';
import { Text } from './Text';

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useAppTheme();
  const ripple = useRipple({ borderless: false });
  return (
    <View style={[styles.wrap, material && styles.mWrap]} accessibilityRole="header">
      <View style={styles.flex}>
        <Text variant="title2" weight={material ? '500' : undefined}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        material ? (
          // A Material text button; no disclosure chevron.
          <Pressable onPress={onAction} hitSlop={6} android_ripple={ripple} style={styles.mAction} accessibilityRole="button">
            <Text variant="subhead" tone="accent" weight="600">
              {actionLabel}
            </Text>
          </Pressable>
        ) : (
          <Pressable onPress={onAction} hitSlop={10} style={styles.action} accessibilityRole="button">
            <Text variant="callout" tone="accent" weight="600">
              {actionLabel}
            </Text>
            <Icon name="chevronRight" size={12} color={colors.accent} weight="semibold" />
          </Pressable>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, marginTop: 28, marginBottom: 12 },
  flex: { flex: 1 },
  subtitle: { marginTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingBottom: 3 },
  mWrap: { alignItems: 'center', paddingLeft: 16, paddingRight: 8, marginTop: 24, marginBottom: 8 },
  mAction: { height: 40, paddingHorizontal: 12, borderRadius: 20, overflow: 'hidden', justifyContent: 'center' },
});
