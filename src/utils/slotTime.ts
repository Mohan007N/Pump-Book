// Shared slot window time parser supporting both 12h/24h formats and '-' / '–' separators

export function splitSlotBounds(timeWindow: string): [string, string] {
  const parts = (timeWindow || '').trim().split(/\s*[–-]\s*/);
  return [(parts[0] || '').trim(), (parts[1] || '').trim()];
}

export function parseTimeTokenMinutes(token: string): number | null {
  const clean = (token || '').trim().toUpperCase();
  const match = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/);
  if (!match) return null;
  let hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const meridiem = match[3];

  if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute >= 60) {
    return null;
  }
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === 'AM') hour = hour === 12 ? 0 : hour;
    else hour = hour === 12 ? 12 : hour + 12;
  } else if (hour < 0 || hour > 24 || (hour === 24 && minute > 0)) {
    return null;
  }
  return hour * 60 + minute;
}

export function parseSlotStartMinutes(timeWindow: string): number | null {
  const [start] = splitSlotBounds(timeWindow);
  return parseTimeTokenMinutes(start);
}

export function getSlotStartLabel(timeWindow: string): string {
  const [start] = splitSlotBounds(timeWindow);
  return start || timeWindow;
}

