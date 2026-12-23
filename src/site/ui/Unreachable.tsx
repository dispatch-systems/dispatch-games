import { Solo } from './Solo.tsx';

/** In place of a page whose first answer didn't come. */
export const Unreachable = ({ again }: { again: () => void }) => (
  <Solo>
    <h1>Couldn’t connect</h1>
    <button type="button" className="btn" onClick={again}>
      Try again
    </button>
  </Solo>
);

/** In place of a part of a page that didn't come. */
export const Retry = ({ again }: { again: () => void }) => (
  <div className="retry">
    <p className="error">Couldn’t connect.</p>
    <button type="button" className="btn second" onClick={again}>
      Try again
    </button>
  </div>
);
