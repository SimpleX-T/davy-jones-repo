export function SkipButton({
  onSkip,
  label = 'Skip cinematic',
}: {
  onSkip: () => void;
  label?: string;
}) {
  return (
    <button type="button" className="btn btn--ghost skip" onClick={onSkip} data-testid="skip">
      {label} <kbd>Esc</kbd>
    </button>
  );
}
