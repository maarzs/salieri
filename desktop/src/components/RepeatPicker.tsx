const options = [
  { value: '', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
] as const;

function isWeekend(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!match) return false;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const weekday = date.getDay();
  return weekday === 0 || weekday === 6;
}

export function RepeatPicker({ value, day, onChange }: { value: string; day: string; onChange: (value: string) => void }) {
  const weekday=day && Number.isFinite(new Date(day).getTime()) ? new Date(day).toLocaleDateString(undefined,{weekday:'long'}) : '';
  const warn = value === 'weekdays' && isWeekend(day);
  const warningId = 'repeat-picker-weekend-warning';

  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <label htmlFor="repeat-picker-select" style={{ color: 'var(--muted)', fontSize: 12 }}>
        Repeat
      </label>
      <select
        id="repeat-picker-select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={warn ? warningId : undefined}
        style={{
          fontSize: 13,
          background: 'var(--lift)',
          color: 'var(--ink)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          padding: '9px 7px',
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.value==='weekly' && weekday?'Weekly · '+weekday:option.label}
          </option>
        ))}
      </select>
      {warn ? (
        <span id={warningId} role="status" style={{ color: 'var(--danger)', fontSize: 12 }}>
          Weekdays skips Saturdays and Sundays. Choose a weekday, or use Daily or Weekly for weekend days.
        </span>
      ) : null}
    </div>
  );
}
