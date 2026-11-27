import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import {
  buryNewProject,
  editProject,
  exportData,
  honor,
  importData,
  QUALITY_LEVELS,
  remove,
  restAgain,
  resurrect,
  seedDemoProjects,
} from '../domain';
import type {
  AppData,
  BuryNewProjectResult,
  ImportError,
  Project,
  ProjectCreateOptions,
  ProjectInput,
  QualityLevel,
} from '../domain';
import { loadData, saveData } from './persistence';
import type { LoadResult, StorageError, StorageLike } from './persistence';

export type PrepareImportResult =
  | { ok: true; projectCount: number }
  | { ok: false; error: ImportError };

type Mutation = { ok: true; projects: Project[] } | { ok: false };

export interface GraveyardState {
  data: AppData;
  /** Human-readable notice about the last load (for example corrupted data), or null. */
  warning: string | null;
  /** Last storage failure; the in-memory data is kept either way. */
  saveError: StorageError | null;
  /** Validated import waiting for the user to confirm the replacement. */
  pendingImport: AppData | null;

  buryNewProject: (...args: DomainArgs<typeof buryNewProject>) => ReturnType<typeof buryNewProject>;
  /**
   * The real save of the burial ritual. Buries `input` in the slot allocated from the very list it
   * writes to, then flushes persistence synchronously before returning. A refusal leaves the store untouched.
   */
  commitBurial: (input: ProjectInput, opts?: ProjectCreateOptions) => BuryNewProjectResult;
  /** Resurrects a project and flushes persistence synchronously, like `commitBurial`. */
  resurrect: (id: string, input: Parameters<typeof resurrect>[1]) => ReturnType<typeof resurrect>;
  restAgain: (id: string) => ReturnType<typeof restAgain>;
  honor: (id: string, input: Parameters<typeof honor>[1]) => ReturnType<typeof honor>;
  remove: (id: string) => ReturnType<typeof remove>;
  /** Saves text edits made in a book. A change that alters nothing leaves the data untouched. */
  editProject: (id: string, edit: Parameters<typeof editProject>[1]) => ReturnType<typeof editProject>;

  exportJson: () => string;
  prepareImport: (json: string) => PrepareImportResult;
  confirmReplace: () => boolean;
  cancelImport: () => void;

  /** Changes the saved quality level. Unknown values and no-op changes are ignored. */
  setQuality: (quality: QualityLevel) => void;
  /** Changes the saved calm mode flag. Non-boolean values and no-op changes are ignored. */
  setCalmMode: (calmMode: boolean) => void;
  /** Changes the saved reduced animations flag. Non-boolean values and no-op changes are ignored. */
  setReducedMotion: (reducedMotion: boolean) => void;
  /** Saves that the guardian intro was started. Non-boolean values and no-op changes are ignored. */
  setIntroSeen: (introSeen: boolean) => void;
  /** Saves the sound mute. Non-boolean values and no-op changes are ignored. */
  setMuted: (muted: boolean) => void;

  dismissWarning: () => void;
  setSaveError: (error: StorageError | null) => void;
}

type DomainArgs<F extends (...args: never[]) => unknown> = Parameters<F> extends [infer Input, unknown, ...infer Rest]
  ? [Input, ...Rest]
  : never;

export type GraveyardStore = StoreApi<GraveyardState>;

/**
 * Loads the saved data and seeds the demo projects on a first launch (missing or reset data)
 * and saves them at once. Data that failed to load is never seeded and counts as seeded,
 * so the demo projects cannot appear later next to what the user had before.
 */
function startData(storage: StorageLike | null): LoadResult {
  const loaded = loadData(storage);
  if (loaded.warning !== null) return { ...loaded, data: { ...loaded.data, seeded: true } };
  if (loaded.data.seeded) return loaded;

  const data = seedDemoProjects(loaded.data);
  return { ...loaded, data, error: saveData(storage, data) };
}

/** Creates the store, loading (and validating) whatever the storage holds. */
export function createGraveyardStore(storage: StorageLike | null): GraveyardStore {
  const loaded = startData(storage);

  return createStore<GraveyardState>()((set, get) => {
    /** Applies a domain result: only a successful one changes the data. */
    function commit<R extends Mutation>(result: R): R {
      if (result.ok) set({ data: { ...get().data, projects: result.projects } });
      return result;
    }

    /** Applies a domain result and saves at once, so a reload right after keeps the change. */
    function commitAndSave<R extends Mutation>(result: R): R {
      if (commit(result).ok) set({ saveError: saveData(storage, get().data) });
      return result;
    }
    return {
      data: loaded.data,
      warning: loaded.warning,
      saveError: loaded.error,
      pendingImport: null,

      buryNewProject: (input, opts) => commit(buryNewProject(input, get().data.projects, opts)),
      commitBurial: (input, opts) => {
        const result = commit(buryNewProject(input, get().data.projects, opts));
        if (result.ok) set({ saveError: saveData(storage, get().data) });
        return result;
      },
      resurrect: (id, input) => {
        const result = commit(resurrect(id, input, get().data.projects));
        // Saved before the sequence plays, so a reload or a closed tab mid-sequence keeps the final state.
        if (result.ok) set({ saveError: saveData(storage, get().data) });
        return result;
      },
      restAgain: (id) => commitAndSave(restAgain(id, get().data.projects)),
      honor: (id, input) => commitAndSave(honor(id, input, get().data.projects)),
      remove: (id) => commitAndSave(remove(id, get().data.projects)),
      editProject: (id, edit) => {
        const current = get().data.projects;
        const result = editProject(id, edit, current);
        if (result.ok && result.projects !== current) commit(result);
        return result;
      },

      exportJson: () => exportData(get().data),

      prepareImport: (json) => {
        const result = importData(json);
        if (!result.ok) {
          set({ pendingImport: null });
          return result;
        }
        set({ pendingImport: result.data });
        return { ok: true, projectCount: result.data.projects.length };
      },
      confirmReplace: () => {
        const pending = get().pendingImport;
        if (!pending) return false;
        set({ data: pending, pendingImport: null });
        return true;
      },
      cancelImport: () => set({ pendingImport: null }),

      setQuality: (quality) => {
        const { data } = get();
        if (!QUALITY_LEVELS.includes(quality) || data.prefs.quality === quality) return;
        set({ data: { ...data, prefs: { ...data.prefs, quality } } });
      },

      setCalmMode: (calmMode) => {
        const { data } = get();
        if (typeof calmMode !== 'boolean' || data.prefs.calmMode === calmMode) return;
        set({ data: { ...data, prefs: { ...data.prefs, calmMode } } });
      },

      setReducedMotion: (reducedMotion) => {
        const { data } = get();
        if (typeof reducedMotion !== 'boolean' || data.prefs.reducedMotion === reducedMotion) return;
        set({ data: { ...data, prefs: { ...data.prefs, reducedMotion } } });
      },

      setMuted: (muted) => {
        const { data } = get();
        if (typeof muted !== 'boolean' || data.prefs.muted === muted) return;
        set({ data: { ...data, prefs: { ...data.prefs, muted } } });
      },
      setIntroSeen: (introSeen) => {
        const { data } = get();
        if (typeof introSeen !== 'boolean' || data.prefs.introSeen === introSeen) return;
        set({ data: { ...data, prefs: { ...data.prefs, introSeen } } });
      },
      dismissWarning: () => set({ warning: null }),
      setSaveError: (error) => set({ saveError: error }),
    };
  });
}
