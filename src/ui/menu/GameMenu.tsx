import { QUALITY_LEVELS } from '../../domain';
import { launchIntro } from '../../cinematics/introLaunch';
import { closeMenu, openMenu, useMenuOpen } from '../../interaction/menuSession';
import { useAppStore } from '../../store/appStore';
import { setMuted, useMuted } from '../audio/audioEngine';
import { COPY } from '../copy';
import { Button, Choice, Panel, Toggle } from '../kit';
import ExportImport from './ExportImport';

const QUALITY_OPTIONS = QUALITY_LEVELS.map((level) => ({ value: level, label: COPY.menu.qualityLevels[level] }));

/** The menu: comfort settings, controls help, export and import. `available` is false while a book or a sequence is out. */
export default function GameMenu({ available, onPlain }: { available: boolean; onPlain?: () => void }) {
  const open = useMenuOpen();
  const quality = useAppStore((state) => state.data.prefs.quality);
  const reducedMotion = useAppStore((state) => state.data.prefs.reducedMotion);
  const calmMode = useAppStore((state) => state.data.prefs.calmMode);
  const muted = useMuted();
  const setQuality = useAppStore((state) => state.setQuality);
  const setReducedMotion = useAppStore((state) => state.setReducedMotion);
  const setCalmMode = useAppStore((state) => state.setCalmMode);

  const replayIntro = (): void => {
    if (closeMenu()) launchIntro();
  };

  if (!open) {
    if (!available) return null;
    return (
      <Button className="menu-button" onClick={() => openMenu()}>
        {COPY.menu.open}
      </Button>
    );
  }

  return (
    <div className="menu-layer">
      <Panel className="menu-panel" role="dialog" aria-modal="true" aria-label={COPY.menu.dialog}>
        <div className="menu-header">
          <h2>{COPY.menu.title}</h2>
          <Button autoFocus onClick={() => closeMenu()}>
            {COPY.menu.close}
          </Button>
        </div>

        {onPlain !== undefined ? <Button onClick={onPlain}>{COPY.plain.menuEntry}</Button> : null}
        <Button onClick={replayIntro}>{COPY.menu.replayIntro}</Button>
        <h3>{COPY.menu.comfortTitle}</h3>
        <div className="menu-row">
          <span>{COPY.menu.quality}</span>
          <Choice value={quality} options={QUALITY_OPTIONS} onChange={setQuality} label={COPY.menu.quality} />
        </div>
        <Toggle checked={reducedMotion} onChange={setReducedMotion} label={COPY.menu.reducedAnimations} />
        <Toggle checked={calmMode} onChange={setCalmMode} label={COPY.menu.calmMode} />
        <Toggle checked={muted} onChange={setMuted} label={COPY.menu.mute} />

        <h3>{COPY.menu.controlsTitle}</h3>
        {[...COPY.hints.controls, ...COPY.menu.controlsMore].map((line) => (
          <p key={line}>{line}</p>
        ))}

        <h3>{COPY.menu.dataTitle}</h3>
        <ExportImport />
      </Panel>
    </div>
  );
}
