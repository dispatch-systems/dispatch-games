import { Eye, EyeOff } from 'lucide-react';
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { faultOf, type Fault } from '../faults.ts';

const Faulted = createContext<Fault | undefined>(undefined);

interface FieldProps extends ComponentProps<'input'> {
  label: string;
  /** What the API calls it. */
  name: string;
  optional?: boolean;
  /** For a page whose heading says what it is. */
  unlabeled?: boolean;
}

/** A field of a form. */
export function Field({ label, optional, unlabeled, type, className, ...input }: FieldProps) {
  const fault = useContext(Faulted);
  const [shown, setShown] = useState(false);
  const wrong = fault?.field === input.name;
  return (
    <label className="field">
      {!unlabeled && (
        <span>
          {label}
          {optional && <em> Optional</em>}
        </span>
      )}
      <div>
        <input
          type={shown ? 'text' : type}
          className={shown ? 'shown' : className}
          aria-label={unlabeled ? label : undefined}
          aria-invalid={wrong}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          {...input}
        />
        {type === 'password' && (
          <button
            type="button"
            className="round"
            aria-label={shown ? 'Hide password' : 'Show password'}
            onClick={() => setShown(!shown)}
          >
            {shown ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        )}
      </div>
      {wrong && (
        <b className="error" role="alert">
          {fault.text}
        </b>
      )}
    </label>
  );
}

/** What a form's fields say, by their names. */
export type Said = Record<string, string>;

interface FormProps {
  /** What its button says, and says once it is done where the form stays. */
  action: string;
  done?: string;
  send: (said: Said) => unknown;
  children?: ReactNode;
  /** How its button looks beside another's: an outline, or only a line of text. */
  second?: boolean;
  quiet?: boolean;
  /** Whether what it does can't be undone. */
  danger?: boolean;
}

/** Fields and the button that sends them. What is wrong shows under the field it is about. */
export function Form({ action, done, send, children, ...looks }: FormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<'ready' | 'sending' | 'sent'>('ready');
  const [fault, setFault] = useState<Fault>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (state === 'sending') return;
    setState('sending');
    setFault(undefined);
    try {
      await send(Object.fromEntries(new FormData(form.current!)) as Said);
      setState('sent');
    } catch (failure) {
      setState('ready');
      const { field, text } = faultOf(failure);
      const at = form.current?.querySelector<HTMLInputElement>(`[name="${field}"]`);
      setFault({ field: at ? field : undefined, text });
      at?.focus();
    }
  }
  const { second, quiet, danger } = looks;
  const look = [quiet ? 'link' : 'btn', second && 'second', danger && 'danger'];
  const type = () => {
    setFault(undefined);
    if (state === 'sent') setState('ready');
  };

  return (
    <form
      ref={form}
      className="panel"
      noValidate
      onSubmit={(event) => void submit(event)}
      onInput={type}
    >
      <Faulted value={fault}>{children}</Faulted>
      {fault && !fault.field && (
        <b className="error" role="alert">
          {fault.text}
        </b>
      )}
      <button className={look.filter(Boolean).join(' ')}>
        {(state === 'sent' && done) || action}
      </button>
    </form>
  );
}

/** What a new player says of themselves. */
export function Account() {
  return (
    <>
      <Field label="Username" name="username" maxLength={16} autoComplete="username" />
      <Field label="Password" name="password" type="password" autoComplete="new-password" />
      <Names />
    </>
  );
}

export function Names({ first, last }: { first?: string; last?: string }) {
  const each = { optional: true, maxLength: 40, autoCapitalize: 'words' };
  return (
    <div className="pair">
      <Field
        label="First name"
        name="first"
        defaultValue={first}
        autoComplete="given-name"
        {...each}
      />
      <Field
        label="Last name"
        name="last"
        defaultValue={last}
        autoComplete="family-name"
        {...each}
      />
    </div>
  );
}

/** What a DSP is called. */
export function DspFields({ dsp }: { dsp?: { name: string; code: string; station: string } }) {
  const upper = { className: 'upper', autoCapitalize: 'characters', autoComplete: 'off' };
  return (
    <>
      <Field
        label="DSP name"
        name="name"
        defaultValue={dsp?.name}
        maxLength={60}
        autoCapitalize="words"
        autoComplete="organization"
      />
      <div className="pair">
        <Field label="Short code" name="code" defaultValue={dsp?.code} maxLength={16} {...upper} />
        <Field
          label="Station"
          name="station"
          defaultValue={dsp?.station}
          maxLength={5}
          {...upper}
        />
      </div>
    </>
  );
}
