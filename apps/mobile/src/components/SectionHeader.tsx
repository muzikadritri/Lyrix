import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';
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
  return (
    <View style={styles.wrap} accessibilityRole="header">
      <View style={styles.flex}>
        <Text variant="title2">{title}</Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={10} style={styles.action} accessibilityRole="button">
          <Text variant="callout" tone="accent" weight="600">
            {actionLabel}
          </Text>
          <Icon name="chevronRight" size={12} color={colors.accent} weight="semibold" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, marginTop: 28, marginBottom: 12 },
  flex: { flex: 1 },
  subtitle: { marginTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingBottom: 3 },
});
