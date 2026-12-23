import { Component, type ReactNode } from 'react';
import { Solo } from './Solo.tsx';

/** In place of a page that broke, or part of which couldn't be loaded. */
export class Caught extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  /** The page that Back leads to may be as it was. */
  mend = () => this.setState({ broke: false });
  override componentDidMount() {
    addEventListener('popstate', this.mend);
  }
  override componentWillUnmount() {
    removeEventListener('popstate', this.mend);
  }
  override render() {
    if (!this.state.broke) return this.props.children;
    return (
      <Solo>
        <h1>Something went wrong</h1>
        <button type="button" className="btn" onClick={() => location.reload()}>
          Try again
        </button>
      </Solo>
    );
  }
}
