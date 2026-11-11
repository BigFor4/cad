import { useMemo, useState } from 'react';
import { useTranslation } from '../i18n';
import type { ThreeEditorHandle } from '../types/editor';
import { Icon } from './Icon';
import { localizeCommandGuide } from '../lib/commandGuide';

export function CommandPalette({
  editor,
  disabled,
  onChoose,
  guide = false,
}: {
  editor: ThreeEditorHandle | null;
  disabled: boolean;
  onChoose: (command: string) => void;
  guide?: boolean;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const commands = useMemo(
    () => localizeCommandGuide(editor?.getCommandGuide() || [], t),
    [editor, t],
  );
  const filtered = commands.filter((command) =>
    `${command.command} ${command.alias} ${command.name}`
      .toLocaleLowerCase()
      .includes(query.toLocaleLowerCase()),
  );
  return (
    <div className="command-palette">
      <label className="search-field">
        <Icon name="search" size={16} />
        <input
          autoFocus
          aria-label={t('menu.commandPalette')}
          placeholder={t('command.placeholder')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="command-catalog">
        {filtered.map((command) => (
          <button
            key={command.command}
            disabled={disabled && !guide}
            onClick={() => onChoose(command.command)}
          >
            <span className="catalog-title">
              <code>{command.command}</code>
              <span>{t(`guide.${command.command}`, { defaultValue: command.name })}</span>
              <kbd>{command.alias || '↵'}</kbd>
            </span>
            {guide && <span className="catalog-syntax">{command.syntax}</span>}
          </button>
        ))}
      </div>
      {!filtered.length && <p className="muted">{t('layers.noResults')}</p>}
    </div>
  );
}
