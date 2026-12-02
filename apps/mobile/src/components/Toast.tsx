import { createStore } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useSegments } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOut, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomChromeHeight } from '../hooks';
import { material } from '../lib/platform';
import { Glass } from './Glass';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useAppTheme } from '../theme';

interface ToastMessage {
  id: number;
  title: string;
  icon?: IconName;
}

const toastStore = createStore<ToastMessage | null>(null);
let nextId = 1;

/** Show a short confirmation: a glass pill at the top on iOS, a snackbar on Android. */
export function showToast(title: string, icon: IconName = 'check') {
  toastStore.setState({ id: nextId++, title, icon });
}

export function ToastHost() {
  const toast = useStore(toastStore);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      if (toastStore.getState()?.id === toast.id) toastStore.setState(null);
    }, material ? 2800 : 2200);
    return () => clearTimeout(t);
  }, [toast]);
  return material ? <Snackbar toast={toast} /> : <GlassToast toast={toast} />;
}

function GlassToast({ toast }: { toast: ToastMessage | null }) {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + 8 }]}>
      {toast && (
        <Animated.View key={toast.id} entering={FadeInUp.springify().damping(18)} exiting={FadeOutUp.duration(180)}>
          <Glass radius={22} style={styles.toast}>
            <View style={styles.row} accessibilityLiveRegion="polite" accessibilityRole="alert">
              {toast.icon ? <Icon name={toast.icon} size={15} color={colors.accent} weight="semibold" /> : null}
              <Text variant="footnote" weight="600" numberOfLines={1}>
                {toast.title}
              </Text>
            </View>
          </Glass>
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Material 3 snackbar: inverse surface, bottom of the screen, above the
 * navigation bar and mini player on the tab screens.
 */
function Snackbar({ toast }: { toast: ToastMessage | null }) {
  const insets = useSafeAreaInsets();
  const chrome = useBottomChromeHeight();
  const segments = useSegments();
  const { colors } = useAppTheme();
  const onTabs = segments[0] === '(tabs)';
  const bottom = (onTabs ? chrome : insets.bottom) + 12;
  return (
    <View pointerEvents="none" style={[styles.snackHost, { bottom }]}>
      {toast && (
        <Animated.View
          key={toast.id}
          entering={FadeInDown.duration(220)}
          exiting={FadeOut.duration(160)}
          style={[styles.snackbar, { backgroundColor: colors.inverseSurface }]}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {toast.icon ? <Icon name={toast.icon} size={20} color={colors.inverseAccent} /> : null}
          <Text variant="subhead" style={[styles.flex, { color: colors.inverseText }]} numberOfLines={2}>
            {toast.title}
          </Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  toast: { paddingHorizontal: 16, paddingVertical: 10, maxWidth: 320 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  snackHost: { position: 'absolute', left: 12, right: 12, zIndex: 1000 },
  snackbar: { minHeight: 48, borderRadius: 4, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, elevation: 6 },
});
