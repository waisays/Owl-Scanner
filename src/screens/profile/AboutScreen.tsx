// AboutScreen.tsx - About Owl Scanner: logo, "Owl Scanner by <company>", version, links to
// the privacy policy, terms and account deletion page, contact email, and the legal notice
// (Impressum: company, address, representative, register, VAT id). All company details come
// from src/config/brand.ts; while they are not filled in, a clear notice is shown instead
// of made-up data.
import { View } from 'react-native';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { Card } from '../../components/Card';
import { ListItem } from '../../components/ListItem';
import { OwlLogo } from '../../components/OwlLogo';
import { Screen } from '../../components/Screen';
import { SectionHeader } from '../../components/SectionHeader';
import { BRAND, COMPANY, LEGAL_URLS, missingBrandFields } from '../../config/brand';
import type { RootStackScreenProps } from '../../navigation/types';
import { openEmail, openWebPage } from '../../services/links';
import { makeStyles, spacing } from '../../theme';

export function AboutScreen(_props: RootStackScreenProps<'About'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const complete = missingBrandFields().length === 0;

  // Legal notice lines that are filled in (label, value).
  const imprint: [string, string][] = [];
  if (COMPANY.name) imprint.push([t('about.company'), COMPANY.name]);
  if (COMPANY.address?.length) imprint.push([t('about.address'), [...COMPANY.address, COMPANY.country ?? ''].filter(Boolean).join('\n')]);
  if (COMPANY.representative) imprint.push([t('about.representative'), COMPANY.representative]);
  if (COMPANY.register) imprint.push([t('about.register'), COMPANY.register]);
  if (COMPANY.vatId) imprint.push([t('about.vatId'), COMPANY.vatId]);

  return (
    <Screen edges={['bottom']}>
      <View style={styles.hero}>
        <OwlLogo size={88} />
        <AppText variant="title" align="center">
          {BRAND.appName}
        </AppText>
        {COMPANY.name ? (
          <AppText color="textMuted" align="center">
            {t('about.byCompany', { app: BRAND.appName, company: COMPANY.name })}
          </AppText>
        ) : null}
        <AppText variant="caption" color="textFaint" align="center">
          {t('profile.version', { version })}
        </AppText>
      </View>

      <Card>
        <ListItem icon="lock" iconColor="secondary" title={t('about.privacy')} showChevron onPress={() => void openWebPage(LEGAL_URLS.privacy)} />
        <ListItem icon="file" iconColor="secondary" title={t('about.terms')} showChevron onPress={() => void openWebPage(LEGAL_URLS.terms)} />
        <ListItem
          icon="trash"
          iconColor="textMuted"
          title={t('about.deleteAccount')}
          showChevron
          onPress={() => void openWebPage(LEGAL_URLS.deleteAccount)}
        />
        {BRAND.supportEmail ? (
          <ListItem
            icon="mail"
            iconColor="accent"
            title={t('about.contact')}
            subtitle={BRAND.supportEmail}
            onPress={() => void openEmail(BRAND.supportEmail as string)}
          />
        ) : null}
      </Card>

      <SectionHeader title={t('about.imprint')} />
      <Card>
        <View style={styles.imprint}>
          {imprint.map(([label, value]) => (
            <View key={label}>
              <AppText variant="label" color="textMuted">
                {label}
              </AppText>
              <AppText selectable>{value}</AppText>
            </View>
          ))}
          {!complete ? (
            <AppText variant="caption" color="textMuted">
              {t('about.detailsMissing')}
            </AppText>
          ) : null}
        </View>
      </Card>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  hero: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  imprint: { gap: spacing.md },
}));
