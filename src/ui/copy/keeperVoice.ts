import type {
  BuryNewProjectResult,
  EditProjectResult,
  HonorResult,
  ImportError,
  RemoveResult,
  ReburyResult,
  RestAgainResult,
  ResurrectResult,
} from '../../domain';
import type { StorageError } from '../../store/persistence';

/**
 * The keeper's voice: the only module with user-facing strings. Short, calm, slightly poetic.
 * No exclamation marks, no blame, no counters of time away, no streaks.
 */

type ErrorOf<R> = R extends { ok: false; error: infer E } ? E : never;

/** Every error code the domain can return. */
type ResultOf =
  | BuryNewProjectResult
  | ResurrectResult
  | RestAgainResult
  | HonorResult
  | RemoveResult
  | EditProjectResult
  | ReburyResult;

export type DomainErrorCode = ErrorOf<ResultOf> | ImportError;

export type StorageErrorCode = StorageError;

const ERRORS: Record<DomainErrorCode | StorageErrorCode, string> = {
  invalid_title: 'Every idea needs a title.',
  invalid_description: 'Say a few words about the idea first.',
  graveyard_full: 'The graveyard has no free tomb right now.',
  invalid_link: 'Links must be valid http or https addresses.',
  not_found: 'That book is no longer here.',
  invalid_transition: 'That cannot be done from where this idea rests.',
  invalid_next_action: 'Name one small next step to wake the idea.',
  too_long: 'That is more than a page can hold.',
  too_large: 'That file is larger than the graveyard can take.',
  invalid_json: 'That file could not be read.',
  dangerous_key: 'That file holds something the graveyard will not accept.',
  unsupported_version: 'That file comes from a newer graveyard.',
  invalid_schema: 'That file does not look like a graveyard.',
  quota_exceeded: 'This browser has no room left to save. Your work stays open for now.',
  unavailable: 'This browser cannot save right now. Your work stays open for now.',
};

