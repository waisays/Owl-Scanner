// TrashScreen.tsx - Documents moved to the trash. Tap one to restore it or delete it for
// good; "Empty trash" deletes them all. Each row says how many days are left before the
// app removes it automatically (TRASH_DAYS after it was trashed, see App boot).
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { ChoiceSheet, type Choice } from '../../components/ChoiceSheet';
import { EmptyState } from '../../components/EmptyState';
import { Screen } from '../../components/Screen';
import { DocumentCard } from '../../components/ui/DocumentCard';
import * as documentsRepo from '../../db/documents';
import type { RootStackScreenProps } from '../../navigation/types';
import { successFeedback } from '../../services/haptics';
import { useLibraryStore } from '../../store/libraryStore';
import { showToast } from '../../store/toastStore';
import type { DocumentRecord } from '../../types/models';
import { logError, userMessage } from '../../utils/errors';

type Action = 'restore' | 'delete';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days until the automatic removal (never below 0). */
const daysLeft = (trashedAt: string | null): number =>
  trashedAt
    ? Math.max(0, documentsRepo.TRASH_DAYS - Math.floor((Date.now() - new Date(trashedAt).getTime()) / DAY_MS))
    : documentsRepo.TRASH_DAYS;

export function TrashScreen(_props: RootStackScreenProps<'Trash'>) {
  const { t } = useTranslation();
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);
  const [current, setCurrent] = useState<DocumentRecord | null>(null);

  const load = useCallback(async () => {
    try {
      setDocs(await documentsRepo.listTrashedDocuments());
    } catch (e) {
      logError('trash.load', e);
      showToast(userMessage(e), 'error');
      setDocs([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const restore = async (doc: DocumentRecord) => {
    if (await useLibraryStore.getState().restoreDocuments([doc.id])) {
      successFeedback();
      showToast(t('trash.restored', { name: doc.title }), 'success');
    }
    await load();
  };

  const confirmDelete = (ids: string[], title: string, body: string) => {
    Alert.alert(title, body, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('trash.deleteForever'),
        style: 'destructive',
        onPress: async () => {
          if (await useLibraryStore.getState().deleteForever(ids)) {
            showToast(t('trash.deleted', { count: ids.length }), 'success');
          }
          await load();
        },
      },
    ]);
  };

  const choices: Choice<Action>[] = [
    { key: 'restore', label: t('trash.restore'), icon: 'undo' },
    { key: 'delete', label: t('trash.deleteForever'), icon: 'trash', destructive: true },
  ];

  if (docs && docs.length === 0) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={t('trash.emptyTitle')} body={t('trash.emptyBody', { days: documentsRepo.TRASH_DAYS })} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <AppText color="textMuted">{t('trash.intro', { days: documentsRepo.TRASH_DAYS })}</AppText>
      <Animated.View entering={FadeInDown.duration(300)}>
        <Card>
          {(docs ?? []).map((doc) => (
            <DocumentCard key={doc.id} variant="list" document={doc.isLocked ? { ...doc, thumbnailUri: null } : doc} onPress={() => setCurrent(doc)} />
          ))}
        </Card>
      </Animated.View>
      {docs && docs.length > 0 ? (
        <>
          <AppText variant="caption" color="textFaint">
            {t('trash.oldest', { count: Math.min(...docs.map((d) => daysLeft(d.trashedAt))) })}
          </AppText>
          <Button
            title={t('trash.emptyAll')}
            icon="trash"
            variant="secondary"
            onPress={() =>
              confirmDelete(
                docs.map((d) => d.id),
                t('trash.emptyAllTitle'),
                t('trash.emptyAllBody', { count: docs.length }),
              )
            }
          />
        </>
      ) : null}

      <ChoiceSheet
        visible={current !== null}
        title={current ? `${current.title} · ${t('trash.daysLeft', { count: daysLeft(current.trashedAt) })}` : ''}
        choices={choices}
        onSelect={(action) => {
          if (!current) return;
          if (action === 'restore') void restore(current);
          else confirmDelete([current.id], t('trash.deleteOneTitle'), t('trash.deleteOneBody', { name: current.title }));
        }}
        onClose={() => setCurrent(null)}
      />
    </Screen>
  );
}
