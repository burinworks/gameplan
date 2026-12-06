import { useSettings } from '../api/hooks';
import { resolvePrefs, type DateTimePrefs } from './format';

export function useDateTimePrefs(): DateTimePrefs {
  const s = useSettings().data;
  return resolvePrefs(s?.date_format, s?.time_format);
}
