// With `multiple`, `value` is a list that always keeps at least one choice.
export default function ChipGroup({ legend, name, value, options, onChange, multiple = false }) {
  const isChecked = (id) => (multiple ? value.includes(id) : String(value) === String(id));
  const toggle = (id) => {
    if (!multiple) return onChange(id);
    const next = value.includes(id) ? value.filter((v) => v !== id) : [...value, id];
    if (next.length) onChange(next);
  };
  return (
    <fieldset className="chip-group">
      <legend>{legend}</legend>
      <div className="chips">
        {options.map(([id, label]) => (
          <label key={id} className="radio-chip">
            <input type={multiple ? "checkbox" : "radio"} name={name} checked={isChecked(id)} onChange={() => toggle(id)} />
            <span>{multiple && isChecked(id) ? "✓ " : ""}{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
