const MAX_ROWS = 10;

/** A read-only echo of the sets and reps fields. Sighted users get the picture; the fields already say it to everyone else. */
export default function SetsTable({ sets, reps, range }: { sets: number | null; reps: number | null; range: string }) {
  if (sets === null || !Number.isFinite(sets) || sets < 1) return null;
  const count = Math.floor(sets);
  const shown = Math.min(count, MAX_ROWS);
  const value = reps !== null ? String(reps) : range !== "" ? range : "–";
  return (
    <div className="table-mirror" aria-hidden="true">
      <div className="sets-head">
        <span>Set</span>
        <span>Reps</span>
      </div>
      {Array.from({ length: shown }, (_, i) => (
        <div className="sets-row enter-item" key={i} style={{ "--i": Math.min(i, 5) } as React.CSSProperties}>
          <span>{i + 1}</span>
          <span>{value}</span>
        </div>
      ))}
      {count > MAX_ROWS && <div className="more">+ {count - MAX_ROWS} more sets</div>}
    </div>
  );
}
