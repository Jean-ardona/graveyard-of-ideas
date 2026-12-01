import { useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { QUALITY_LEVELS } from '../../domain';
import { launchIntro } from '../../cinematics/introLaunch';
import { closeMenu, openMenu, useMenuOpen } from '../../interaction/menuSession';
import { useAppStore } from '../../store/appStore';
import { setMuted, useMuted } from '../audio/audioEngine';
import { COPY } from '../copy';
import { Button, Choice, KeyCap, Toggle } from '../kit';
import ExportImport from './ExportImport';
import { LEDGER_SECTIONS, nextIndex } from './ledgerNav';
import type { LedgerSection } from './ledgerNav';

const QUALITY_OPTIONS = QUALITY_LEVELS.map((level) => ({ value: level, label: COPY.menu.qualityLevels[level] }));

const SECTION_COPY: Record<LedgerSection, { title: string; hint: string }> = {
  comfort: { title: COPY.menu.comfortTitle, hint: COPY.menu.comfortHint },
  controls: { title: COPY.menu.controlsTitle, hint: COPY.menu.controlsHint },
  data: { title: COPY.menu.dataTitle, hint: COPY.menu.dataHint },
};

/** One labelled row of the right column: the name on the left, the control on the right. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ledger-row">
      <span className="ledger-row-label">{label}</span>
      {children}
    </div>
  );
}

function ComfortSection() {
  const quality = useAppStore((state) => state.data.prefs.quality);
  const reducedMotion = useAppStore((state) => state.data.prefs.reducedMotion);
  const calmMode = useAppStore((state) => state.data.prefs.calmMode);
  const muted = useMuted();
  const setQuality = useAppStore((state) => state.setQuality);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);
  const setCalmMode = useAppStore((state) => state.setCalmMode);
  return (
    <>
      <Row label={COPY.menu.quality}>
        <Choice value={quality} options={QUALITY_OPTIONS} onChange={setQuality} label={COPY.menu.quality} />
      </Row>
      <Toggle checked={reducedMotion} onChange={setReducedMotion} label={COPY.menu.reducedAnimations} />
      <Toggle checked={calmMode} onChange={setCalmMode} label={COPY.menu.calmMode} />
      <Toggle checked={muted} onChange={setMuted} label={COPY.menu.mute} />
    </>
  );
}

function ControlsSection() {
  return (
    <>
      {[...COPY.hints.controls, ...COPY.menu.controlsMore].map((line) => (
        <p key={line} className="ledger-line">
          {line}
        </p>
      ))}
    </>
  );
}

/**
 * The menu, as a game menu: a full-screen ledger with the sections in a left column, the selected section on
 * the right and the keys along the bottom. The night stays visible on the right. Arrow keys (or W and S) move
 * between the entries; focus or hover selects a section. `available` is false while a book or a sequence is out.
 */
export default function GameMenu({ available, onPlain }: { available: boolean; onPlain?: () => void }) {
  const open = useMenuOpen();
  const [section, setSection] = useState<LedgerSection>('comfort');
  const nav = useRef<HTMLDivElement>(null);

  const replayIntro = (): void => {
    if (closeMenu()) launchIntro();
  };

  if (!open) {
    if (!available) return null;
    return (
      <Button className="menu-button" keyHint={COPY.keys.menu} onClick={() => openMenu()}>
        {COPY.menu.open}
      </Button>
    );
  }

  const onNavKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = nextIndex(event.key);
    if (step === 0) return;
    const entries = Array.from(nav.current?.querySelectorAll<HTMLButtonElement>('.ledger-entry') ?? []);
    if (entries.length === 0) return;
    event.preventDefault();
    const current = entries.findIndex((entry) => entry === document.activeElement);
    const next = current < 0 ? 0 : (current + step + entries.length) % entries.length;
    entries[next]?.focus();
  };

  const sectionEntry = (id: LedgerSection, index: number) => (
    <Button
      key={id}
      className="ledger-entry"
      role="tab"
      aria-selected={section === id}
      aria-controls="ledger-content"
      autoFocus={index === 0}
      onFocus={() => setSection(id)}
      onMouseEnter={() => setSection(id)}
      onClick={() => setSection(id)}
    >
      {SECTION_COPY[id].title}
    </Button>
  );

  return (
    <div className="ledger" role="dialog" aria-modal="true" aria-label={COPY.menu.dialog}>
      <div className="ledger-shade" aria-hidden="true" />
      <header className="ledger-head">
        <h2 className="ledger-title">{COPY.menu.title}</h2>
        <p className="ledger-subtitle">{COPY.menu.subtitle}</p>
      </header>

      <div className="ledger-body">
        <div ref={nav} className="ledger-nav" onKeyDown={onNavKey}>
          <div role="tablist" aria-label={COPY.menu.sectionsLabel} aria-orientation="vertical" className="ledger-tabs">
            {LEDGER_SECTIONS.map(sectionEntry)}
          </div>
          <div className="ledger-actions">
            {onPlain !== undefined ? (
              <Button className="ledger-entry" onClick={onPlain}>
                {COPY.plain.menuEntry}
              </Button>
            ) : null}
            <Button className="ledger-entry" onClick={replayIntro}>
              {COPY.menu.replayIntro}
            </Button>
          </div>
        </div>

        <section id="ledger-content" role="tabpanel" aria-label={SECTION_COPY[section].title} className="ledger-content">
          <p className="ledger-content-hint">{SECTION_COPY[section].hint}</p>
          {section === 'comfort' ? <ComfortSection /> : null}
          {section === 'controls' ? <ControlsSection /> : null}
          {section === 'data' ? <ExportImport /> : null}
        </section>
      </div>

      <footer className="ledger-foot">
        <div className="ledger-keys" aria-hidden="true">
          <span className="ledger-key">
            <KeyCap label={COPY.keys.navigate} />
            {COPY.menu.navigate}
          </span>
          <span className="ledger-key">
            <KeyCap label={COPY.keys.select} />
            {COPY.menu.select}
          </span>
        </div>
        <Button className="ledger-close" keyHint={COPY.keys.back} onClick={() => closeMenu()}>
          {COPY.menu.close}
        </Button>
      </footer>
    </div>
  );
}
