import { router } from 'expo-router';
import { AppText, Button, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { privacyOwner } from '@/lib/privacy';
import { useSession } from '@/lib/session';

export default function Privacy() {
  const { responsible, contact } = privacyOwner;
  const { session } = useSession();
  // The arrow of the top bar is missing or unresponsive on some iPhones: this always leaves.
  const leave = () =>
    router.canGoBack() ? router.back() : router.replace(session ? '/' : '/sign-in');
  return (
    <Screen>
      <Button kind="secondary" label={t.common.back} onPress={leave} />
      <AppText muted>{t.privacy.updated}</AppText>
      {t.privacy.sections(responsible, contact).map((section) => (
        <Section key={section.title} title={section.title}>
          <AppText selectable>{section.body}</AppText>
        </Section>
      ))}
    </Screen>
  );
}
