import { useState } from 'react';
import type { EditorSnapshot, ThreeEditorHandle } from '../types/editor';
import { useTranslation } from '../i18n';

export function BlockTextPicker({
  snapshot,
  editor,
  onChoose,
}: {
  snapshot: EditorSnapshot;
  editor: ThreeEditorHandle | null;
  onChoose: () => void;
}) {
  const { t } = useTranslation();
  const [entries] = useState(snapshot.blockTexts || []);
  return (
    <div className="block-text-picker">
      <p>{t('menu.blockTextHint')}</p>
      {entries.map((entry) => (
        <button
          key={entry.id}
          className="button secondary"
          onClick={() => {
            editor?.selectObject(entry.id);
            onChoose();
          }}
        >
          {entry.text}
        </button>
      ))}
    </div>
  );
}
