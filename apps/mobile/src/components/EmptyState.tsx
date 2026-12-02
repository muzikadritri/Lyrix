import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export function EmptyState({
  icon,
  title,
  message,
  action,
  tone = 'auto',
}: {
  icon: IconName;
  title: string;
  message?: string;
  action?: ReactNode;
  tone?: 'auto' | 'immersive';
}) {
  const { colors } = useAppTheme();
  const immersive = tone === 'immersive';
  return (
    <View style={styles.wrap}>
      <View
        style={[
          styles.badge,
          { backgroundColor: immersive ? 'rgba(255,255,255,0.12)' : colors.accentMuted },
        ]}
      >
        <Icon name={icon} size={26} color={immersive ? '#FFFFFF' : colors.accent} />
      </View>
      <Text variant="title3" align="center" style={immersive ? { color: '#FFFFFF' } : null}>
        {title}
      </Text>
      {message ? (
        <Text
          variant="subhead"
          tone="secondary"
          align="center"
          style={[styles.message, immersive ? { color: 'rgba(255,255,255,0.7)' } : null]}
        >
          {message}
        </Text>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 36, paddingVertical: 40 },
  badge: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  message: { marginTop: 6, maxWidth: 320 },
  action: { marginTop: 18 },
});
