export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) {
    return "时长未知";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  }
  return `${Math.max(1, minutes)} 分钟`;
}

export function formatClock(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) {
    return "--:--";
  }
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = Math.floor(seconds % 60);
  const pad = (value: number) => value.toString().padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(rest)}`
    : `${minutes}:${pad(rest)}`;
}

export function formatDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const match = trimmed.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?/);
  if (!match) {
    return trimmed;
  }
  const [, year, month, day] = match;
  const paddedMonth = month.padStart(2, "0");
  return day ? `${year}-${paddedMonth}-${day.padStart(2, "0")}` : `${year}-${paddedMonth}`;
}

export function formatCount(value: number): string {
  return value.toLocaleString("zh-CN");
}
