/**
 * 北京时间（UTC+8）工具。
 *
 * 项目数据与展示统一使用北京时间，不依赖运行机器的本地时区，
 * 因此在美国的 GitHub Actions runner 上也能得到一致结果。
 */

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** 返回偏移后的 Date，请配合 getUTC* 读取北京时间的年月日时分。 */
export function beijingDate(date = new Date()) {
  return new Date(date.getTime() + BEIJING_OFFSET_MS);
}

export function beijingDateString(date = new Date()) {
  const d = beijingDate(date);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function beijingTimeString(date = new Date()) {
  const d = beijingDate(date);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function beijingDateTimeString(date = new Date()) {
  return `${beijingDateString(date)} ${beijingTimeString(date)}`;
}
