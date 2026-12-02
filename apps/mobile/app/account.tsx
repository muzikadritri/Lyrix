import { ApiError, formatRelative, initials, isValidEmail, passwordProblem } from '@lyrix/shared';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { confirmAction, promptText } from '../src/components/ActionSheet';
import { Button } from '../src/components/Button';
import { GroupedSection, Row } from '../src/components/Grouped';
import { Icon } from '../src/components/Icon';
import { SegmentedControl } from '../src/components/SegmentedControl';
import { Text } from '../src/components/Text';
import { showToast } from '../src/components/Toast';
import { core } from '../src/core';
import { useSession, useSettings, useSyncStatus } from '../src/hooks';
import { useRipple } from '../src/components/PressableScale';
import { haptics } from '../src/lib/haptics';
import { deviceNoun, material } from '../src/lib/platform';
import { palette, textStyle, useAppTheme } from '../src/theme';

/** Android text-cursor, handle and selection colours in Ember (ignored elsewhere). */
function useInputColors(): Partial<TextInputProps> {
  const { colors } = useAppTheme();
  if (!material) return {};
  return { cursorColor: colors.accent, selectionHandleColor: colors.accent, selectionColor: colors.accentContainer };
}

function Field(props: TextInputProps & { label: string; last?: boolean }) {
  return material ? <OutlinedField {...props} /> : <InsetField {...props} />;
}

/** Material outlined text field with its label resting on the outline. */
function OutlinedField({ label, last: _last, onFocus, onBlur, ...input }: TextInputProps & { label: string; last?: boolean }) {
  const { colors } = useAppTheme();
  const inputColors = useInputColors();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.outlined,
        // The focused outline is 2dp; padding shrinks by 1 so the text doesn't shift.
        { borderColor: focused ? colors.accent : colors.outline, borderWidth: focused ? 2 : 1, paddingHorizontal: focused ? 15 : 16 },
      ]}
    >
      <Text
        variant="caption"
        style={[styles.outlinedLabel, { backgroundColor: colors.groupedBackground, color: focused ? colors.accent : colors.textSecondary }]}
      >
        {label}
      </Text>
      <TextInput
        placeholderTextColor={colors.textTertiary}
        style={[textStyle('body'), styles.outlinedInput, { color: colors.text }]}
        autoCorrect={false}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...inputColors}
        {...input}
      />
    </View>
  );
}

function InsetField({ label, last, ...input }: TextInputProps & { label: string; last?: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.field, !last && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      <Text variant="body" style={styles.fieldLabel}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={colors.textTertiary}
        style={[textStyle('body'), styles.input, { color: colors.text }]}
        autoCorrect={false}
        {...input}
      />
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  if (material) return <View style={styles.mCard}>{children}</View>;
  return <View style={[styles.card, { backgroundColor: colors.cell }]}>{children}</View>;
}

/** Form group label: small caps on iOS, an Ember title on Material. */
function GroupLabel({ children }: { children: string }) {
  if (material) {
    return (
      <Text variant="subhead" weight="600" tone="accent" style={styles.mGroupLabel} accessibilityRole="header">
        {children}
      </Text>
    );
  }
  return (
    <Text variant="footnote" tone="secondary" style={styles.groupLabel}>
      {children.toUpperCase()}
    </Text>
  );
}

function friendlyError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'network') return 'Couldn’t reach the sync server. Check the address and that your computer is on the same Wi-Fi.';
    if (err.code === 'no_server') return 'Enter the address of your sync server first.';
    if (err.status === 401) return 'That email and password don’t match.';
    if (err.status === 409) return 'An account with that email already exists. Try signing in.';
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}

