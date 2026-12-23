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

/** A field of a form, named as the API names it. */
export function Field({
  label,
  name,
  optional,
  fault: known,
  ...input
}: { label: string; name: string; optional?: boolean; fault?: string } & ComponentProps<'input'>) {
  const fault = useContext(Faulted);
  const text = known ?? (fault?.field === name ? fault.text : undefined);
  return (
    <label className="field">
      <span>
        {label}
        {optional && <em> Optional</em>}
      </span>
      <input
        name={name}
        aria-invalid={!!text}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required={!optional}
        {...input}
      />
      {text && (
        <b className="error" role="alert">
          {text}
        </b>
      )}
    </label>
  );
}

/** What a form's fields say, by their names. */
export type Said = Record<string, string>;

/** Fields and the button that sends them. What was wrong shows under the field it is about. */
export function Form({
  action,
  send,
  children,
  after,
}: {
  /** What the button says. */
  action: string;
  send: (said: Said) => Promise<unknown>;
  children?: ReactNode;
  /** What goes under the button. */
  after?: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState<Fault>();
  const has = (field: string) => !!form.current?.querySelector(`[name="${field}"]`);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFault(undefined);
    try {
      await send(Object.fromEntries(new FormData(form.current!)) as Said);
    } catch (failure) {
      const { field, text } = faultOf(failure);
      setFault(field && has(field) ? { field, text } : { text });
      form.current?.querySelector<HTMLInputElement>(`[name="${field}"]`)?.focus();
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      ref={form}
      className="panel"
      noValidate
      onSubmit={(event) => void submit(event)}
      onInput={() => setFault(undefined)}
    >
      <Faulted value={fault}>{children}</Faulted>
      {fault && !fault.field && (
        <b className="error" role="alert">
          {fault.text}
        </b>
      )}
      <button className="btn" aria-disabled={busy}>
        {action}
      </button>
      {after}
    </form>
  );
}
