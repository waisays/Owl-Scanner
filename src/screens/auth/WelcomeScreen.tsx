// WelcomeScreen.tsx - First account screen after the welcome slides: explains why Owl
// Scanner needs a (free) account and leads to "create account" or "log in". Also shows
// why the user was signed out (session ended / account deleted).
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import type { AuthScreenProps } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { AuthLayout, AuthNoticeBox } from './AuthLayout';

export function WelcomeScreen({ navigation }: AuthScreenProps<'Welcome'>) {
  const { t } = useTranslation();
  const notice = useAuthStore((s) => s.notice);
  return (
    <AuthLayout title={t('auth.welcome.title')} subtitle={t('auth.welcome.body')}>
      {notice ? <AuthNoticeBox message={t(`auth.notice.${notice}`)} /> : null}
      <Button title={t('auth.welcome.create')} icon="sparkle" onPress={() => navigation.navigate('Register')} />
      <Button title={t('auth.welcome.login')} variant="secondary" onPress={() => navigation.navigate('Login')} />
    </AuthLayout>
  );
}
