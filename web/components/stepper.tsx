// "‹ Today ›": what a page shows, between a step back and a step on. The Health page's day and the
// Books page's year.

export function Stepper(props: {
  label: string;
  /** What each arrow does, for screen readers: "Day before", "Day after". */
  before: string;
  after: string;
  onBefore: () => void;
  /** Undefined at the last one, which disables the arrow. */
  onAfter: (() => void) | undefined;
}) {
  return (
    <div class="stepper">
      <button type="button" class="link-button" aria-label={props.before} onClick={props.onBefore}>
        <Chevron d="M12.5 5l-5 5 5 5" />
      </button>
      <span>{props.label}</span>
      <button
        type="button"
        class="link-button"
        aria-label={props.after}
        disabled={!props.onAfter}
        onClick={props.onAfter}
      >
        <Chevron d="M7.5 5l5 5-5 5" />
      </button>
    </div>
  );
}

function Chevron(props: { d: string }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d={props.d} />
    </svg>
  );
}
