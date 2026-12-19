// Round counter, milestone label, and the capped/failed prompts (awakening task 15). Creature
// narration plays through the shared subtitles with the creature's voice (lib/say).
import type { AwakeningMilestone } from '@djr/shared';
import { ChoicePrompt } from '@/components/hud/ChoicePrompt';

export const MILESTONE_LABEL: Record<AwakeningMilestone, string> = {
  convulsing: 'Convulsing',
  twitching: 'Twitching',
  sitting_up: 'Sitting up',
  standing: 'Standing',
  walking: 'Walking',
  speaking: 'Speaking',
};

export interface AwakeningHUDProps {
  round: number;
  maxRounds: number;
  milestone: AwakeningMilestone | null;
  status: 'waiting' | 'active' | 'capped' | 'failed' | 'complete';
  connection: string;
  firstWords: string | null;
  onRetry: () => void;
  onHarbor: () => void;
  onRevealAnyway?: () => void;
}

export function AwakeningHUD({
  round,
  maxRounds,
  milestone,
  status,
  connection,
  firstWords,
  onRetry,
  onHarbor,
  onRevealAnyway,
}: AwakeningHUDProps) {
  return (
    <>
      <div className="awaken-hud" role="status" aria-live="polite">
        <span className="awaken-hud__round">
          {round > 0 ? `Round ${round} / ${maxRounds}` : 'Waking…'}
        </span>
        <span className="awaken-hud__milestone">
          {milestone ? MILESTONE_LABEL[milestone] : 'Dormant'}
        </span>
        {connection === 'reconnecting' && (
          <span className="awaken-hud__conn">Connection lost — reconnecting…</span>
        )}
        {(status === 'active' || status === 'waiting') && onRevealAnyway && (
          <button
            type="button"
            className="cinema-pill"
            style={{ marginLeft: '0.5rem' }}
            onClick={onRevealAnyway}
            data-testid="skip-awakening"
          >
            Skip to Reveal →
          </button>
        )}
      </div>
      {firstWords && (
        <p className="first-words" data-testid="first-words">
          <small>First words</small>“{firstWords}”
        </p>
      )}
      {status === 'capped' && (
        <ChoicePrompt
          title="It moved, but it would not wake. Some organs are rejecting the body."
          choices={[
            ...(onRevealAnyway
              ? [{ id: 'reveal', label: 'Inspect code anyway', tone: 'life' as const, onSelect: onRevealAnyway }]
              : []),
            { id: 'retry', label: 'Retry with different donors', onSelect: onRetry },
            { id: 'harbor', label: 'Back to harbour', onSelect: onHarbor },
          ]}
        />
      )}
      {status === 'failed' && (
        <ChoicePrompt
          title="The current failed. The body lies still."
          choices={[
            { id: 'retry', label: 'Back to the lab', tone: 'life', onSelect: onRetry },
            { id: 'harbor', label: 'Back to harbour', onSelect: onHarbor },
          ]}
        />
      )}
    </>
  );
}
