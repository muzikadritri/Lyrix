import { createStore } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

/** Show a short glass confirmation at the top of the screen. */
export function showToast(title: string, icon: IconName = 'check') {
  toastStore.setState({ id: nextId++, title, icon });
}

export function ToastHost() {
  const toast = useStore(toastStore);
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      if (toastStore.getState()?.id === toast.id) toastStore.setState(null);
    }, 2200);
    return () => clearTimeout(t);
  }, [toast]);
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

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000 },
  toast: { paddingHorizontal: 16, paddingVertical: 10, maxWidth: 320 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
