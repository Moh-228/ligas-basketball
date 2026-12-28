import { router, Stack } from 'expo-router';
import { Button, Empty, Screen } from '@/components/ui';
import { t } from '@/i18n/es';

export default function NotFound() {
  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <Empty message={t.crash.notFound} />
      <Button label={t.crash.home} onPress={() => router.replace('/')} />
    </Screen>
  );
}
