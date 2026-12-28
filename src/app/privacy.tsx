import { AppText, Screen, Section } from '@/components/ui';
import { t } from '@/i18n/es';
import { privacyOwner } from '@/lib/privacy';

export default function Privacy() {
  const { responsible, contact } = privacyOwner;
  return (
    <Screen>
      <AppText muted>{t.privacy.updated}</AppText>
      {t.privacy.sections(responsible, contact).map((section) => (
        <Section key={section.title} title={section.title}>
          <AppText selectable>{section.body}</AppText>
        </Section>
      ))}
    </Screen>
  );
}
