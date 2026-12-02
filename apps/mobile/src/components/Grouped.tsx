import { Children, isValidElement, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { haptics } from '../lib/haptics';
import { useAppTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** Inset grouped section, as in iOS Settings. */
export function GroupedSection({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.section}>
      {title ? (
        <Text variant="footnote" tone="secondary" style={styles.title}>
          {title.toUpperCase()}
        </Text>
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.cell }]}>
        {rows.map((row, i) => (
          <View key={row.key ?? i}>
            {row}
            {i < rows.length - 1 ? (
              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.separator, marginLeft: (row.props as { icon?: unknown }).icon ? 57 : 16 },
                ]}
              />
            ) : null}
          </View>
        ))}
      </View>
      {footer ? (
        <Text variant="footnote" tone="secondary" style={styles.footer}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export interface RowProps {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  accessory?: ReactNode;
  /** Custom leading view (e.g. an avatar) instead of an icon tile. */
  leading?: ReactNode;
  testID?: string;
}

export function Row({ icon, iconColor, title, subtitle, value, onPress, chevron, destructive, accessory, leading, testID }: RowProps) {
  const { colors } = useAppTheme();
  const content = (
    <View style={styles.row}>
      {leading}
      {icon ? (
        <View style={[styles.iconTile, { backgroundColor: iconColor ?? colors.accent }]}>
          <Icon name={icon} size={16} color="#FFFFFF" weight="semibold" />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text variant="body" style={destructive ? { color: colors.danger } : null} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="body" tone="secondary" numberOfLines={1} style={styles.value}>
          {value}
        </Text>
      ) : null}
      {accessory}
      {chevron ? <Icon name="chevronRight" size={13} color={colors.textTertiary} weight="semibold" /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      style={({ pressed }) => (pressed ? { backgroundColor: colors.surfaceHover } : null)}
    >
      {content}
    </Pressable>
  );
}

export function SwitchRow({
  value,
  onValueChange,
  ...row
}: Omit<RowProps, 'accessory' | 'onPress' | 'chevron' | 'value'> & { value: boolean; onValueChange: (v: boolean) => void }) {
  const { colors } = useAppTheme();
  return (
    <Row
      {...row}
      accessory={
        <Switch
          value={value}
          onValueChange={(v) => {
            haptics.selection();
            onValueChange(v);
          }}
          trackColor={{ true: colors.accent, false: undefined }}
          // iOS draws its own white thumb; the web fallback would otherwise tint it teal.
          {...(Platform.OS === 'web' ? { thumbColor: '#FFFFFF', activeThumbColor: '#FFFFFF' } : null)}
          accessibilityLabel={row.title}
        />
      }
    />
  );
}

/** − value + stepper used for lyric offsets. */
export function Stepper({ label, onDecrement, onIncrement }: { label: string; onDecrement: () => void; onIncrement: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.stepper, { backgroundColor: colors.surfaceStrong }]}>
      <Pressable
        onPress={() => {
          haptics.selection();
          onDecrement();
        }}
        hitSlop={6}
        style={styles.stepButton}
        accessibilityRole="button"
        accessibilityLabel="Decrease"
      >
        <Icon name="minus" size={14} color={colors.text} weight="semibold" />
      </Pressable>
      <Text variant="footnote" weight="600" style={styles.stepLabel}>
        {label}
      </Text>
      <Pressable
        onPress={() => {
          haptics.selection();
          onIncrement();
        }}
        hitSlop={6}
        style={styles.stepButton}
        accessibilityRole="button"
        accessibilityLabel="Increase"
      >
        <Icon name="plus" size={14} color={colors.text} weight="semibold" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 22, marginHorizontal: 16 },
  title: { marginLeft: 16, marginBottom: 7, letterSpacing: 0.2 },
  card: { borderRadius: 14, overflow: 'hidden' },
  footer: { marginHorizontal: 16, marginTop: 7 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, gap: 12 },
  iconTile: { width: 29, height: 29, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 1 },
  value: { maxWidth: 170 },
  separator: { height: StyleSheet.hairlineWidth },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 9, height: 32 },
  stepButton: { width: 34, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { minWidth: 52, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
