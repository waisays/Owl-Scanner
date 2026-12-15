// AccountScreen.tsx - The signed-in account: name (editable), email, plan and today's tasks
// left (store/usageStore: server hook + tasks done offline), change
// password, log out, and delete account. Deleting asks for the password, deletes the
// account on the server (documents, usage and entitlements go with it by cascade), then
// removes every local document and folder and ends the session.
// The cloud copy card shows how many documents still wait for upload (services/sync.ts)
// and offers an immediate upload.
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { TextField } from '../../components/TextField';
import { FREE_DAILY_TASKS, PRO_PLAN_NAME } from '../../config/plans';
import { getSyncCounts, type SyncCounts } from '../../db/sync';
import type { RootStackScreenProps } from '../../navigation/types';
import { deleteAccountEverywhere } from '../../services/accountDeletion';
import * as auth from '../../services/auth';
import { successFeedback } from '../../services/haptics';
import { syncNow } from '../../services/sync';
import { useAuthStore } from '../../store/authStore';
import { useUsageStore } from '../../store/usageStore';
import { showToast } from '../../store/toastStore';
import { makeStyles, spacing } from '../../theme';
import { authErrorMessage, passwordProblem } from '../../utils/authForms';
import { logError } from '../../utils/errors';
import { formatNumber } from '../../utils/format';

type Panel = 'none' | 'password' | 'delete';

