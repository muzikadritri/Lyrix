import { createStore } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useEffect, useRef, useState } from 'react';
import {
  ActionSheetIOS,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputInstance,
} from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { material } from '../lib/platform';
import { textStyle, useAppTheme } from '../theme';
import { Icon } from './Icon';
import { useRipple } from './PressableScale';
import { Text } from './Text';

export interface SheetAction {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** Marks the current choice in a picker-style sheet. */
  selected?: boolean;
}

interface SheetRequest {
  title?: string;
  message?: string;
  actions: SheetAction[];
}

type DialogRequest =
  | {
      kind: 'prompt';
      title: string;
      message?: string;
      defaultValue?: string;
      confirmLabel?: string;
      onSubmit: (value: string) => void;
    }
  | {
      kind: 'confirm';
      title: string;
      message?: string;
      confirmLabel: string;
      destructive?: boolean;
      onConfirm: () => void;
    };

const sheetStore = createStore<SheetRequest | null>(null);
const dialogStore = createStore<DialogRequest | null>(null);

/**
 * Present a list of actions. iOS uses the native UIAlertController action
 * sheet; Android a Material bottom sheet; the web preview an in-app sheet.
 */
export function showActionSheet(request: SheetRequest) {
  if (Platform.OS === 'ios') {
    const labels = [...request.actions.map((a) => (a.selected ? `${a.label}  ✓` : a.label)), 'Cancel'];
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

/** Single-line text prompt (iOS: native Alert.prompt; elsewhere an in-app dialog). */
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
  dialogStore.setState({ kind: 'prompt', ...options });
}

/** Confirmation (iOS: native alert; Material: an in-app Material dialog). */
export function confirmAction(options: { title: string; message?: string; confirmLabel: string; destructive?: boolean; onConfirm: () => void }) {
  if (material) {
    dialogStore.setState({ kind: 'confirm', ...options });
    return;
  }
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm([options.title, options.message].filter(Boolean).join('\n\n'))) options.onConfirm();
    return;
  }
  Alert.alert(options.title, options.message, [
    { text: 'Cancel', style: 'cancel' },
    { text: options.confirmLabel, style: options.destructive ? 'destructive' : 'default', onPress: options.onConfirm },
  ]);
}

/** Run an action after the modal has gone, so it can open another sheet or dialog. */
const afterClose = (fn: () => void) => setTimeout(fn, 120);

export function ActionSheetHost() {
  if (Platform.OS === 'ios') return null;
  return (
    <>
      {material ? <MaterialSheet /> : <CardSheet />}
      <DialogHost />
    </>
  );
}

