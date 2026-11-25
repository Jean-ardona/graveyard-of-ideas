import { useState } from 'react';
import { useStore } from 'zustand';
import { appStore } from '../../store/appStore';
import type { GraveyardStore } from '../../store/graveyardStore';
import { COPY, errorMessage, importQuestion } from '../copy';
import { Button, FileButton } from '../kit';
import { downloadText } from './downloadText';

const EXPORT_FILENAME = 'graveyard-of-ideas.json';

interface ExportImportProps {
  store?: GraveyardStore;
  save?: (filename: string, text: string) => void;
}

/** Export to a JSON file, and import from one with a confirmation before anything is replaced. */
export default function ExportImport({ store = appStore, save = downloadText }: ExportImportProps) {
  const [message, setMessage] = useState<string | null>(null);
  const pending = useStore(store, (state) => state.pendingImport);

  function exportFile(): void {
    save(EXPORT_FILENAME, store.getState().exportJson());
    setMessage(COPY.menu.exported);
  }

  async function chooseFile(file: File): Promise<void> {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setMessage(errorMessage('invalid_json'));
      return;
    }
    const result = store.getState().prepareImport(text);
    setMessage(result.ok ? null : errorMessage(result.error));
  }

  function replace(): void {
    setMessage(store.getState().confirmReplace() ? COPY.menu.imported : null);
  }

  function keep(): void {
    store.getState().cancelImport();
    setMessage(null);
  }

  return (
    <div className="menu-data">
      <div className="menu-row">
        <Button onClick={exportFile}>{COPY.menu.export}</Button>
        <FileButton label={COPY.menu.import} accept="application/json,.json" onFile={(file) => void chooseFile(file)} />
      </div>
      {pending !== null && (
        <div role="alertdialog" aria-label={COPY.menu.import} className="menu-confirm">
          <p>{importQuestion(pending.projects.length)}</p>
          <div className="menu-row">
            <Button autoFocus onClick={keep}>
              {COPY.menu.importKeep}
            </Button>
            <Button onClick={replace}>{COPY.menu.importReplace}</Button>
          </div>
        </div>
      )}
      {message !== null && <p role="status">{message}</p>}
    </div>
  );
}
