export function Stepper(props: {
  label: string;
  before: string;
  after: string;
  onBefore: () => void;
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
