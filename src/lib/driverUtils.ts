import type { DriverType, DriverClassification, Worker } from '../types';

/**
 * Checks if a worker from monitoring (الرقابة والمتابعة) is currently active (نشط حالي - غير منتهي عمله)
 */
export function isWorkerActiveInMonitoring(
  worker: { endDate?: string },
  todayStr?: string
): boolean {
  if (!worker.endDate || !worker.endDate.trim()) return true;
  const today = todayStr || new Date().toISOString().split('T')[0];
  return worker.endDate >= today;
}

/**
 * Finds matching worker in monitoring (الرقابة والمتابعة) by Iqama / National ID number
 */
export function getMatchingWorkerByIqama<T extends { 
  iqamaNumber?: string; 
  nationalId?: string; 
  endDate?: string;
  workplace?: string;
  clientName?: string;
  assignedBusOperationalNumber?: string;
  assignedBusPlateNumber?: string;
  mobileNumber?: string;
} = Worker>(
  driver: { iqamaNumber?: string; borderNumber?: string },
  workers?: T[]
): T | undefined {
  const driverIqama = (driver.iqamaNumber || '').trim();
  const driverBorder = (driver.borderNumber || '').trim();
  if ((!driverIqama && !driverBorder) || !workers || workers.length === 0) return undefined;

  return workers.find(w => {
    const workerIqama = (w.iqamaNumber || '').trim();
    const workerNational = (w.nationalId || '').trim();
    return (
      (driverIqama && (workerIqama === driverIqama || workerNational === driverIqama)) ||
      (driverBorder && (workerIqama === driverBorder || workerNational === driverBorder))
    );
  });
}

/**
 * Finds the matching active worker in monitoring (الرقابة والمتابعة) by Iqama or Border number
 */
export function getMatchingActiveMonitoringWorker<T extends { 
  iqamaNumber?: string; 
  nationalId?: string; 
  endDate?: string;
  workplace?: string;
  clientName?: string;
  assignedBusOperationalNumber?: string;
  assignedBusPlateNumber?: string;
  mobileNumber?: string;
} = Worker>(
  driver: { iqamaNumber?: string; borderNumber?: string },
  workers?: T[],
  todayStr?: string
): T | undefined {
  const driverIqama = (driver.iqamaNumber || '').trim();
  const driverBorder = (driver.borderNumber || '').trim();
  if ((!driverIqama && !driverBorder) || !workers || workers.length === 0) return undefined;

  const today = todayStr || new Date().toISOString().split('T')[0];

  return workers.find(w => {
    const workerIqama = (w.iqamaNumber || w.nationalId || '').trim();
    const matchesId = (driverIqama && workerIqama === driverIqama) || (driverBorder && workerIqama === driverBorder);
    if (matchesId) {
      return isWorkerActiveInMonitoring(w, today);
    }
    return false;
  });
}

/**
 * Checks if a driver in the driver fleet also exists in monitoring (الرقابة والمتابعة)
 * and is currently active (غير منتهي عمله).
 */
export function isDriverActiveInMonitoring(
  driver: { iqamaNumber?: string; borderNumber?: string; driverClassification?: string },
  workers?: { iqamaNumber?: string; nationalId?: string; endDate?: string }[],
  todayStr?: string
): boolean {
  if (driver.driverClassification === 'خروج نهائي') return false;
  return Boolean(getMatchingActiveMonitoringWorker(driver, workers, todayStr));
}

/**
 * Checks if a driver in the driver fleet has an ended assignment in monitoring (الرقابة والمتابعة).
 * When true, the driver is automatically classified as Umrah (عمرة).
 */
export function isDriverEndedInMonitoring(
  driver: { iqamaNumber?: string; borderNumber?: string; driverClassification?: string },
  workers?: { iqamaNumber?: string; nationalId?: string; endDate?: string }[],
  todayStr?: string
): boolean {
  if (driver.driverClassification === 'خروج نهائي') return false;
  const matched = getMatchingWorkerByIqama(driver, workers);
  if (!matched) return false;
  const today = todayStr || new Date().toISOString().split('T')[0];
  return Boolean(matched.endDate && matched.endDate.trim() && matched.endDate < today);
}

/**
 * Resolves driver type based on legal identity documents:
 * - If driver has an Iqama number -> 'مقيم'
 * - If driver has a Border number and no Iqama -> 'موسمي'
 * - Otherwise falls back to stored driverType or 'مقيم'
 */
