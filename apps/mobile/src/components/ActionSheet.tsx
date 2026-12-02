import { createStore } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { ActionSheetIOS, Alert, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';
import { Text } from './Text';

export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}

interface SheetRequest {
  title?: string;
  message?: string;
  actions: SheetAction[];
}

const sheetStore = createStore<SheetRequest | null>(null);

/**
 * Present a list of actions. iOS uses the native UIAlertController action
 * sheet; other platforms (the web preview) use an in-app bottom sheet.
 */
export function showActionSheet(request: SheetRequest) {
  if (Platform.OS === 'ios') {
    const labels = [...request.actions.map((a) => a.label), 'Cancel'];
    const destructive = request.actions.map((a, i) => (a.destructive ? i : -1)).filter((i) => i >= 0);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: request.title,
        message: request.message,
        options: labels,
        cancelButtonIndex: labels.length - 1,
        destructiveButtonIndex: destructive,
      },
      (index) => {
        if (index !== undefined && index < request.actions.length) request.actions[index]!.onPress();
      },
    );
    return;
  }
  sheetStore.setState(request);
}

/** Cross-platform single-line text prompt (iOS: native Alert.prompt). */
export function promptText(options: {
  title: string;
  message?: string;
  defaultValue?: string;
  confirmLabel?: string;
  onSubmit: (value: string) => void;
}) {
  if (Platform.OS === 'ios') {
    Alert.prompt(
      options.title,
      options.message,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: options.confirmLabel ?? 'Save', style: 'default', onPress: (v?: string) => v?.trim() && options.onSubmit(v.trim()) },
      ],
      'plain-text',
      options.defaultValue,
    );
    return;
  }
  const value = typeof window !== 'undefined' && typeof window.prompt === 'function' ? window.prompt(options.title, options.defaultValue ?? '') : null;
  if (value?.trim()) options.onSubmit(value.trim());
}

/** Cross-platform confirmation (iOS: native alert). */
export function confirmAction(options: { title: string; message?: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void }) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm([options.title, options.message].filter(Boolean).join('\n\n'))) options.onConfirm();
    return;
  }
  Alert.alert(options.title, options.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: options.confirmLabel, style: options.destructive ? 'destructive' : 'default', onPress: options.onConfirm },
  ]);
}

export function ActionSheetHost() {
  const request = useStore(sheetStore);
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  if (Platform.OS === 'ios') return null;
  const close = () => sheetStore.setState(null);
  return (
    <Modal visible={request !== null} transparent animationType="none" onRequestClose={close}>
      {request && (
        <View style={StyleSheet.absoluteFill}>
          {/* No exit animations: the modal hides at once, and a lingering exit clone would block the next sheet. */}
          <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.backdrop, { backgroundColor: colors.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(260)}
            style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]}
          >
            <View style={[styles.group, { backgroundColor: colors.cell }]}>
              {(request.title || request.message) && (
                <View style={[styles.header, { borderBottomColor: colors.separator }]}>
                  {request.title ? <Text variant="footnote" weight="600" tone="secondary" align="center">{request.title}</Text> : null}
                  {request.message ? <Text variant="footnote" tone="tertiary" align="center">{request.message}</Text> : null}
                </View>
              )}
              {request.actions.map((a, i) => (
                <Pressable
                  key={a.label}
                  onPress={() => {
                    close();
                    // Let the modal close before an action opens another sheet or a prompt.
                    setTimeout(a.onPress, 120);
                  }}
                  style={({ pressed }) => [
                    styles.action,
                    i > 0 && { borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth },
                    pressed && { backgroundColor: colors.surfaceHover },
                  ]}
                >
                  <Text variant="body" align="center" style={{ color: a.destructive ? colors.danger : colors.accent }}>
                    {a.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={close} style={[styles.group, styles.action, styles.cancel, { backgroundColor: colors.cell }]}>
              <Text variant="body" weight="600" align="center" style={{ color: colors.accent }}>
                Cancel
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { zIndex: 1 },
  sheet: { position: 'absolute', left: 10, right: 10, bottom: 0, zIndex: 2 },
  group: { borderRadius: 14, overflow: 'hidden' },
  header: { paddingVertical: 12, paddingHorizontal: 16, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  action: { height: 56, justifyContent: 'center', paddingHorizontal: 16 },
  cancel: { marginTop: 8 },
});
