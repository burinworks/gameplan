export interface Comment {
  a: number;
  b: number;
  line: number;
  text: string;
}

export interface Drift {
  file: string;
  count: number;
  allowed: number;
}

export function isDirective(text: string): boolean;
export function sourceFiles(): string[];
export function comments(file: string, src?: string): Comment[];
export function strip(src: string, list: Comment[]): string;
export function counts(): Record<string, number>;
export function check(current?: Record<string, number>, baseline?: Record<string, number>): { over: Drift[]; under: Drift[] };