export function resolveDriverType(driver: {
  iqamaNumber?: string;
  borderNumber?: string;
  driverType?: DriverType;
}): DriverType {
  const hasIqama = Boolean(driver.iqamaNumber && driver.iqamaNumber.trim().length > 0);
  const hasBorder = Boolean(driver.borderNumber && driver.borderNumber.trim().length > 0);

  if (hasIqama) {
    return 'مقيم';
  }
  if (hasBorder) {
    return 'موسمي';
  }
  return driver.driverType || 'مقيم';
}

/**
 * Checks if a location or text corresponds to School Transport (النقل المدرسي)
 * School transport locations per company operations: ينبع - القصيم - محايل عسير
 */
export function isSchoolTransportLocation(text?: string): boolean {
  if (!text) return false;
  const t = text.trim();
  return (
    t.includes('ينبع') ||
    t.includes('القصيم') ||
    t.includes('محايل') ||
    t.includes('عسير') ||
    t.includes('بريدة') ||
    t.includes('عنيزة') ||
    t.includes('مدرسي') ||
    t.includes('مدارس') ||
    t.includes('تعليم') ||
    t.includes('النقل المدرسي')
  );
}

/**
 * Resolves driver operation classification:
 * 1. Links Company Drivers and Monitoring:
 *    If driver exists in monitoring:
 *      - If work has ended (endDate < today): AUTOMATICALLY classified as 'عمرة'
 *      - If active and in School Transport locations (ينبع - القصيم - محايل عسير): 'النقل المدرسي'
 *      - If active and in other locations: 'نقل عمال'
 * 2. If not in monitoring:
 *      - If school transport location -> 'النقل المدرسي'
 *      - If Syria -> 'النقل الدولي سوريا'
 *      - If Yemen -> 'النقل الدولي اليمن'
 *      - If Umrah -> 'عمرة'
 *      - Otherwise -> 'نقل عمال'
 */
export function getDriverClassification(
  driver: {
    iqamaNumber?: string;
    borderNumber?: string;
    driverClassification?: DriverClassification | string;
    workplace?: string;
    responseType?: string;
    notes?: string;
  },
  workers?: { iqamaNumber?: string; nationalId?: string; endDate?: string; workplace?: string; clientName?: string }[],
  todayStr?: string
): DriverClassification {
  const today = todayStr || new Date().toISOString().split('T')[0];
  const driverExplicitClass = (driver.driverClassification || '').trim();

  // تصنيف خروج نهائي: نهائي ودائم ومقفل، ولا يتغير بأي مزامنة أو ربط ميداني
  if (driverExplicitClass === 'خروج نهائي') {
    return 'خروج نهائي';
  }

  const driverWorkplace = (driver.workplace || '').trim();
  const driverResponse = (driver.responseType || '').trim();
  const driverNotes = (driver.notes || '').trim();

  // 1. Find matched worker in monitoring by Iqama or Border number
  const matchedWorker = workers ? getMatchingWorkerByIqama(driver, workers) : undefined;

  if (matchedWorker) {
    // في الرقابة والمتابعة عندما ينتهي عمل السائق يصنف تلقائياً عمرة
    const isEnded = Boolean(matchedWorker.endDate && matchedWorker.endDate.trim() && matchedWorker.endDate < today);
    if (isEnded) {
      return 'عمرة';
    }

    const workerWorkplace = (matchedWorker.workplace || '').trim();
    const workerClient = (matchedWorker.clientName || '').trim();

    // Check School Transport (ينبع - القصيم - محايل عسير)
    if (
      isSchoolTransportLocation(workerWorkplace) ||
      isSchoolTransportLocation(workerClient) ||
      driverExplicitClass === 'النقل المدرسي' ||
      isSchoolTransportLocation(driverWorkplace) ||
      isSchoolTransportLocation(driverResponse) ||
      isSchoolTransportLocation(driverNotes)
    ) {
      return 'النقل المدرسي';
    }

    // Active in monitoring -> نقل عمال
    return 'نقل عمال';
  }

  // 2. Drivers not currently in monitoring
  if (
    isSchoolTransportLocation(driverWorkplace) ||
    isSchoolTransportLocation(driverResponse) ||
    isSchoolTransportLocation(driverNotes) ||
    driverExplicitClass === 'النقل المدرسي'
  ) {
    return 'النقل المدرسي';
  }

  const combinedDriverText = `${driverExplicitClass} ${driverWorkplace} ${driverNotes}`;
  if (combinedDriverText.includes('سوريا') || combinedDriverText.includes('سورية') || driverExplicitClass === 'النقل الدولي سوريا') {
    return 'النقل الدولي سوريا';
  }

  if (combinedDriverText.includes('اليمن') || driverExplicitClass === 'النقل الدولي اليمن') {
    return 'النقل الدولي اليمن';
  }

  if (combinedDriverText.includes('عمرة') || combinedDriverText.includes('عمره') || driverExplicitClass === 'عمرة') {
    return 'عمرة';
  }

  return 'نقل عمال';
}

