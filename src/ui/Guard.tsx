import { Component, type ReactNode } from 'react';
import { Button } from './kit.tsx';

/** Keeps a fault in one screen from taking the whole app down. */
export class Guard extends Component<{ children: ReactNode; onLeave(): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="grid h-full place-content-center gap-5 p-8 text-center">
        <p className="font-title text-xl">Something went wrong on this page.</p>
        <p className="text-soft">Your book and your place are saved.</p>
        <Button kind="main" onClick={this.props.onLeave}>
          Back to the library
        </Button>
      </div>
    );
  }
}
