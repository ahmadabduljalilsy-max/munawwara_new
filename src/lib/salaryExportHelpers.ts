import type { SalarySegment } from '../types';

export type SalaryExportScope = 'all' | 'filtered';

export interface SalaryExportOptions {
  scope?: SalaryExportScope;
  month?: string;
  filtersLabel?: string;
  exportedAt?: Date;
}

export const getSalarySegmentDisplayBounds = (
  seg: SalarySegment,
  month: string
): { from: string; to: string } => {
  const [yStr, mStr] = (month || '').split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const lastCalendarDay = y && m ? new Date(y, m, 0).getDate() : 30;
  const monthStart = month ? `${month}-01` : seg.startDate || '';
  const monthEnd = month ? `${month}-${String(lastCalendarDay).padStart(2, '0')}` : seg.endDate || '';

  const from = seg.startDate && month && seg.startDate.slice(0, 7) === month ? seg.startDate : (monthStart || seg.startDate || '-');
  const to = seg.endDate && month && seg.endDate.slice(0, 7) === month ? seg.endDate : (monthEnd || seg.endDate || '-');
  return { from, to };
};

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatExportDateForFile = (date: Date = new Date()): string => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};

export const formatExportDateTimeForTitle = (date: Date = new Date()): string => {
  return `${formatExportDateForFile(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
};