/** Material 3 modal bottom sheet: drag handle, title, full-width list items. */
function MaterialSheet() {
  const request = useStore(sheetStore);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { colors } = useAppTheme();
  const ripple = useRipple();
  const close = () => sheetStore.setState(null);
  return (
    <Modal visible={request !== null} transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      {request && (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
          </Animated.View>
          <Animated.View
            entering={SlideInDown.duration(280)}
            style={[styles.mSheet, { backgroundColor: colors.sheet, paddingBottom: insets.bottom + 8, maxHeight: height * 0.75 }]}
            accessibilityViewIsModal
          >
            <View style={[styles.handle, { backgroundColor: colors.outline }]} />
            {request.title || request.message ? (
              <View style={styles.mHeader}>
                {request.title ? (
                  <Text variant="headline" numberOfLines={2}>
                    {request.title}
                  </Text>
                ) : null}
                {request.message ? (
                  <Text variant="subhead" tone="secondary" numberOfLines={2}>
                    {request.message}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <ScrollView bounces={false} contentContainerStyle={styles.mList}>
              {request.actions.map((a) => (
                <Pressable
                  key={a.label}
                  onPress={() => {
                    close();
                    afterClose(a.onPress);
                  }}
                  android_ripple={ripple}
                  style={styles.mItem}
                  accessibilityRole="button"
                  accessibilityState={a.selected ? { selected: true } : undefined}
                >
                  <Text variant="body" style={[styles.flex, { color: a.destructive ? colors.danger : colors.text }]} numberOfLines={1}>
                    {a.label}
                  </Text>
                  {a.selected ? <Icon name="check" size={22} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </ScrollView>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}

/** The web preview's iOS-style sheet (grouped card plus Cancel). */
function CardSheet() {
  const request = useStore(sheetStore);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { colors } = useAppTheme();
  const close = () => sheetStore.setState(null);
  return (
    <Modal visible={request !== null} transparent animationType="none" onRequestClose={close}>
      {request && (
        <View style={StyleSheet.absoluteFill}>
          {/* No exit animations: the modal hides at once, and a lingering exit clone would block the next sheet. */}
          <Animated.View entering={FadeIn.duration(160)} style={[StyleSheet.absoluteFill, styles.backdrop, { backgroundColor: colors.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
          </Animated.View>
          <Animated.View entering={SlideInDown.duration(260)} style={[styles.sheet, { paddingBottom: insets.bottom + 10, maxHeight: height * 0.85 }]}>
            <View style={[styles.group, styles.flexShrink, { backgroundColor: colors.cell }]}>
              {(request.title || request.message) && (
                <View style={[styles.header, { borderBottomColor: colors.separator }]}>
                  {request.title ? <Text variant="footnote" weight="600" tone="secondary" align="center">{request.title}</Text> : null}
                  {request.message ? <Text variant="footnote" tone="tertiary" align="center">{request.message}</Text> : null}
                </View>
              )}
              <ScrollView bounces={false}>
                {request.actions.map((a, i) => (
                  <Pressable
                    key={a.label}
                    onPress={() => {
                      close();
                      afterClose(a.onPress);
                    }}
                    style={({ pressed }) => [
                      styles.action,
                      i > 0 && { borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth },
                      pressed && { backgroundColor: colors.surfaceHover },
                    ]}
                  >
                    <Text variant="body" align="center" style={{ color: a.destructive ? colors.danger : colors.accent }}>
                      {a.selected ? `${a.label}  ✓` : a.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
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

function DialogButton({ label, onPress, color, testID }: { label: string; onPress: () => void; color: string; testID?: string }) {
  const ripple = useRipple();
  return (
    <Pressable onPress={onPress} android_ripple={ripple} style={styles.dialogButton} accessibilityRole="button" testID={testID}>
      <Text variant="callout" weight="600" style={{ color }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Material 3 basic dialog, used for confirmations and text prompts off iOS. */
function DialogHost() {
  const request = useStore(dialogStore);
  const { colors } = useAppTheme();
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (request?.kind === 'prompt') {
      setValue(request.defaultValue ?? '');
      // Focus once the modal is on screen so the keyboard comes up with it.
      const t = setTimeout(() => input.current?.focus(), 250);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [request]);

  const close = () => dialogStore.setState(null);
  const confirm = () => {
    if (!request) return;
    if (request.kind === 'prompt') {
      const v = value.trim();
      if (!v) return;
      close();
      afterClose(() => request.onSubmit(v));
    } else {
      close();
      afterClose(request.onConfirm);
    }
  };

  const confirmLabel = request?.kind === 'prompt' ? (request.confirmLabel ?? 'Save') : (request?.confirmLabel ?? 'OK');
  const confirmColor = request?.kind === 'confirm' && request.destructive ? colors.danger : colors.accent;
  const disabled = request?.kind === 'prompt' && !value.trim();

  return (
    <Modal visible={request !== null} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      {request && (
        <KeyboardAvoidingView behavior="padding" style={[styles.dialogRoot, { backgroundColor: colors.scrim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
          <Animated.View entering={FadeIn.duration(160)} style={[styles.dialog, { backgroundColor: colors.sheet }]} accessibilityViewIsModal>
            <Text variant="title3" weight="500" style={styles.dialogTitle}>
              {request.title}
            </Text>
            {request.message ? (
              <Text variant="subhead" tone="secondary" style={styles.dialogMessage}>
                {request.message}
              </Text>
            ) : null}
            {request.kind === 'prompt' ? (
              <TextInput
                ref={input}
                value={value}
                onChangeText={setValue}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onSubmitEditing={confirm}
                returnKeyType="done"
                selectionColor={colors.accentContainer}
                cursorColor={colors.accent}
                selectionHandleColor={colors.accent}
                placeholderTextColor={colors.textTertiary}
                style={[
                  textStyle('body'),
                  styles.field,
                  { color: colors.text, borderColor: focused ? colors.accent : colors.outline, borderWidth: focused ? 2 : 1 },
                ]}
                testID="dialog-input"
                accessibilityLabel={request.title}
              />
            ) : null}
            <View style={styles.dialogActions}>
              <DialogButton label="Cancel" onPress={close} color={colors.accent} testID="dialog-cancel" />
              <View style={disabled ? styles.disabled : null}>
                <DialogButton label={confirmLabel} onPress={confirm} color={confirmColor} testID="dialog-confirm" />
              </View>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  backdrop: { zIndex: 1 },
  sheet: { position: 'absolute', left: 10, right: 10, bottom: 0, zIndex: 2 },
  group: { borderRadius: 14, overflow: 'hidden' },
  header: { paddingVertical: 12, paddingHorizontal: 16, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  action: { height: 56, justifyContent: 'center', paddingHorizontal: 16 },
  cancel: { marginTop: 8 },
  // Material bottom sheet
  mSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  handle: { alignSelf: 'center', width: 32, height: 4, borderRadius: 2, marginTop: 16, marginBottom: 8 },
  mHeader: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 8, gap: 2 },
  mList: { paddingVertical: 4 },
  mItem: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, gap: 16 },
  // Material dialog
  dialogRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 400, borderRadius: 28, paddingTop: 24, paddingHorizontal: 24, paddingBottom: 20, elevation: 6 },
  dialogTitle: { marginBottom: 12 },
  dialogMessage: { marginBottom: 4 },
  field: { marginTop: 12, minHeight: 56, borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 24, marginRight: -12 },
  dialogButton: { height: 40, paddingHorizontal: 12, borderRadius: 20, overflow: 'hidden', justifyContent: 'center' },
  disabled: { opacity: 0.38 },
});
