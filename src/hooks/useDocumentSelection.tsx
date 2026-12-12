// useDocumentSelection.tsx - Multi-select for document lists (Library and folders).
// Long-press a row to start selecting, tap rows to pick or unpick them, then move the
// picked documents to a folder or delete them in one go. The hook owns the selection
// state, the action bar and the folder picker; screens just place `bar` and `sheet`.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, BackHandler } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChoiceSheet, type Choice } from '../components/ChoiceSheet';
import { SelectionBar } from '../components/SelectionBar';
import { successFeedback } from '../services/haptics';
import { TRASH_DAYS } from '../db/documents';
import { useLibraryStore } from '../store/libraryStore';
import { showToast } from '../store/toastStore';

// ChoiceSheet keys are strings, so the library root needs a key no folder id can have.
const ROOT_KEY = '__root__';

type Options = {
  /** Ids of the documents currently shown, in display order. */
  visibleIds: readonly string[];
  /**
   * Folder the list belongs to, marked in the move picker: null = library root,
   * undefined = mixed (search results from several folders), nothing marked.
   */
  currentFolderId: string | null | undefined;
  /** Called after a successful move or delete so the screen can reload its own list. */
  onChanged?: () => void;
};

type Selection = {
  active: boolean;
  /** undefined when not selecting, otherwise whether the row is picked. */
  selectedState: (id: string) => boolean | undefined;
  /** Row tap: toggles while selecting, otherwise runs `open`. */
  onRowPress: (id: string, open: () => void) => void;
  /** Row long-press: starts selecting with this row picked (or toggles it). */
  onRowLongPress: (id: string) => void;
  clear: () => void;
  bar: ReactNode;
  sheet: ReactNode;
};

export function useDocumentSelection({ visibleIds, currentFolderId, onChanged }: Options): Selection {
  const { t } = useTranslation();
  const folders = useLibraryStore((s) => s.folders);
  const [active, setActive] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [moveOpen, setMoveOpen] = useState(false);

  // Drop ids that are no longer in the list (deleted, moved away, filtered by search).
  useEffect(() => {
    setSelected((prev) => {
      const visible = new Set(visibleIds);
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [visibleIds]);

  // Android back button leaves selection mode instead of leaving the screen.
  useEffect(() => {
    if (!active) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActive(false);
      setSelected(new Set());
      return true;
    });
    return () => sub.remove();
  }, [active]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setActive(false);
    setSelected(new Set());
  }, []);

  const onRowPress = useCallback(
    (id: string, open: () => void) => {
      if (active) toggle(id);
      else open();
    },
    [active, toggle],
  );

  const onRowLongPress = useCallback(
    (id: string) => {
      if (!active) {
        setActive(true);
        setSelected(new Set([id]));
      } else {
        toggle(id);
      }
    },
    [active, toggle],
  );

  const ids = useMemo(() => [...selected], [selected]);
  const allSelected = visibleIds.length > 0 && selected.size === visibleIds.length;

  const finish = (message: string) => {
    successFeedback();
    showToast(message, 'success');
    clear();
    onChanged?.();
  };

  const moveTo = async (key: string) => {
    const target = key === ROOT_KEY ? null : key;
    const count = ids.length;
    if (await useLibraryStore.getState().moveDocuments(ids, target)) {
      finish(t('library.movedMany', { count }));
    }
  };

  const confirmDelete = () => {
    const count = ids.length;
    Alert.alert(t('library.deleteSelectedTitle', { count }), t('library.deleteSelectedBody', { days: TRASH_DAYS }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          if (await useLibraryStore.getState().deleteDocuments(ids)) {
            finish(t('library.deletedMany', { count }));
          }
        },
      },
    ]);
  };

  const folderChoices: Choice<string>[] = [
    { key: ROOT_KEY, label: t('review.noFolder'), icon: 'library', selected: currentFolderId === null },
    ...folders.map((f) => ({
      key: f.id,
      label: f.name,
      icon: 'library' as const,
      subtitle: t('common.documents', { count: f.documentCount }),
      selected: f.id === currentFolderId,
    })),
  ];

  const bar = active ? (
    <SelectionBar
      count={selected.size}
      allSelected={allSelected}
      onToggleAll={() => setSelected(allSelected ? new Set() : new Set(visibleIds))}
      onMove={() => {
        // Folder names may be stale when this list was opened from elsewhere.
        void useLibraryStore.getState().refresh();
        setMoveOpen(true);
      }}
      onDelete={confirmDelete}
      onDone={clear}
    />
  ) : null;

  const sheet = (
    <ChoiceSheet
      visible={moveOpen}
      title={t('library.moveSelectedTitle')}
      choices={folderChoices}
      onSelect={(key) => void moveTo(key)}
      onClose={() => setMoveOpen(false)}
    />
  );

  return {
    active,
    selectedState: (id) => (active ? selected.has(id) : undefined),
    onRowPress,
    onRowLongPress,
    clear,
    bar,
    sheet,
  };
}