/**
 * Computes fields that should be updated for a driver based on their monitoring worker record:
 * - Workplace
 * - Classification (عمرة if ended, النقل المدرسي vs نقل عمال if active)
 * - Assigned bus number (if missing in driver record)
 * - Mobile number (if missing in driver record)
 */
export function getMonitoringUpdatesForDriver(
  driver: {
    id: string;
    iqamaNumber?: string;
    borderNumber?: string;
    driverClassification?: string;
    workplace?: string;
    busNumber?: string;
    mobileNumber?: string;
  },
  matchedWorker: {
    workplace?: string;
    clientName?: string;
    endDate?: string;
    assignedBusOperationalNumber?: string;
    assignedBusPlateNumber?: string;
    mobileNumber?: string;
  },
  todayStr?: string
): {
  hasChanges: boolean;
  updates: Record<string, any>;
} {
  // السائق المصنف خروج نهائي لا يقبل أي تحديث أو تعديل
  if (driver.driverClassification === 'خروج نهائي') {
    return { hasChanges: false, updates: {} };
  }

  const updates: Record<string, any> = {};
  let hasChanges = false;
  const today = todayStr || new Date().toISOString().split('T')[0];

  const isEnded = Boolean(matchedWorker.endDate && matchedWorker.endDate.trim() && matchedWorker.endDate < today);

  let targetClass: DriverClassification;
  let targetWorkplace: string;

  if (isEnded) {
    targetClass = 'عمرة';
    targetWorkplace = 'عمرة';
  } else {
    targetClass = isSchoolTransportLocation(matchedWorker.workplace) || isSchoolTransportLocation(matchedWorker.clientName)
      ? 'النقل المدرسي'
      : 'نقل عمال';
    targetWorkplace = matchedWorker.workplace || (targetClass === 'النقل المدرسي' ? 'النقل المدرسي' : 'نقل عمال');
  }

  if (driver.driverClassification !== targetClass) {
    updates.driverClassification = targetClass;
    hasChanges = true;
  }

  if (driver.workplace !== targetWorkplace) {
    updates.workplace = targetWorkplace;
    hasChanges = true;
  }

  const workerBus = matchedWorker.assignedBusOperationalNumber || matchedWorker.assignedBusPlateNumber;
  if (workerBus && !driver.busNumber) {
    updates.busNumber = workerBus;
    hasChanges = true;
  }

  if (matchedWorker.mobileNumber && !driver.mobileNumber) {
    updates.mobileNumber = matchedWorker.mobileNumber;
    hasChanges = true;
  }

  return { hasChanges, updates };
}

export const DEFAULT_EXIT_REENTRY_REMINDER_DAYS = 5;

export function normalizeReminderDays(value?: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_EXIT_REENTRY_REMINDER_DAYS;
  }
  return Math.min(365, Math.floor(parsed));
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Asia/Riyadh timezone with Latin digits (0-9).
 */
export function getRiyadhTodayDateString(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now);

    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // fallback below
  }
  const riyadhOffsetMs = 3 * 60 * 60 * 1000;
  return new Date(now.getTime() + riyadhOffsetMs).toISOString().slice(0, 10);
}

function parseYyyyMmDdToUtcMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

export type ExitReentryVisaStatus = 'none' | 'valid' | 'expiring' | 'expired';

export interface ExitReentryVisaInfo {
  hasVisa: boolean;
  expiryDate: string;
  notes: string;
  daysRemaining: number | null;
  status: ExitReentryVisaStatus;
  needsAttention: boolean;
  badgeLabel: string;
  shortBadgeLabel: string;
  alertMessage: string;
}

/**
 * Calculates exit & re-entry visa remaining days strictly by calendar date in Asia/Riyadh.
 * Never depends on Iqama expiry or Worker endDate.
 */
