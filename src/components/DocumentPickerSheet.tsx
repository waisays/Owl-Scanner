// DocumentPickerSheet.tsx - Bottom sheet that lets the user choose one document from the
// library (newest first). Used by Toolbox tools that work on an existing document.
// Loads the list each time it opens, so it always matches what is stored.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as documentsRepo from '../db/documents';
import { showToast } from '../store/toastStore';
import type { DocumentKind, DocumentRecord } from '../types/models';
import { logError, userMessage } from '../utils/errors';
import { ChoiceSheet, type Choice } from './ChoiceSheet';

type Props = {
  visible: boolean;
  title: string;
  /** Only offer documents of this kind (e.g. 'scan' for tools that need page images). */
  kind?: DocumentKind;
  onPick: (doc: DocumentRecord) => void;
  onClose: () => void;
  /** Called instead of showing an empty sheet when no document qualifies. */
  onEmpty: () => void;
};

export function DocumentPickerSheet({ visible, title, kind, onPick, onClose, onEmpty }: Props) {
  const { t } = useTranslation();
  const [docs, setDocs] = useState<DocumentRecord[] | null>(null);

  useEffect(() => {
    if (!visible) {
      setDocs(null);
      return;
    }
    let active = true;
    documentsRepo
      .listAllDocuments('updated')
      .then((all) => {
        if (!active) return;
        const list = kind ? all.filter((d) => d.kind === kind) : all;
        if (list.length === 0) {
          onEmpty();
          return;
        }
        setDocs(list);
      })
      .catch((e: unknown) => {
        logError('documentPicker.load', e);
        showToast(userMessage(e), 'error');
        onClose();
      });
    return () => {
      active = false;
    };
    // Reload only when the sheet opens; onEmpty / onClose are plain parent callbacks.
  }, [visible, kind]);

  const choices: Choice<string>[] = (docs ?? []).map((d) => ({
    key: d.id,
    label: d.title,
    icon: d.kind === 'pdf' ? 'file' : 'image',
    subtitle: t('common.pages', { count: d.pageCount }),
  }));

  return (
    <ChoiceSheet
      visible={visible && docs !== null}
      title={title}
      choices={choices}
      onSelect={(id) => {
        // ChoiceSheet has already called onClose at this point.
        const doc = docs?.find((d) => d.id === id);
        if (doc) onPick(doc);
      }}
      onClose={onClose}
    />
  );
}
