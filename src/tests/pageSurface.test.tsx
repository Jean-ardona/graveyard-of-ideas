/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Button, Field, PageSurface } from '../ui/kit';
import { COPY } from '../ui/copy';
import { TORN_VARIANTS, tornClipPath } from '../ui/page/tornEdge';
import surfaceSource from '../ui/kit/PageSurface.tsx?raw';
afterEach(cleanup);
const paper = (container: HTMLElement): HTMLElement => container.querySelector('.page-paper') as HTMLElement;
describe('PageSurface', () => {
  it('puts the clip and the tilt on the paper layer and nothing on the wrapper', () => {
    const { container } = render(
      <PageSurface kind="ritual" variant={1} title="The name" role="dialog" aria-label="A page" data-testid="page">
        <p>Body</p>
      </PageSurface>,
    );
    const wrapper = screen.getByTestId('page');
    expect(wrapper.className).toContain('page-surface');
    expect(wrapper.getAttribute('role')).toBe('dialog');
    expect(wrapper.getAttribute('style')).toBeNull();
    expect(wrapper.querySelector('.page-paper')).toBe(paper(container));
    expect(paper(container).style.clipPath).toContain('polygon(');
    expect(paper(container).style.transform).toMatch(/^rotate\(-?[\d.]+deg\)$/);
    expect(paper(container).style.opacity).toBe('');
  });
  it('reuses the same four clip strings for every page', () => {
    const { container } = render(
      <>
        {Array.from({ length: 12 }, (_, variant) => (
          <PageSurface key={variant} kind="risen" variant={variant} title="T" />
        ))}
      </>,
    );
    const clips = Array.from(container.querySelectorAll<HTMLElement>('.page-paper')).map((node) => node.style.clipPath);
    expect(new Set(clips).size).toBe(TORN_VARIANTS);
    expect(clips[0]).toBe(tornClipPath(0));
  });
  it('folds odd variants into the four seeds', () => {
    const { container } = render(
      <>
        <PageSurface kind="ritual" variant={-1} title="A" />
        <PageSurface kind="ritual" variant={Number.NaN} title="B" />
        <PageSurface kind="ritual" variant={2.9} title="C" />
      </>,
    );
    const clips = Array.from(container.querySelectorAll<HTMLElement>('.page-paper')).map((node) => node.style.clipPath);
    expect(clips).toEqual([tornClipPath(3), tornClipPath(0), tornClipPath(2)]);
  });
  it('renders the title as one heading, an aria-hidden flourish and rule, and the numeral aria-hidden', () => {
    const { container } = render(
      <PageSurface kind="ritual" title="The name" numeral="III">
        <p>Body</p>
      </PageSurface>,
    );
    expect(screen.getByRole('heading').textContent).toBe('The name');
    expect(container.querySelector('.page-flourish')?.getAttribute('aria-hidden')).toBe('true');
    const numeral = container.querySelector('.page-numeral');
    expect(numeral?.textContent).toBe('III');
    expect(numeral?.getAttribute('aria-hidden')).toBe('true');
  });
  it('shows no numeral when none is given', () => {
    const { container } = render(<PageSurface kind="resurrection" title="T" />);
    expect(container.querySelector('.page-numeral')).toBeNull();
  });
  it('shows one margin hint line per kind of page, in the copy module', () => {
    for (const kind of ['ritual', 'resurrection', 'risen'] as const) {
      const { container } = render(<PageSurface kind={kind} title="T" />);
      expect(container.querySelector('.page-margin-hint')?.textContent).toBe(COPY.page.marginHint[kind]);
      cleanup();
    }
  });
  it('adds nothing focusable of its own, so focus order is the content order', () => {
    const { container } = render(
      <PageSurface kind="ritual" title="T" numeral="I">
        <Field id="a" value="" onValueChange={() => undefined} />
        <Button>Next</Button>
      </PageSurface>,
    );
    const focusable = Array.from(container.querySelectorAll('input, textarea, button, a[href], [tabindex]'));
    expect(focusable.map((node) => node.tagName)).toEqual(['INPUT', 'BUTTON']);
  });
  it('draws its ornament in code and holds no raw control or color literal', () => {
    expect(surfaceSource).not.toMatch(/<(button|input|select|textarea|dialog)\b/);
    expect(surfaceSource).not.toMatch(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(/i);
    expect(surfaceSource).not.toMatch(/Math\.random|setTimeout|requestAnimationFrame/);
  });
});
describe('Button tones', () => {
  it('keeps the plain look without a tone and adds a tone class with one', () => {
    render(
      <>
        <Button>Plain</Button>
        <Button tone="quiet">Quiet</Button>
        <Button tone="ink">Ink</Button>
        <Button tone="seal">Seal</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Plain' }).className).toBe('kit-button');
    expect(screen.getByRole('button', { name: 'Quiet' }).className).toContain('kit-tone-quiet');
    expect(screen.getByRole('button', { name: 'Ink' }).className).toContain('kit-tone-ink');
    expect(screen.getByRole('button', { name: 'Seal' }).className).toContain('kit-tone-seal');
    for (const name of ['Plain', 'Quiet', 'Ink', 'Seal']) expect(screen.getByRole('button', { name }).getAttribute('type')).toBe('button');
  });
  it('shows an aria-hidden wax disc only on the seal tone and keeps the label as the name', () => {
    const { container } = render(
      <>
        <Button tone="seal">Seal the tomb</Button>
        <Button tone="ink">Next</Button>
      </>,
    );
    const discs = container.querySelectorAll('.kit-seal-disc');
    expect(discs).toHaveLength(1);
    expect(discs[0]?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByRole('button', { name: 'Seal the tomb' })).toBeTruthy();
  });
  it('sets data-pressed before the click handler runs and clears it on animationend', () => {
    let seenInHandler: string | undefined = 'unset';
    render(
      <Button
        tone="seal"
        onClick={(event) => {
          seenInHandler = event.currentTarget.dataset.pressed;
        }}
      >
        Seal
      </Button>,
    );
    const seal = screen.getByRole('button', { name: 'Seal' });
    expect(seal.dataset.pressed).toBeUndefined();
    fireEvent.click(seal);
    expect(seenInHandler).toBe('true');
    expect(seal.dataset.pressed).toBe('true');
    fireEvent.animationEnd(seal);
    expect(seal.dataset.pressed).toBeUndefined();
  });
  it('never sets data-pressed with still, and never on other tones', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button tone="seal" still onClick={onClick}>
          Still
        </Button>
        <Button tone="ink" onClick={onClick}>
          Ink
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Still' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ink' }));
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Still' }).dataset.pressed).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Ink' }).dataset.pressed).toBeUndefined();
  });
  it('keeps the disabled rule: a disabled seal does not press or act', () => {
    const onClick = vi.fn();
    render(
      <Button tone="seal" disabled onClick={onClick}>
        Seal
      </Button>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Seal' }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Seal' }).dataset.pressed).toBeUndefined();
  });
});