export function AccountScreen(_props: RootStackScreenProps<'Account'>) {
  const styles = useStyles();
  const { t } = useTranslation();
  const session = useAuthStore((s) => s.session);
  const offline = useAuthStore((s) => s.offline);
  const [name, setName] = useState(session?.user.name ?? '');
  const [savingName, setSavingName] = useState(false);
  // Today's counter (store keeps it across screens, counts offline tasks too).
  const usedTasks = useUsageStore((s) => s.used);
  const serverPro = useUsageStore((s) => s.pro);
  const [panel, setPanel] = useState<Panel>('none');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncCounts, setSyncCounts] = useState<SyncCounts | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadSyncCounts = useCallback(() => {
    getSyncCounts()
      .then(setSyncCounts)
      .catch((e: unknown) => logError('account.syncCounts', e));
  }, []);
  useFocusEffect(loadSyncCounts);

  const uploadNow = async () => {
    setSyncing(true);
    await syncNow(); // never rejects; failures stay queued and retry by themselves
    setSyncing(false);
    loadSyncCounts();
  };

  // Tasks left today: best effort refresh from the server hook (never throws).
  useFocusEffect(
    useCallback(() => {
      void useUsageStore.getState().refresh();
    }, []),
  );

  if (!session) return null;
  const user = session.user;
  const pro = serverPro || user.plan === 'pro';
  // The focus refresh above also starts a new day's counter after midnight.
  const tasksLeft = pro ? null : Math.max(0, FREE_DAILY_TASKS - usedTasks);

  const openPanel = (next: Panel) => {
    setPanel(panel === next ? 'none' : next);
    setOldPassword('');
    setNewPassword('');
    setPassword('');
    setFieldError(null);
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === user.name) return;
    setSavingName(true);
    try {
      const updated = await auth.updateProfile(session, { name: trimmed });
      await useAuthStore.getState().setUser(updated);
      showToast(t('account.saved'), 'success');
    } catch (e) {
      showToast(authErrorMessage(e, 'other'), 'error');
    } finally {
      setSavingName(false);
    }
  };

  const changePassword = async () => {
    const problem = passwordProblem(newPassword);
    if (!oldPassword || problem) {
      setFieldError(problem ? t(problem) : t('auth.errors.wrongPassword'));
      return;
    }
    setBusy(true);
    setFieldError(null);
    try {
      const next = await auth.changePassword(session, oldPassword, newPassword);
      await useAuthStore.getState().setSession(next);
      successFeedback();
      showToast(t('account.passwordChanged'), 'success');
      openPanel('none');
    } catch (e) {
      setFieldError(authErrorMessage(e, 'password'));
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = () => {
    if (!password) {
      setFieldError(t('auth.errors.wrongPassword'));
      return;
    }
    Alert.alert(t('account.deleteConfirmTitle'), t('account.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.deleteForever'),
        style: 'destructive',
        onPress: () => void runDelete(),
      },
    ]);
  };

  const runDelete = async () => {
    setBusy(true);
    setFieldError(null);
    // Server first, then local data, then the session (services/accountDeletion.ts).
    const result = await deleteAccountEverywhere(session, password);
    if (!result.ok) {
      setFieldError(authErrorMessage(result.error, 'delete'));
      setBusy(false);
      return;
    }
    if (result.localWipe === 'failed') showToast(t('account.localWipeFailed'), 'error');
  };

  return (
    <Screen>
      {offline ? (
        <AppText variant="caption" color="warning">
          {t('account.offline')}
        </AppText>
      ) : null}
      <Card>
        <View style={styles.gap}>
          <TextField
            label={t('auth.name')}
            value={name}
            onChangeText={setName}
            maxLength={100}
            returnKeyType="done"
            onSubmitEditing={() => void saveName()}
          />
          {name.trim() && name.trim() !== user.name ? (
            <Button title={t('common.save')} loading={savingName} onPress={() => void saveName()} />
          ) : null}
          <View>
            <AppText variant="label" color="textMuted">
              {t('auth.email')}
            </AppText>
            <AppText>{user.email}</AppText>
          </View>
          <View>
            <AppText variant="label" color="textMuted">
              {t('account.plan')}
            </AppText>
            <AppText>{pro ? PRO_PLAN_NAME : t('account.freePlan')}</AppText>
            {!pro && tasksLeft !== null ? (
              <AppText variant="caption" color="textMuted">
                {t('account.tasksLeft', {
                  left: formatNumber(tasksLeft),
                  limit: formatNumber(FREE_DAILY_TASKS),
                })}
              </AppText>
            ) : null}
          </View>
        </View>
      </Card>

      <Card>
        <View style={styles.gap}>
          <AppText variant="subheading">{t('account.cloudCopy')}</AppText>
          <AppText variant="caption" color="textMuted">
            {t('account.cloudCopyHint')}
          </AppText>
          {syncCounts ? (
            <AppText color={syncCounts.failing > 0 ? 'accent' : 'text'}>
              {syncCounts.pending === 0
                ? t('account.cloudUpToDate')
                : syncCounts.failing > 0
                  ? t('account.cloudRetrying', { n: formatNumber(syncCounts.failing) })
                  : t('account.cloudWaiting', { n: formatNumber(syncCounts.pending) })}
            </AppText>
          ) : null}
          {syncCounts && syncCounts.pending > 0 ? (
            <Button title={t('account.syncNow')} variant="secondary" loading={syncing} onPress={() => void uploadNow()} />
          ) : null}
        </View>
      </Card>

      <Card>
        <View style={styles.gap}>
          <Button title={t('account.changePassword')} variant="secondary" onPress={() => openPanel('password')} />
          {panel === 'password' ? (
            <>
              <TextField
                label={t('account.currentPassword')}
                value={oldPassword}
                onChangeText={setOldPassword}
                password
                autoCapitalize="none"
                autoComplete="current-password"
              />
              <TextField
                label={t('account.newPassword')}
                value={newPassword}
                onChangeText={setNewPassword}
                password
                autoCapitalize="none"
                autoComplete="new-password"
              />
              {fieldError ? (
                <AppText variant="caption" color="danger">
                  {fieldError}
                </AppText>
              ) : null}
              <Button title={t('account.savePassword')} loading={busy} onPress={() => void changePassword()} />
            </>
          ) : null}
          <Button title={t('account.logout')} icon="logout" variant="ghost" onPress={() => void useAuthStore.getState().logout()} />
        </View>
      </Card>

      <Card>
        <View style={styles.gap}>
          <AppText variant="subheading">{t('account.deleteTitle')}</AppText>
          <AppText variant="caption" color="textMuted">
            {t('account.deleteBody')}
          </AppText>
          {panel === 'delete' ? (
            <>
              <TextField
                label={t('auth.password')}
                value={password}
                onChangeText={setPassword}
                password
                autoCapitalize="none"
                autoComplete="current-password"
              />
              {fieldError ? (
                <AppText variant="caption" color="danger">
                  {fieldError}
                </AppText>
              ) : null}
              <Button title={t('account.deleteForever')} variant="danger" icon="trash" loading={busy} onPress={deleteAccount} />
            </>
          ) : (
            <Button title={t('account.deleteTitle')} variant="danger" icon="trash" onPress={() => openPanel('delete')} />
          )}
        </View>
      </Card>
    </Screen>
  );
}

const useStyles = makeStyles(() => ({
  gap: { gap: spacing.md },
}));
