import { Tabs } from 'expo-router/js-tabs';
import { GlassTabBar } from '../../src/components/GlassTabBar';
import { MaterialTabBar } from '../../src/components/MaterialTabBar';
import { material } from '../../src/lib/platform';
import { useAppTheme } from '../../src/theme';

export default function TabsLayout() {
  const { colors } = useAppTheme();
  return (
    <Tabs
      tabBar={(props) => (material ? <MaterialTabBar {...props} /> : <GlassTabBar {...props} />)}
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="(home)" options={{ title: 'Home' }} />
      <Tabs.Screen name="search" options={{ title: 'Search' }} />
      <Tabs.Screen name="library" options={{ title: 'Library' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