export const COPY = {
  /** Keys shown as small key caps next to the buttons and prompts they trigger. */
  keys: {
    menu: 'M',
    back: 'Esc',
    navigate: '↑ ↓',
    select: 'Enter',
  },
  menu: {
    calmMode: 'Calm mode',
    open: 'Menu',
    dialog: 'The keeper\'s ledger',
    title: 'The Keeper\'s Ledger',
    subtitle: 'Everything the keeper writes down for you.',
    close: 'Close the menu',
    navigate: 'Navigate',
    select: 'Select',
    sectionsLabel: 'Ledger sections',
    comfortHint: 'How the night looks and sounds.',
    controlsHint: 'How to walk the grounds.',
    dataHint: 'Keep a copy of the graveyard, or bring one back.',
    comfortTitle: 'Comfort',
    reducedAnimations: 'Reduced animations',
    quality: 'Quality',
    qualityLevels: { low: 'Low', medium: 'Medium', high: 'High' },
    controlsTitle: 'Controls',
    replayIntro: 'Replay intro',
    mute: 'Mute sound',
    controlsMore: [
      'Press E when a prompt appears to open, read or write.',
      'Press M to open or close this menu. Esc closes it too.',
    ],
    dataTitle: 'Your graveyard',
    export: 'Export to a file',
    exported: 'The graveyard was written to a file.',
    import: 'Import from a file',
    importKeep: 'Keep what is here',
    importReplace: 'Replace',
    imported: 'The graveyard was replaced by the file.',
  },
  prompts: {
    key: 'E',
    resume: 'Click to resume',
  },
  entrance: {
    title: 'Graveyard of Ideas',
    subtitle: 'Where unfinished projects rest.',
    enter: 'Enter',
    bracketOpen: '[',
    bracketClose: ']',
    hint: 'mouse look · wasd move · esc release',
  },
  intro: {
    skip: 'Skip',
    skipLabel: 'Skip the intro (Escape)',
    mute: 'Mute',
    unmute: 'Unmute',
    muteLabel: 'Mute the voice',
    unmuteLabel: 'Unmute the voice',
    dialog: 'Welcome',
    message: 'Welcome. Walk with WASD and look with the mouse. Press E when a prompt appears, and M for the menu.',
    continue: 'Continue',
  },
  audio: {
    mute: 'Mute',
    unmute: 'Unmute',
    muteLabel: 'Mute sound',
    unmuteLabel: 'Unmute sound',
  },
  grimoire: {
    back: 'Back to the list',
    resting: 'Resting',
    resurrected: 'Resurrected',
    accomplished: 'Accomplished',
    detailStatus: 'Where it stands',
    detailGoal: 'The goal',
    detailNotes: 'What remains',
  },
  hints: {
    controls: [
      'Move with WASD, ZQSD or the arrow keys. Hold Shift to sprint.',
      'Click to look around with the mouse. Press Esc to free the cursor.',
    ],
  },
  book: {
    close: 'Close the book',
    resurrect: 'Resurrect this project',
    whyItRests: 'Why it rests',
    idea: 'The idea in one line',
    nextAction: 'Realistic next action',
    smallerVersion: 'A smaller version (optional)',
    /** Faint hints in an empty field, so the page shows where to write. */
    placeholders: {
      abandonReason: 'Write why it stopped…',
      description: 'Write the idea in one line…',
      nextAction: 'Write one small step…',
      reducedVersion: 'Write a lighter version…',
    },
    descriptionEmpty: 'The first page cannot be left empty. Your last saved words are kept.',
  },
  resurrection: {
    dialog: 'Wake this idea',
    intro: 'Here is where it starts again.',
    nextActionLabel: 'The first step',
    reducedLabel: 'The smaller version',
    reducedEncouragement:
      'A smaller version makes the first step lighter. Add one on this page, or go on without it.',
    confirm: 'Resurrect',
    back: 'Not yet',
  },
  ritual: {
    prompt: 'E - Write a new project',
    /** The prompt without its key hint: the interaction prompt adds "E" itself. */
    promptLabel: 'Write a new project',
    dialog: 'Write a new project',
    steps: {
      title: { title: 'The name', label: 'What is it called?', hint: 'A short name for the idea.' },
      description: {
        title: 'The idea',
        label: 'What is the idea?',
        hint: 'A few words about what it was meant to be. Shift+Enter adds a line.',
      },
      goal: { title: 'The goal', label: 'What did it hope to reach?', hint: 'Optional. A sentence is enough.' },
      abandonReason: {
        title: 'Why it rests',
        label: 'Why does it rest?',
        hint: 'Optional. Not knowing the reason is fine.',
      },
      epitaph: { title: 'The epitaph', label: 'One line for the stone', hint: 'Optional. It will be carved on the tomb.' },
      notes: { title: 'The notes', label: 'What should be remembered?', hint: 'Optional. Anything that helps a later restart.' },
      links: { title: 'The links', label: 'Links, one per line', hint: 'Optional. Only http and https addresses. They stay as plain text.' },
    },
    back: 'Back',
    skip: 'Skip',
    cancel: 'Cancel',
    next: 'Next',
    seal: 'Seal the tomb',
    skipHint: 'Optional pages can be skipped. Ctrl+Enter seals the tomb from any page.',
    /** Shown while the burial cinematic plays. */
    cinematicHint: 'Escape, Enter or Space skips this.',
    graveyardFull: 'The graveyard has no free tomb right now. Nothing was written.',
  },
  risen: {
    prompt: 'E - Open the book of the risen',
    /** The prompt without its key hint: the interaction prompt adds "E" itself. */
    promptLabel: 'Open the book of the risen',
    dialog: 'The book of the risen',
    title: 'The risen',
    ribbon: 'Section',
    resurrected: 'Awake',
    accomplished: 'Finished',
    close: 'Close the book',
    emptyResurrected: 'Nothing is awake yet. When an idea wakes, it will be kept here.',
    emptyAccomplished: 'Nothing is finished yet. There is no hurry.',
    back: 'Back to the list',
    epitaph: 'One line for the stone',
    result: 'What it became',
    resultLink: 'A link to it',
    honorTitle: 'Mark it finished',
    honorHint: 'Optional. Say what it became, or leave both lines empty.',
    honor: 'Honor it',
    honored: 'It is finished. The book keeps it among the accomplished.',
    restTitle: 'Let it rest again',
    restReason: 'Why does it rest again? (optional)',
    rest: 'Let it rest',
    deleteAction: 'Delete',
    confirmTitle: 'Let this book go?',
    confirmBody: 'It will be removed from the graveyard for good. Nothing else changes.',
    keep: 'Keep it',
    confirmDelete: 'Delete it',  },
  plain: {
    dialog: 'The graveyard, in plain pages',
    title: 'The graveyard',
    intro: 'Every idea is kept here too, with no night scene.',
    sceneFailed: 'The night scene could not start. The pages below still work.',
    menuEntry: 'Plain pages',
    back: 'Back to the night',
    ribbon: 'Section',
    resting: 'Resting',
    resurrected: 'Awake',
    accomplished: 'Finished',
    emptyResting: 'No idea rests here yet.',
    emptyResurrected: 'Nothing is awake yet. When an idea wakes, it will be kept here.',
    emptyAccomplished: 'Nothing is finished yet. There is no hurry.',
    create: 'Write a new project',
    created: 'The tomb is sealed. The idea rests.',
    createHint: 'Only the name and the idea are needed. The rest can wait.',
    whyItRests: 'Why it rests',
    resurrectedLine: 'It is awake. The list of the awake keeps it.',
    restedLine: 'It rests again, in a tomb of its own.',
    deletedLine: 'The book is gone.',
    dataTitle: 'Your graveyard',
  },
  page: {
    /** One line in the bottom margin of a summoned page, by kind of page. */
    marginHint: {
      ritual: 'The page will wait for you.',
      resurrection: 'A small step is enough.',
      risen: 'What is awake is kept here.',
    },
  },
  screens: {
    noWebgl: 'WebGL is not available in this browser.',
    noWebglHelp:
      'Try enabling hardware acceleration in your browser settings, or use a different browser. All project data is still accessible below.',
    contextLost: 'The WebGL context was lost.',
    contextLostHelp:
      'This can happen if the GPU driver reset or the tab was backgrounded too long. Reload the page to restore the scene.',
    reload: 'Reload',
  },
  errors: ERRORS,
} as const;

