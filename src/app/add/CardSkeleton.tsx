/** A grey card in the shape of the exercise card, drawn while a clip is read. Purely visual. */
export default function CardSkeleton() {
  return (
    <div className="card skeleton" aria-hidden="true">
      <div className="sk-head">
        <span className="sk-block sk-round" />
        <span className="sk-block sk-line" />
      </div>
      <span className="sk-block sk-row" />
      <span className="sk-block sk-row" />
      <span className="sk-block sk-row sk-short" />
    </div>
  );
}
