import { Component } from 'react';
import type { ReactNode } from 'react';
import PlainMode from './PlainMode';

interface PlainBoundaryProps {
  children: ReactNode;
  /** Lines shown above the plain pages when the scene could not start. */
  notice?: readonly string[];
}

/**
 * Catches an error thrown while the 3D scene starts or runs, and shows the plain pages instead,
 * so every function stays reachable. Nothing is retried: a reload brings the scene back.
 */
export default class PlainBoundary extends Component<PlainBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (this.state.failed) return <PlainMode notice={this.props.notice} />;
    return this.props.children;
  }
}
