export type Licensed = { name: string; version: string; license: string; texts: string[] };
export function licenseTexts(dir: string): string[];
export function npmPackages(dir?: string): Licensed[];
export function rustCrates(dir?: string): Licensed[];
export function nodeRuntime(): Promise<Licensed>;
export function render(packages: Licensed[]): string;
