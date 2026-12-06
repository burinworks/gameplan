export const INBOX_MAX = 20000;

export function normalizeInboxText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  const out: string[] = [];
  for (const l of lines) if (l || out[out.length - 1]) out.push(l);
  return out.length === 1 ? out[0]!.trim() : out.join("\n");
}

export function inboxLines(text: string): string[] {
  return text.split(/\r\n?|\n/).filter((l) => l.trim());
}

export function inboxTitle(text: string): string {
  return (inboxLines(text)[0] ?? "").trim();
}

export function isMultiline(text: string): boolean {
  return inboxLines(text).length > 1;
}

export function plainToMd(text: string): string {
  return inboxLines(text).join("\n\n");
}
