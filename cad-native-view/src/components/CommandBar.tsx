import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useAtomValue } from 'jotai';
import { useTranslation } from '../i18n';
import { commandHistoryAtom } from '../state/workspace';
import type { DrawingCommandGuide, ThreeEditorHandle } from '../types/editor';
import { Icon } from './Icon';
import { localizeCommandGuide } from '../lib/commandGuide';

export function CommandBar({
  disabled,
  editor,
  onCommand,
  message,
}: {
  disabled: boolean;
  editor: ThreeEditorHandle | null;
  onCommand: (command: string) => void;
  message: string;
}) {
  const [value, setValue] = useState('');
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = useAtomValue(commandHistoryAtom);
  const historyIndex = useRef(-1);
  const { t } = useTranslation();
  const guide = useMemo(
    () => localizeCommandGuide(editor?.getCommandGuide() || [], t),
    [editor, t],
  );
  const query = value.trim().toLocaleLowerCase();
  const suggestions = useMemo(() => {
    if (!query || /^[#@+-]?(?:\d|\.)/.test(query)) return [];
    const exact = guide.some((item) =>
      [item.command, item.alias].some((candidate) => candidate?.toLocaleLowerCase() === query),
    );
    if (exact) return [];
    return guide
      .filter((item) =>
        `${item.command} ${item.alias} ${item.name}`.toLocaleLowerCase().includes(query),
      )
      .slice(0, 8);
  }, [guide, query]);
  const selectedSuggestion = suggestions[suggestionIndex];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onCommand(selectedSuggestion?.command || value.trim());
    setValue('');
    setSuggestionIndex(0);
    historyIndex.current = -1;
  }

  function runSuggestion(item: DrawingCommandGuide) {
    runCommand(item.command);
  }

  function runCommand(command: string) {
    onCommand(command);
    setValue('');
    setSuggestionIndex(0);
    historyIndex.current = -1;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault();
      setSuggestionIndex((index) => (index + 1) % suggestions.length);
      return;
    }
    if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault();
      setSuggestionIndex((index) => (index - 1 + suggestions.length) % suggestions.length);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      historyIndex.current = Math.min(historyIndex.current + 1, history.length - 1);
      setValue(history[historyIndex.current] || '');
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      historyIndex.current = Math.max(-1, historyIndex.current - 1);
      setValue(history[historyIndex.current] || '');
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setValue('');
      setSuggestionIndex(0);
      onCommand('ESC');
    }
  }

  return (
    <div className="command-area">
      <div
        className="command-message"
        role="status"
        aria-label={t('command.messageLabel')}
        title={message}
      >
        {message || t('command.ready')}
      </div>
      <form onSubmit={submit}>
        <Icon name="terminal" size={17} />
        <label htmlFor="cad-command" className="command-label">
          {t('command.label')}
        </label>
        <input
          id="cad-command"
          aria-label={t('command.inputLabel')}
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          aria-controls="cad-command-suggestions"
          placeholder={t('command.placeholder')}
          value={value}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setValue(event.target.value);
            setSuggestionIndex(0);
            historyIndex.current = -1;
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          className="command-history-toggle"
          type="button"
          aria-expanded={historyOpen}
          aria-label={t('command.history')}
          title={t('command.history')}
          disabled={!history.length}
          onClick={() => setHistoryOpen((open) => !open)}
        >
          {t('command.history')}
        </button>
        <kbd>↵</kbd>
        {historyOpen && (
          <div className="command-history-list" role="log" aria-label={t('command.history')}>
            {history.map((command, index) => (
              <button
                key={`${command}-${index}`}
                type="button"
                onClick={() => {
                  setHistoryOpen(false);
                  runCommand(command);
                }}
              >
                {command}
              </button>
            ))}
          </div>
        )}
        {suggestions.length > 0 && (
          <div
            id="cad-command-suggestions"
            className="command-suggestions"
            role="listbox"
            aria-label={t('command.suggestions')}
          >
            {suggestions.map((item, index) => (
              <button
                key={item.command}
                type="button"
                role="option"
                aria-selected={index === suggestionIndex}
                className={index === suggestionIndex ? 'is-selected' : ''}
                onMouseEnter={() => setSuggestionIndex(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => runSuggestion(item)}
              >
                <code>{item.command}</code>
                <span>{item.name}</span>
                {item.alias && <kbd>{item.alias}</kbd>}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );
}
