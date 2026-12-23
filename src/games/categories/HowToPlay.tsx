import { Band } from './Band.tsx';
import '../shared/guide.css';

const SEASONS = { title: 'Seasons', level: 0, solved: true };
const LEVELS = ['Easy', 'Medium', 'Hard', 'Tricky'];

export const HowToPlay = ({ contrast }: { contrast: boolean }) => (
  <>
    <div className="categories-guide" data-contrast={contrast}>
      <Band group={SEASONS} words={['Spring', 'Summer', 'Fall', 'Winter']} contrast={contrast} />
      <div>
        {LEVELS.map((name, level) => (
          <b key={name} className="band" data-level={level}>
            {name}
          </b>
        ))}
      </div>
    </div>
    <ol className="steps-guide">
      <li>
        <h3>Find four groups of four</h3>
        <p>Pick four words that belong together, and submit them.</p>
      </li>
      <li>
        <h3>Watch your mistakes</h3>
        <p>Each costs 25 of 100 points, and the fourth ends the game.</p>
      </li>
      <li>
        <h3>Find what you can</h3>
        <p>Without all four, each group you found is worth 10.</p>
      </li>
    </ol>
  </>
);