export function getExitReentryVisaInfo(
  driver: {
    exitReentryVisa?: boolean;
    exitReentryVisaExpiry?: string;
    exitReentryVisaNotes?: string;
  },
  reminderDays: number = DEFAULT_EXIT_REENTRY_REMINDER_DAYS,
  now: Date = new Date()
): ExitReentryVisaInfo {
  const hasVisa = Boolean(driver.exitReentryVisa);
  if (!hasVisa) {
    return {
      hasVisa: false,
      expiryDate: '',
      notes: '',
      daysRemaining: null,
      status: 'none',
      needsAttention: false,
      badgeLabel: '',
      shortBadgeLabel: '',
      alertMessage: ''
    };
  }

  const expiryDate = (driver.exitReentryVisaExpiry || '').trim();
  const notes = (driver.exitReentryVisaNotes || '').trim();
  const effectiveReminder = normalizeReminderDays(reminderDays);

  const expiryUtc = parseYyyyMmDdToUtcMs(expiryDate);
  const todayStr = getRiyadhTodayDateString(now);
  const todayUtc = parseYyyyMmDdToUtcMs(todayStr);

  if (expiryUtc === null || todayUtc === null) {
    return {
      hasVisa: true,
      expiryDate,
      notes,
      daysRemaining: null,
      status: 'valid',
      needsAttention: false,
      badgeLabel: 'مفعّلة (بدون تاريخ محدد)',
      shortBadgeLabel: 'تأشيرة مفعّلة',
      alertMessage: ''
    };
  }

  const daysRemaining = Math.round((expiryUtc - todayUtc) / 86400000);

  if (daysRemaining < 0) {
    const overdue = Math.abs(daysRemaining);
    const dayWord = overdue === 1 ? 'يوم' : overdue <= 10 ? 'أيام' : 'يوماً';
    return {
      hasVisa: true,
      expiryDate,
      notes,
      daysRemaining,
      status: 'expired',
      needsAttention: true,
      badgeLabel: `منتهية منذ ${overdue} ${dayWord}`,
      shortBadgeLabel: `منتهية (${overdue} يوم)`,
      alertMessage: `تأشيرة الخروج والعودة منتهية منذ ${overdue} ${dayWord}. تأكد من وضع السائق فوراً.`
    };
  }

  if (daysRemaining === 0) {
    return {
      hasVisa: true,
      expiryDate,
      notes,
      daysRemaining: 0,
      status: 'expiring',
      needsAttention: true,
      badgeLabel: 'تنتهي اليوم',
      shortBadgeLabel: 'تنتهي اليوم',
      alertMessage: 'تأشيرة الخروج والعودة تنتهي اليوم. تأكد من عودة السائق قبل الانتهاء.'
    };
  }

  if (daysRemaining <= effectiveReminder) {
    const dayWord = daysRemaining === 1 ? 'يوم' : daysRemaining <= 10 ? 'أيام' : 'يوماً';
    return {
      hasVisa: true,
      expiryDate,
      notes,
      daysRemaining,
      status: 'expiring',
      needsAttention: true,
      badgeLabel: `تنتهي بعد ${daysRemaining} ${dayWord}`,
      shortBadgeLabel: `بعد ${daysRemaining} ${dayWord}`,
      alertMessage: `تأشيرة الخروج والعودة تنتهي بعد ${daysRemaining} ${dayWord}. تأكد من عودة السائق قبل الانتهاء.`
    };
  }

  const dayWord = daysRemaining <= 10 ? 'أيام' : 'يوماً';
  return {
    hasVisa: true,
    expiryDate,
    notes,
    daysRemaining,
    status: 'valid',
    needsAttention: false,
    badgeLabel: `سارية · متبقي ${daysRemaining} ${dayWord}`,
    shortBadgeLabel: `متبقي ${daysRemaining} ${dayWord}`,
    alertMessage: ''
  };
}

/**
 * Checks if a non-archived driver needs attention for an expired or soon-expiring exit/re-entry visa.
 */
export function isDriverVisaNeedingAttention(
  driver: {
    iqamaNumber?: string;
    borderNumber?: string;
    driverClassification?: string;
    workplace?: string;
    notes?: string;
    status?: string;
    exitReentryVisa?: boolean;
    exitReentryVisaExpiry?: string;
    exitReentryVisaNotes?: string;
  },
  workers?: { iqamaNumber?: string; nationalId?: string; endDate?: string; workplace?: string; clientName?: string }[],
  reminderDays: number = DEFAULT_EXIT_REENTRY_REMINDER_DAYS
): boolean {
  if (
    driver.driverClassification === 'خروج نهائي' ||
    driver.status === 'خروج نهائي' ||
    driver.status === 'مستبعد' ||
    getDriverClassification(driver, workers) === 'خروج نهائي'
  ) {
    return false;
  }
  return getExitReentryVisaInfo(driver, reminderDays).needsAttention;
}

