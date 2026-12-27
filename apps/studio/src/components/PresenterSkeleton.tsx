/**
 * The presenter view's pending component (gslides-parity SPEC-3 9.2 E1, P1; research-3 05 3.5 P1):
 * the first paint gives the console's own grid (PresenterConsole.css), so the console replaces it
 * in place: the band, the current slide's frame, the pager's row, the two small frames and the
 * notes' slab. Static, no state, no measurement; nothing here carries the console's marks.
 */
export function PresenterSkeleton() {
  return (
    <div
      className="ts-presenter ts-skeleton"
      data-skeleton="presenter"
      aria-busy="true"
      aria-label="Loading the presenter view"
    >
      <header className="ts-presenter-head" aria-hidden="true">
        <div className="ts-presenter-timer">
          <span className="ts-presenter-elapsed">0:00</span>
        </div>
      </header>
      <div className="ts-presenter-body" aria-hidden="true">
        <section className="ts-presenter-stage">
          <div className="ts-presenter-current">
            <div className="ts-presenter-frame is-current" />
          </div>
          <div className="ts-presenter-pager">
            <span className="pt-ib pt-icon" />
          </div>
          <div className="ts-presenter-previews">
            <figure className="ts-presenter-preview">
              <div className="ts-presenter-frame is-small" />
              <figcaption>&nbsp;</figcaption>
            </figure>
            <figure className="ts-presenter-preview">
              <div className="ts-presenter-frame is-small" />
              <figcaption>&nbsp;</figcaption>
            </figure>
          </div>
        </section>
        <div className="ts-presenter-side pt-surface" />
      </div>
    </div>
  );
}
