import { defineMachine } from '../domain/machine.js';

export type BootState = 'binding' | 'listening' | 'failed' | 'stopping';
export type BootEvent = 'bound' | 'bind_failed' | 'signal';

export const bootLifecycle = defineMachine<BootState, BootEvent>({
  name: 'engine boot',
  initial: 'binding',
  transitions: {
    binding: { bound: 'listening', bind_failed: 'failed', signal: 'stopping' },
    listening: { signal: 'stopping' },
    failed: {},
    stopping: {},
  },
});

export interface Boot {
  state(): BootState;
  fire(event: BootEvent): boolean;
}

export function createBoot(startServices: () => (() => void)[]): Boot {
  let state: BootState = bootLifecycle.initial;
  let stops: (() => void)[] = [];
  return {
    state: () => state,
    fire(event) {
      const next = bootLifecycle.next(state, event);
      if (!next) return false;
      state = next;
      if (next === 'listening') stops = startServices();
      if (next === 'stopping') for (const stop of stops.splice(0).reverse()) stop();
      return true;
    },
  };
}
