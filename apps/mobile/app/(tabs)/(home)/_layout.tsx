import { Stack } from 'expo-router';
import { useLargeHeaderOptions } from '../../../src/lib/headerOptions';

export default function TabStack() {
  const options = useLargeHeaderOptions();
  return <Stack screenOptions={options} />;
}
