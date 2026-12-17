import { useEffect, useMemo, useRef, useState } from 'react';
import appIcon from '../../assets/app.svg';
import { MenuBar } from '../menubar/MenuBar';
import type { Scene, SceneCtx } from './Intro';
import { AgentScene } from './scenes/AgentScene';
import { LookScene } from './scenes/LookScene';
import { SetScene } from './scenes/SetScene';
import { introSound } from './sound';
import { play } from './story/cursor';
import { captureIdea, createProject, fillTasks, setMilestone, type StoryScript } from './story/scripts';
import { createStory } from './story/storyApi';
import { StoryWindow, type StoryNav } from './story/StoryWindow';

function LogoScene() {
  return (
    <div className="intro-logo">
      <img src={appIcon} alt="" width={240} height={240} />
      <div className="intro-logo__name">Gameplan</div>
    </div>
  );
}

function StoryScene({ ctx, script, capture }: { ctx: SceneCtx; script: (show: (on: boolean) => void) => StoryScript; capture?: boolean }) {
  const [story] = useState(() => createStory());
  const [popover, setPopover] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<StoryNav | null>(null);
  const sc = useMemo(() => script(setPopover), [script]);
  const [started] = useState(() => {
    story.reset(ctx.reduced ? sc.to : sc.from);
    return ctx.reduced ? sc.endPath : sc.path;
  });

  useEffect(() => {
    const { signal, reduced } = ctx;
    if (signal.aborted) return;
    setPopover(false);
    story.reset(reduced ? sc.to : sc.from);
    nav.current?.navigate(reduced ? sc.endPath : sc.path);
    if (reduced || !root.current) return;
    const el = root.current;
    void play(sc.steps, el, signal, { layer: el, onPress: () => introSound.cue('tick'), onKey: () => introSound.cue('key') });
  }, [ctx.signal, ctx.reduced, story, sc]);

  return (
    <StoryWindow
      story={story}
      path={started}
      active={ctx.active}
      rootRef={root}
      navRef={nav}
      overlay={
        capture ? (
          <>
            <span className="intro-tray" aria-hidden="true" />
            {popover && (
              <div className="intro-mb">
                <MenuBar />
              </div>
            )}
          </>
        ) : undefined
      }
    />
  );
}

const fixed = (s: StoryScript) => () => s;
const SCRIPTS = { project: fixed(createProject), milestone: fixed(setMilestone), tasks: fixed(fillTasks), capture: captureIdea };

export const HEADLINES = ['Create a project', 'Set a milestone', 'Fill it with tasks', 'Catch ideas from anywhere', 'Let your AI keep the plan', 'Make it yours', "You're set"] as const;

export const SCENES: Scene[] = [
  { id: 'logo', headline: null, render: () => <LogoScene /> },
  { id: 'project', headline: HEADLINES[0], render: (ctx) => <StoryScene ctx={ctx} script={SCRIPTS.project} /> },
  { id: 'milestone', headline: HEADLINES[1], render: (ctx) => <StoryScene ctx={ctx} script={SCRIPTS.milestone} /> },
  { id: 'tasks', headline: HEADLINES[2], render: (ctx) => <StoryScene ctx={ctx} script={SCRIPTS.tasks} /> },
  { id: 'capture', headline: HEADLINES[3], render: (ctx) => <StoryScene ctx={ctx} script={SCRIPTS.capture} capture /> },
  { id: 'agent', headline: HEADLINES[4], render: (ctx) => <AgentScene ctx={ctx} /> },
  { id: 'look', headline: HEADLINES[5], render: (ctx) => <LookScene ctx={ctx} /> },
  { id: 'set', headline: HEADLINES[6], render: (ctx) => <SetScene ctx={ctx} /> },
];
