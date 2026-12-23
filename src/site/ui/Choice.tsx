/** A few choices side by side, one of them made. */
export function Choice<Value extends string>({
  label,
  value,
  options,
  choose,
  className = '',
}: {
  label: string;
  value: Value;
  options: readonly (readonly [Value, string])[];
  choose: (value: Value) => void;
  className?: string;
}) {
  return (
    <div className={`choice ${className}`} role="group" aria-label={label}>
      {options.map(([each, text]) => (
        <button key={each} type="button" aria-pressed={each === value} onClick={() => choose(each)}>
          {text}
        </button>
      ))}
    </div>
  );
}
