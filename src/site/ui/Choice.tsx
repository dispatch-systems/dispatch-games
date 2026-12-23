interface ChoiceProps<Value extends string> {
  label: string;
  value: Value;
  options: readonly (readonly [Value, string])[];
  choose: (value: Value) => void;
}

/** A few choices side by side, one of them made. */
export const Choice = <Value extends string>({
  label,
  value,
  options,
  choose,
}: ChoiceProps<Value>) => (
  <div className="choice" role="group" aria-label={label}>
    {options.map(([each, text]) => (
      <button key={each} type="button" aria-pressed={each === value} onClick={() => choose(each)}>
        {text}
      </button>
    ))}
  </div>
);
