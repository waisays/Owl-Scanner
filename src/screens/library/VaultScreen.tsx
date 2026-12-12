// VaultScreen.tsx - Private documents. Documents in the Vault are hidden from Home,
// Library, folders, search and the Toolbox pickers; this screen shows them only after a
// fingerprint / face / screen-lock check every time it opens. Documents are moved in and
// out from the document "More" menu.
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { EmptyState } from '../../components/EmptyState';
import { Screen } from '../../components/Screen';
import { DocumentCard } from '../../components/ui/DocumentCard';
import * as documentsRepo from '../../db/documents';
import type { RootStackScreenProps } from '../../navigation/types';
import { authenticate, canAuthenticate } from '../../services/biometrics';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { logError, userMessage } from '../../utils/errors';

type VaultState = 'checking' | 'locked' | 'noScreenLock' | 'open';

export function VaultScreen({ navigation }: RootStackScreenProps<'Vault'>) {
  const { t } = useTranslation();
  const [state, setState] = useState<VaultState>('checking');
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);

  const unlock = useCallback(async () => {
    if (!(await canAuthenticate())) {
      setState('noScreenLock');
      return;
    }
    setState((await authenticate(t('vault.reason'))) ? 'open' : 'locked');
  }, [t]);

  useEffect(() => {
    void unlock();
  }, [unlock]);

  // Reload whenever we come back (a document may have left the Vault meanwhile).
  useFocusEffect(
    useCallback(() => {
      if (state !== 'open') return;
      documentsRepo
        .listVaultDocuments()
        .then(setDocs)
        .catch((e: unknown) => {
          logError('vault.load', e);
          showToast(userMessage(e), 'error');
          setDocs([]);
        });
    }, [state]),
  );

  if (state === 'noScreenLock') {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('vault.title')} body={t('lock.noScreenLock')} />
      </Screen>
    );
  }

  if (state !== 'open') {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          title={t('vault.lockedTitle')}
          body={t('vault.lockedBody')}
          actionLabel={state === 'locked' ? t('lock.unlock') : undefined}
          actionIcon="lock"
          onAction={() => void unlock()}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <AppText color="textMuted">{t('vault.intro')}</AppText>
      {docs && docs.length === 0 ? (
        <EmptyState title={t('vault.emptyTitle')} body={t('vault.emptyBody')} />
      ) : (
        <Animated.View entering={FadeInDown.duration(300)}>
          <Card>
            {(docs ?? []).map((doc) => (
              <DocumentCard
                key={doc.id}
                variant="list"
                document={doc}
                onPress={() => navigation.navigate('Document', { documentId: doc.id })}
              />
            ))}
          </Card>
        </Animated.View>
      )}
      <Button title={t('common.close')} variant="ghost" onPress={() => navigation.goBack()} />
    </Screen>
  );
}
