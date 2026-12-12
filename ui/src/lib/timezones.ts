export interface ZoneOption {
  id: string;
  city: string;
  region: string;
  country: string;
  offset: string;
}

function part(zone: string, now: Date, style: 'shortGeneric' | 'longOffset' | 'long'): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: style }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    return '';
  }
}

export function zoneOffset(zone: string, now: Date): string {
  const raw = part(zone, now, 'longOffset').replace(/^GMT/, '');
  return raw === '' ? '+00:00' : raw;
}

function allZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (k: string) => string[] };
  try {
    return intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    return [];
  }
}

export function zoneOption(id: string, now: Date): ZoneOption {
  const segs = id.split('/');
  const generic = part(id, now, 'shortGeneric').replace(/ Time$/, '');
  return {
    id,
    city: (segs[segs.length - 1] ?? id).replace(/_/g, ' '),
    region: segs.length > 1 ? segs[0]! : '',
    country: /^[A-Z]{1,5}$|^GMT/.test(generic) ? part(id, now, 'long') : generic,
    offset: zoneOffset(id, now),
  };
}

export function zoneOptions(now: Date): ZoneOption[] {
  return allZones().map((id) => zoneOption(id, now));
}

function offsetQuery(q: string): string | null {
  const m = /^(?:utc|gmt)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i.exec(q.trim());
  if (!m) return null;
  return `${m[1]}${m[2]!.padStart(2, '0')}:${m[3] ?? '00'}`;
}

export function matchZone(q: string, z: ZoneOption): boolean {
  const off = offsetQuery(q);
  if (off) return z.offset === off;
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [z.city, z.region, z.country, z.id].some((t) => t.toLowerCase().includes(needle));
}
