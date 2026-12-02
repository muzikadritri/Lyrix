import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { Button } from '../src/components/Button';
import { EmptyState } from '../src/components/EmptyState';
import { useAppTheme } from '../src/theme';

export default function NotFound() {
  const { colors } = useAppTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: 'Not Found' }} />
      <EmptyState
        icon="quote"
        title="This page doesn’t exist"
        message="The link may be out of date."
        action={<Button title="Go Home" onPress={() => router.replace('/')} />}
      />
    </View>
  );
}
