export type Package = { name: string; version: string; license: string; url: string };
export function npmPackages(): Package[];
export function render(npm: Package[], rust: Package[]): string;
