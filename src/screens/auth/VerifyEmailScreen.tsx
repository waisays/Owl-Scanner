// VerifyEmailScreen.tsx - Shown after sign-up (and on every start) until the email address
// is confirmed. "I have confirmed" reloads the account from the server; "send again" has
// a 60 s pause so the mail server is not flooded; the user can also switch accounts.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button';
import { requestVerification } from '../../services/auth';
import { successFeedback } from '../../services/haptics';
import { useAuthStore } from '../../store/authStore';
import { authErrorMessage } from '../../utils/authForms';
import { AuthLayout, AuthNoticeBox } from './AuthLayout';

const RESEND_PAUSE_S = 60;

export function VerifyEmailScreen() {
  const { t } = useTranslation();
  const email = useAuthStore((s) => s.session?.user.email ?? '');
  const refresh = useAuthStore((s) => s.refresh);
  const logout = useAuthStore((s) => s.logout);
  const [message, setMessage] = useState<{ text: string; tone: 'info' | 'danger' } | null>(null);
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);
  // Sign-up already sent one email, so the first resend waits too.
  const [wait, setWait] = useState(RESEND_PAUSE_S);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const check = async () => {
    setChecking(true);
    setMessage(null);
    await refresh(true); // never throws; updates session.user.verified
    const state = useAuthStore.getState();
    if (state.status === 'signedIn' && !state.session?.user.verified) {
      setMessage(
        state.offline ? { text: t('errors.api.offline'), tone: 'danger' } : { text: t('auth.verify.notYet'), tone: 'info' },
      );
    } else {
      successFeedback();
    }
    setChecking(false);
  };

  const resend = async () => {
    setSending(true);
    setMessage(null);
    try {
      await requestVerification(email);
      setMessage({ text: t('auth.verify.sent'), tone: 'info' });
      setWait(RESEND_PAUSE_S);
    } catch (e) {
      setMessage({ text: authErrorMessage(e, 'other'), tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthLayout title={t('auth.verify.title')} subtitle={t('auth.verify.body', { email })}>
      {message ? <AuthNoticeBox message={message.text} tone={message.tone} /> : null}
      <Button title={t('auth.verify.done')} icon="check" loading={checking} onPress={() => void check()} />
      <Button
        title={wait > 0 ? t('auth.verify.resendIn', { seconds: wait }) : t('auth.verify.resend')}
        variant="secondary"
        icon="mail"
        loading={sending}
        disabled={wait > 0}
        onPress={() => void resend()}
      />
      <Button title={t('auth.verify.otherAccount')} variant="ghost" onPress={() => void logout()} />
    </AuthLayout>
  );
}
