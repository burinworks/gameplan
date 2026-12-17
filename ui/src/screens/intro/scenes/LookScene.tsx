import { useState } from 'react';
import { ACCENTS } from '../../settings/rows/appearance';
import '../../settings/pages/pages.css';
import { Segmented } from '../../../ui';
import { landingPath } from '../finish';
import type { SceneCtx } from '../Intro';
import { createStory } from '../story/storyApi';
import { StoryWindow } from '../story/StoryWindow';

const THEMES: { value: 'system' | 'light' | 'dark'; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function LookScene({ ctx }: { ctx: SceneCtx }) {
  const [story] = useState(() => {
    const s = createStory();
    s.mode = 'live';
    return s;
  });
  const cur = ctx.choices.accent.toLowerCase();
  const ready = ctx.onboarding !== undefined;
  return (
    <>
      {ready && <StoryWindow story={story} active={ctx.active} path={landingPath(ctx.onboarding?.demoSlug ?? null)} />}
      <div className="intro-look">
        <Segmented label="Appearance" value={ctx.choices.appearance} options={THEMES} onChange={(appearance) => ctx.setChoices({ appearance })} />
        <div className="gp-set-swatches intro-swatches" role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((a) => (
            <button
              key={a.hex}
              type="button"
              role="radio"
              aria-checked={cur === a.hex.toLowerCase()}
              aria-label={a.name}
              title={a.name}
              className="gp-set-swatch"
              style={{ background: a.hex, color: a.hex }}
              onClick={() => ctx.setChoices({ accent: a.hex })}
            />
          ))}
        </div>
      </div>
    </>
  );
}
