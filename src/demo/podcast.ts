import { addDays } from '../clock.js';
import type { MilestoneStatus, Priority, TaskStatus } from '../domain/types.js';

export const DEMO_NAME = 'Launch a podcast';
export const DEMO_COLOR = '#5B5BD6';
export const DEMO_AGENT = 'ai:Claude';

export interface DemoTask {
  key: string;
  title: string;
  area: string;
  start: string;
  end: string;
  status: TaskStatus;
  priority: Priority;
  after: string[];
  todos: { title: string; done: boolean }[];
  log: { text: string; daysAgo: number } | null;
  review: { reason: string } | null;
}

export interface DemoMilestone {
  name: string;
  status: MilestoneStatus;
  start: string;
  due: string;
  color: string;
  tasks: DemoTask[];
}

export interface DemoFixture {
  name: string;
  color: string;
  areas: { name: string; color: string }[];
  milestones: DemoMilestone[];
  today: string[];
  inbox: string[];
}

type TaskSeed = [key: string, title: string, area: string, from: number, to: number, status?: TaskStatus, extra?: Partial<Pick<DemoTask, 'priority' | 'after' | 'todos' | 'log' | 'review'>>];

export function buildDemo(today: string): DemoFixture {
  const day = (n: number): string => addDays(today, n);
  const task = ([key, title, area, from, to, status = 'todo', extra = {}]: TaskSeed): DemoTask => ({
    key,
    title,
    area,
    start: day(from),
    end: day(to),
    status,
    priority: 'p2',
    after: [],
    todos: [],
    log: null,
    review: null,
    ...extra,
  });
  return {
    name: DEMO_NAME,
    color: DEMO_COLOR,
    areas: [
      { name: 'Content', color: '#8E4EC6' },
      { name: 'Gear', color: '#12A594' },
      { name: 'Promo', color: '#F76B15' },
    ],
    milestones: [
      {
        name: 'Plan',
        status: 'done',
        start: day(-21),
        due: day(-8),
        color: '#449DF0',
        tasks: [
          task(['format', 'Pick the show format', 'Content', -21, -17, 'done']),
          task(['name', 'Choose a name', 'Content', -16, -12, 'done', { log: { text: 'Went with "Side Quest". Short, easy to say, the domain was free.', daysAgo: 12 } }]),
          task(['mic', 'Buy a mic', 'Gear', -12, -9, 'done', { log: { text: 'Ordered a USB dynamic mic. It handles an untreated room well.', daysAgo: 9 } }]),
        ],
      },
      {
        name: 'Record the pilot',
        status: 'active',
        start: day(-7),
        due: day(10),
        color: '#A780E6',
        tasks: [
          task(['guest', 'Book a guest', 'Content', -7, -2]),
          task(['room', 'Set up the recording room', 'Gear', -3, 1, 'doing']),
          task(['record', 'Record the pilot', 'Content', 2, 4, 'todo', { priority: 'p1', after: ['guest', 'mic'] }]),
          task([
            'edit',
            'Edit the pilot',
            'Content',
            5,
            8,
            'todo',
            {
              after: ['record'],
              todos: [
                { title: 'Pick an editing app', done: true },
                { title: 'Make an intro and outro template', done: true },
                { title: 'Cut the pauses', done: false },
                { title: 'Level the audio', done: false },
              ],
            },
          ]),
          task(['notes', 'Write show notes', 'Content', 8, 10, 'review', { review: { reason: 'Drafted from the episode outline. Check the guest links before it goes out.' } }]),
        ],
      },
      {
        name: 'Launch',
        status: 'planned',
        start: day(11),
        due: day(30),
        color: '#DD7B2B',
        tasks: [
          task(['cover', 'Design cover art', 'Promo', 11, 15]),
          task(['publish', 'Publish episode 1', 'Content', 16, 18, 'todo', { after: ['edit'] }]),
          task(['apps', 'Submit to podcast apps', 'Promo', 19, 22]),
          task(['socials', 'Announce on socials', 'Promo', 23, 28]),
        ],
      },
    ],
    today: ['room', 'guest'],
    inbox: ['Ask Dana about intro music', 'Podcast cover — try 3 colours'],
  };
}