/** Prompt text for a tomb; the prompt adds the key hint. */
export function openPrompt(name: string): string {
  return `Open ${name}`;
}

/** First-page line with the burial date, already formatted. */
export function buriedOn(date: string): string {
  return `Buried on ${date}`;
}

/** Project detail row: the title, then its date when there is one. */
export function projectRow(title: string, date: string): string {
  return date === '' ? title : `${title}, ${date}`;
}

/** Question before an import replaces the graveyard. */
export function importQuestion(projectCount: number): string {
  const projects = projectCount === 1 ? '1 project' : `${projectCount} projects`;
  return `The file holds ${projects}. Replace everything here with it?`;
}

/** Ribbon label of the book of the risen: the section name and how many projects it holds. */
export function risenRibbonLabel(label: string, count: number): string {
  return `${label} (${count})`;
}

/** Caption under a page, for example "Page 2 of 3". */
export function pageCaptionText(page: number, total: number): string {
  return `Page ${page} of ${total}`;
}

/** Calm note after the quality was lowered automatically. */
export function qualityLowered(level: string): string {
  return `Quality lowered to ${level} to keep the night smooth.`;
}

/** Developer overlay line. */
export function statsLine(fps: number, calls: number, level: string): string {
  return `${fps} fps, ${calls} draws, ${level} (F2)`;
}

export function errorMessage(code: DomainErrorCode | StorageErrorCode): string {
  return ERRORS[code];
}

/** Words and shapes the voice never uses: blame, pressure, time-away counters and streaks. */
export const BANNED_PATTERNS: readonly RegExp[] = [
  /\b(failed|failure|forgot|forgotten|lazy|wasted|overdue|neglected|abandoned you)\b/i,
  /\btoo late\b/i,
  /\bgive up\b/i,
  /\byou (should|must|have to|need to)\b/i,
  /\bstreaks?\b/i,
  /\b\d+\s*(days?|weeks?|months?|years?)\b/i,
  /\b(ago|since you)\b/i,
];