function SignedOut() {
  const settings = useSettings();
  const { colors } = useAppTheme();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [server, setServer] = useState(settings.syncServerUrl);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverNote, setServerNote] = useState<{ ok: boolean; message: string } | null>(null);

  const submit = async () => {
    setError(null);
    if (!server.trim()) return setError('Enter the address of your sync server.');
    if (!isValidEmail(email)) return setError('Enter a valid email address.');
    if (mode === 'signup') {
      const problem = passwordProblem(password);
      if (problem) return setError(problem);
    } else if (!password) {
      return setError('Enter your password.');
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        await core.signUp({ email, password, displayName: name.trim() || email.split('@')[0], serverUrl: server });
      } else {
        await core.signIn({ email, password, serverUrl: server });
      }
      haptics.success();
      showToast(mode === 'signup' ? 'Account created — syncing' : 'Signed in — syncing', 'cloudOk');
      router.back();
    } catch (err) {
      haptics.error();
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setTesting(true);
    setServerNote(null);
    const res = await core.testServer(server);
    setServerNote(res);
    if (res.ok) haptics.success();
    else haptics.warning();
    setTesting(false);
  };

  return (
    <Animated.View entering={FadeIn.duration(200)}>
      <View style={styles.hero}>
        <View style={[styles.heroIcon, { backgroundColor: colors.accentMuted }]}>
          <Icon name="sync" size={28} color={colors.accent} weight="semibold" />
        </View>
        <Text variant="title1" align="center">
          {mode === 'signin' ? 'Welcome back' : 'Create your account'}
        </Text>
        <Text variant="subhead" tone="secondary" align="center" style={styles.heroText}>
          Favorites and playlists stay in step between your {deviceNoun} and Lyrix for Windows.
        </Text>
      </View>

      <SegmentedControl
        options={[
          { value: 'signin', label: 'Sign In' },
          { value: 'signup', label: 'Create Account' },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
        style={styles.segment}
      />

      <GroupLabel>Sync server</GroupLabel>
      <Card>
        <Field
          label="Address"
          value={server}
          onChangeText={(v) => {
            setServer(v);
            setServerNote(null);
          }}
          placeholder="http://192.168.1.20:8787"
          autoCapitalize="none"
          keyboardType="url"
          textContentType="URL"
          last
          testID="account-server"
        />
      </Card>
      <View style={styles.helpRow}>
        <Text variant="footnote" tone="secondary" style={styles.flex}>
          Turn on “Host sync on this PC” in Lyrix for Windows and enter the address shown there. Your {deviceNoun} and PC need to be on the same Wi-Fi.
        </Text>
      </View>
      <View style={styles.testRow}>
        <Button title="Test Connection" icon="server" variant="plain" size="small" loading={testing} onPress={() => void test()} disabled={!server.trim()} />
        {serverNote ? (
          <Animated.View entering={FadeInDown.duration(160)} style={styles.note}>
            <Icon name={serverNote.ok ? 'check' : 'info'} size={13} color={serverNote.ok ? colors.success : colors.warning} weight="semibold" />
            <Text variant="footnote" style={{ color: serverNote.ok ? colors.success : colors.warning, flexShrink: 1 }} numberOfLines={2}>
              {serverNote.message}
            </Text>
          </Animated.View>
        ) : null}
      </View>

      <GroupLabel>Account</GroupLabel>
      <Card>
        {mode === 'signup' ? (
          <Field label="Name" value={name} onChangeText={setName} placeholder="Your name" textContentType="name" autoCapitalize="words" testID="account-name" />
        ) : null}
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
          testID="account-email"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder={mode === 'signup' ? 'At least 8 characters' : 'Required'}
          secureTextEntry
          textContentType={mode === 'signup' ? 'newPassword' : 'password'}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          last
          testID="account-password"
        />
      </Card>

      {error ? (
        <Animated.View entering={FadeInDown.duration(180)} style={styles.error}>
          <Icon name="info" size={15} color={colors.danger} />
          <Text variant="footnote" tone="danger" style={styles.flex}>
            {error}
          </Text>
        </Animated.View>
      ) : null}

      <Button
        title={mode === 'signin' ? 'Sign In' : 'Create Account'}
        size="large"
        loading={busy}
        onPress={() => void submit()}
        style={styles.submit}
        accessibilityLabel={mode === 'signin' ? 'Sign in' : 'Create account'}
      />
      <Text variant="caption" tone="tertiary" align="center" style={styles.fine}>
        Lyrix is free. Your library lives on your own sync server — no subscriptions, no tracking.
      </Text>
    </Animated.View>
  );
}

function SignedIn() {
  const session = useSession()!;
  const status = useSyncStatus();
  const { colors } = useAppTheme();
  const [deleting, setDeleting] = useState(false);
  const statusText =
    status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'error'
        ? status.offline
          ? 'Offline — will retry automatically'
          : status.message
        : `Last synced ${formatRelative(status.state === 'idle' ? status.lastSyncedAt : null)}`;

  return (
    <Animated.View entering={FadeIn.duration(200)}>
      <View style={styles.hero}>
        <View style={[styles.bigAvatar, { backgroundColor: colors.accent }]}>
          <Text variant="title1" tone="onAccent">
            {initials(session.user.displayName)}
          </Text>
        </View>
        <Text variant="title2" align="center">
          {session.user.displayName}
        </Text>
        <Text variant="subhead" tone="secondary" align="center">
          {session.user.email}
        </Text>
      </View>

      <GroupedSection title="Sync">
        <Row
          icon={status.state === 'error' ? 'cloudError' : 'cloudOk'}
          iconColor={status.state === 'error' ? colors.warning : palette.signal.info}
          title="Sync Now"
          subtitle={statusText}
          onPress={() => {
            haptics.tap();
            void core.syncNow();
          }}
        />
        <Row icon="server" iconColor="#8E8E93" title="Server" value={session.serverUrl.replace(/^https?:\/\//, '')} />
      </GroupedSection>

      <GroupedSection title="Profile">
        <Row
          icon="pencil"
          iconColor="#5E5CE6"
          title="Display Name"
          value={session.user.displayName}
          chevron
          onPress={() =>
            promptText({
              title: 'Display Name',
              defaultValue: session.user.displayName,
              onSubmit: (name) =>
                void core
                  .updateDisplayName(name)
                  .then(() => showToast('Name updated', 'check'))
                  .catch((err) => showToast(friendlyError(err), 'info')),
            })
          }
        />
      </GroupedSection>

      <GroupedSection footer={`Signing out keeps a copy of your library on this ${deviceNoun}.`}>
        <Row
          icon="signOut"
          iconColor="#8E8E93"
          title="Sign Out"
          onPress={() =>
            confirmAction({
              title: 'Sign out of Lyrix?',
              message: `Your favorites and playlists stay on this ${deviceNoun} and on your server.`,
              confirmLabel: 'Sign Out',
              onConfirm: () => {
                void core.signOut({ keepLocal: true });
                haptics.success();
                router.back();
              },
            })
          }
          testID="sign-out"
        />
        <Row
          icon="trash"
          iconColor={colors.danger}
          title={deleting ? 'Deleting…' : 'Delete Account'}
          destructive
          onPress={() =>
            confirmAction({
              title: 'Delete your account?',
              message: 'This permanently removes your account and synced library from the server. This can’t be undone.',
              confirmLabel: 'Delete Account',
              destructive: true,
              onConfirm: async () => {
                setDeleting(true);
                try {
                  await core.deleteAccount();
                  haptics.success();
                  showToast('Account deleted', 'check');
                  router.back();
                } catch (err) {
                  haptics.error();
                  showToast(friendlyError(err), 'info');
                } finally {
                  setDeleting(false);
                }
              },
            })
          }
        />
      </GroupedSection>
    </Animated.View>
  );
}

/** Material full-screen dialog bar: close button and title. */
function MaterialTopBar({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  const ripple = useRipple({ borderless: true, radius: 20 });
  const { colors } = useAppTheme();
  return (
    <View style={[styles.mTopBar, { paddingTop: insets.top }]}>
      <Pressable
        onPress={() => router.back()}
        android_ripple={ripple}
        hitSlop={4}
        style={styles.mClose}
        accessibilityRole="button"
        accessibilityLabel="Close account"
        testID="account-close"
      >
        <Icon name="close" size={24} color={colors.text} />
      </Pressable>
      <Text variant="title2" weight="500" numberOfLines={1} style={styles.flex}>
        {title}
      </Text>
    </View>
  );
}

export default function AccountScreen() {
  const session = useSession();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' || Platform.OS === 'android' ? 'padding' : undefined}
      style={[styles.flex, { backgroundColor: colors.groupedBackground }]}
    >
      {material ? (
        <MaterialTopBar title="Account" />
      ) : (
        <View style={styles.topBar}>
          <Button title="Done" variant="plain" size="small" onPress={() => router.back()} accessibilityLabel="Close account" />
        </View>
      )}
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="account-screen"
      >
        {session ? <SignedIn /> : <SignedOut />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 8, paddingTop: Platform.OS === 'ios' ? 10 : 16 },
  hero: { alignItems: 'center', paddingHorizontal: 28, marginTop: 4, marginBottom: 18, gap: 4 },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  heroText: { marginTop: 4, maxWidth: 320 },
  bigAvatar: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  segment: { marginHorizontal: 16, marginBottom: 4 },
  groupLabel: { marginHorizontal: 32, marginTop: 22, marginBottom: 7 },
  card: { marginHorizontal: 16, borderRadius: 14, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 16 },
  fieldLabel: { width: 92, flexShrink: 0 },
  input: { flex: 1, minWidth: 0, paddingVertical: 12 },
  helpRow: { flexDirection: 'row', marginHorizontal: 32, marginTop: 8 },
  testRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 18, marginTop: 4, gap: 4, flexWrap: 'wrap' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginHorizontal: 32, marginTop: 14 },
  submit: { marginHorizontal: 16, marginTop: 22 },
  fine: { marginHorizontal: 40, marginTop: 14 },
  // Material
  mTopBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, minHeight: 64 },
  mClose: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  mCard: { marginHorizontal: 16, gap: 20, paddingTop: 8 },
  mGroupLabel: { marginHorizontal: 32, marginTop: 24, marginBottom: 10 },
  outlined: { minHeight: 56, borderRadius: 4, justifyContent: 'center' },
  outlinedLabel: { position: 'absolute', top: -9, left: 11, paddingHorizontal: 4 },
  outlinedInput: { paddingVertical: 14, minWidth: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
});
