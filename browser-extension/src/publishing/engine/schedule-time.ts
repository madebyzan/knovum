export interface ScheduleTimeParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ymd: string;
  hm: string;
  text: string;
}

export const pad2 = (n: number): string => String(n).padStart(2, "0");

function formatTimeParts(parts: {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
}): ScheduleTimeParts {
  const ymd = `${parts.y}-${pad2(parts.m)}-${pad2(parts.d)}`;
  const hm = `${pad2(parts.hh)}:${pad2(parts.mm)}`;
  return { ...parts, ymd, hm, text: `${ymd} ${hm}` };
}

export function toBeijingTime(epochMs: number): ScheduleTimeParts {
  const dt = new Date(epochMs + 8 * 3_600_000);
  return formatTimeParts({
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    hh: dt.getUTCHours(),
    mm: dt.getUTCMinutes(),
  });
}

export function toLocalTime(epochMs: number): ScheduleTimeParts {
  const dt = new Date(epochMs);
  return formatTimeParts({
    y: dt.getFullYear(),
    m: dt.getMonth() + 1,
    d: dt.getDate(),
    hh: dt.getHours(),
    mm: dt.getMinutes(),
  });
}
