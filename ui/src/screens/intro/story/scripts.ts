import { introSound } from '../sound';
import type { Step } from './cursor';
import { STORY_CAPTURE, STORY_MILESTONE, STORY_PROJECT, STORY_TASKS, type StoryStage } from './storyApi';

export interface StoryScript {
  from: StoryStage;
  to: StoryStage;
  path: string;
  endPath: string;
  steps: Step[];
}

const PROJECT_PATH = `/p/${STORY_PROJECT.slug}/timeline`;
const TITLE = '.gp-tp--form textarea.gp-tp__title';

const newTask = (title: string, first: boolean): Step[] => [
  { click: '.pj-add' },
  { click: '[role="menuitem"] >> New task' },
  { wait: first ? 300 : 120 },
  { type: TITLE, text: title, cps: first ? 18 : 36 },
  { wait: first ? 350 : 120 },
  { click: '.gp-tp__foot button >> Create task' },
  { wait: first ? 600 : 300 },
];

export const createProject: StoryScript = {
  from: 'empty',
  to: 'project',
  path: '/',
  endPath: PROJECT_PATH,
  steps: [
    { wait: 700 },
    { click: '.gp-sidebar button[aria-label="New project"]' },
    { wait: 350 },
    { type: '.gp-sheet input[aria-label="Name"]', text: STORY_PROJECT.name },
    { wait: 300 },
    { click: '.gp-sheet .np-create' },
  ],
};

export const setMilestone: StoryScript = {
  from: 'project',
  to: 'milestone',
  path: PROJECT_PATH,
  endPath: PROJECT_PATH,
  steps: [
    { wait: 700 },
    { click: '.tl-empty-choice >> New milestone' },
    { wait: 350 },
    { type: TITLE, text: STORY_MILESTONE.name },
    { wait: 250 },
    { click: '.gp-date[aria-label="Due"] button[aria-label="Previous day"]', times: 4, gap: 110 },
    { click: '[role="radiogroup"][aria-label="Status"] [role="radio"] >> Active' },
    { click: '.gp-tp__foot button >> Create milestone' },
  ],
};

export const fillTasks: StoryScript = {
  from: 'milestone',
  to: 'tasks',
  path: PROJECT_PATH,
  endPath: PROJECT_PATH,
  steps: [{ wait: 600 }, ...STORY_TASKS.flatMap((t, i) => newTask(t.title, i === 0)), { click: '.gp-pane button[aria-label="Close"]' }],
};

export const captureIdea = (show: (on: boolean) => void): StoryScript => ({
  from: 'tasks',
  to: 'captured',
  path: PROJECT_PATH,
  endPath: PROJECT_PATH,
  steps: [
    { wait: 600 },
    { to: '.intro-tray' },
    { run: () => show(true) },
    { wait: 350 },
    { type: '.intro-mb textarea', text: STORY_CAPTURE, cps: 22 },
    { wait: 500 },
    { press: '.intro-mb textarea', key: 'Enter' },
    { run: () => introSound.cue('catch') },
    { wait: 1400 },
    { run: () => show(false) },
  ],
});
