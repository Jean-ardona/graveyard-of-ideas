import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import PlainBoundary from '../ui/plain/PlainBoundary';
import { COPY } from '../ui/copy';

function Broken(): never {
  throw new Error('The canvas could not start.');
}

afterEach(cleanup);

describe('plain boundary', () => {
  it('shows the plain pages with the notice when the canvas throws on start', () => {
    const quiet = (event: ErrorEvent): void => event.preventDefault();
    window.addEventListener('error', quiet);
    render(
      <PlainBoundary notice={[COPY.plain.sceneFailed]}>
        <Broken />
      </PlainBoundary>,
    );
    window.removeEventListener('error', quiet);
    expect(screen.getByTestId('plain-page')).toBeTruthy();
    expect(screen.getByText(COPY.plain.sceneFailed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: COPY.plain.back })).toBeNull();
  });

  it('shows its children while nothing throws', () => {
    render(
      <PlainBoundary>
        <p>Scene</p>
      </PlainBoundary>,
    );
    expect(screen.getByText('Scene')).toBeTruthy();
    expect(screen.queryByTestId('plain-page')).toBeNull();
  });
});
