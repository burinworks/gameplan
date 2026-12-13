export type Transitions<S extends string, E extends string> = { readonly [K in S]: { readonly [J in E]?: S } };

export interface MachineDef<S extends string, E extends string> {
  readonly name: string;
  readonly initial: S;
  readonly transitions: Transitions<S, E>;
}

export interface Machine<S extends string, E extends string> extends MachineDef<S, E> {
  readonly states: readonly S[];
  readonly events: readonly E[];
  next(state: S, event: E): S | null;
  can(state: S, event: E): boolean;
  allowed(state: S): E[];
  step(state: S, event: E): S;
}

export function defineMachine<S extends string, E extends string>(def: MachineDef<S, E>): Machine<S, E> {
  const states = Object.keys(def.transitions) as S[];
  const events = [...new Set(states.flatMap((s) => Object.keys(def.transitions[s]) as E[]))];
  const next = (state: S, event: E): S | null => def.transitions[state]?.[event] ?? null;
  return {
    ...def,
    states,
    events,
    next,
    can: (state, event) => next(state, event) !== null,
    allowed: (state) => Object.keys(def.transitions[state] ?? {}) as E[],
    step: (state, event) => next(state, event) ?? state,
  };
}

export function toMermaid<S extends string, E extends string>(m: Machine<S, E>): string {
  const lines = ['stateDiagram-v2', `  [*] --> ${m.initial}`];
  for (const from of m.states) {
    const byTarget = new Map<S, E[]>();
    for (const e of m.allowed(from)) {
      const to = m.transitions[from][e]!;
      byTarget.set(to, [...(byTarget.get(to) ?? []), e]);
    }
    for (const [to, es] of byTarget) lines.push(`  ${from} --> ${to}: ${es.join(', ')}`);
  }
  return lines.join('\n');
}
