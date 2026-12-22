'use client';
import type { Candidate } from '@/lib/router';
import { platformName } from './client';
import { Play } from './icons';
import { useSample } from './use-sample';

type Props = { voices: Candidate[]; lang: string; expression: string; onSpent: () => void };

/** One play button per voice of the chosen profile. */
export function ProfileSample({ voices, lang, expression, onSpent }: Props) {
  const { src, error, busy, play } = useSample(onSpent);

  return (
    <div className="profile-sample" data-testid="profile-sample">
      <div className="row">
        {voices.map(({ platform, voiceId }) => (
          <button key={platform} type="button" className="plain with-icon" disabled={busy} onClick={() => play({ platform, voiceId, lang, expression })}>
            <Play /> Play {platformName(platform)} sample
          </button>
        ))}
      </div>
      <p className="muted">{busy ? 'Creating the sample…' : 'A new sample uses about 30 characters of that platform\'s quota.'}</p>
      {src && <audio controls autoPlay src={src} />}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
