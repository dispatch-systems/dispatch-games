import { Spectrum } from './Spectrum.tsx';
import { fromHex, hex, marker } from './wheel.ts';
import '../shared/guide.css';

/** A guess at Spring Pink, which is no day's. */
const GUESS = '#F6A1C1';
const tint = fromHex(GUESS, { hue: 0, saturation: 0 })!;
const pin = marker(tint);

export const HowToPlay = () => (
  <>
    <div className="huey-guide" role="img" aria-label="A pink shade picked for Spring Pink">
      <div>
        <div className="wheel">
          <Spectrum brightness={tint.brightness} />
          <span
            style={{ left: `${50 + 50 * pin.x}%`, top: `${50 + 50 * pin.y}%`, background: GUESS }}
          />
        </div>
        <div style={{ background: `linear-gradient(to right, black, #${hex(tint, 100)})` }}>
          <span style={{ left: `${tint.brightness}%`, background: GUESS }} />
        </div>
      </div>
      <div className="chip">
        <div style={{ background: GUESS }} />
        <div>Spring Pink</div>
      </div>
    </div>
    <ol className="steps-guide">
      <li>
        <h3>Match five color names</h3>
        <p>Pick a shade on the wheel. The slider makes it darker.</p>
      </li>
      <li>
        <h3>Reveal the target</h3>
        <p>The closer your shade, the more points, up to 100 a color.</p>
      </li>
    </ol>
  </>
);
