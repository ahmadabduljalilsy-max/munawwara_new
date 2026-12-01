/**
 * حاسبة رواتب السائقين وفقاً لقواعد سلم الرواتب:
 * 1. الراتب الأساسي مدخل مسبقاً.
 * 2. احتساب عدد أيام العمل:
 *    - إذا كانت بداية عمل السائق في نفس الشهر، نحسب من بداية عمله حتى نهاية الشهر.
 *    - إذا كانت بداية عمل السائق في الشهر السابق (أو قبله)، نحسب الراتب باعتبار بدايته بداية الشهر الحالي (1 من الشهر).
 *    - اعتبار نهاية الشهر هو 30 من كل شهر إذا لم يوجد تاريخ نهاية عمل محدد (أو إذا كان تاريخ النهاية في شهر لاحق).
 *    - إذا كان تاريخ نهاية العمل في نفس الشهر، يحسب حتى ذلك اليوم (بحد أقصى 30).
 * 3. احتساب مجمل الراتب عند المجموع:
 *    - الراتب المستحق الفعلي للأيام = (الراتب الأساسي / 30) * عدد أيام العمل
 *    - المجموع الإجمالي = الراتب المستحق الفعلي + قيمة الإضافي + بدل المرابطة
 */

import type {
  SalarySegment,
  SalarySegmentBasicSource,
  SalarySegmentSource,
  SalarySegmentWarning,
  WorkerPreviousWork
} from '../types';

export type {
  SalarySegment,
  SalarySegmentBasicSource,
  SalarySegmentSource,
  SalarySegmentWarning
};

export interface WorkingDaysCalculation {
  workingDays: number;
  startDay: number;
  endDay: number;
  isStartedThisMonth: boolean;
  isEndedThisMonth: boolean;
  isNotStartedYet: boolean;
  isContractExpired: boolean;
  explanation: string;
}

export interface SalaryComponents {
  baseSalary: number;
  workingDays: number;
  earnedBaseSalary: number;
  extraHoursValue: number;
  morabata: number;
  totalSalary: number;
  dailyRate: number;
}

/**
 * تحليل تاريخ بالصيغة YYYY-MM-DD أو YYYY/MM/DD
 */
export function parseDateParts(dateStr?: string | null): { year: number; month: number; day: number } | null {
  if (!dateStr) return null;
  const clean = dateStr.trim().replace(/\//g, '-');
  const parts = clean.split('-');
  if (parts.length < 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;
  return { year, month, day };
}

/**
 * حساب عدد أيام العمل لشهر محدد (YYYY-MM)
 */
export function calculateWorkerWorkingDays(
  startDateStr: string | undefined | null,
  endDateStr: string | undefined | null,
  selectedMonth: string // YYYY-MM
): WorkingDaysCalculation {
  const [selYearStr, selMonthStr] = selectedMonth.split('-');
  const selYear = parseInt(selYearStr, 10);
  const selMonth = parseInt(selMonthStr, 10);
  const selMonthIndex = selYear * 12 + selMonth; // لسهولة المقارنة الزمنية

  const startParsed = parseDateParts(startDateStr);
  const endParsed = parseDateParts(endDateStr);

  let isNotStartedYet = false;
  let isContractExpired = false;
  let isStartedThisMonth = false;
  let isEndedThisMonth = false;

  let startDay = 1;
  let endDay = 30; // افتراضياً نهاية الشهر 30 إذا لا توجد نهاية عمل

  // 1. تحديد يوم البداية
  if (startParsed) {
    const startMonthIndex = startParsed.year * 12 + startParsed.month;
    if (startMonthIndex > selMonthIndex) {
      // لم يبدأ في هذا الشهر
      isNotStartedYet = true;
    } else if (startMonthIndex === selMonthIndex) {
      // بدأ في نفس الشهر
      isStartedThisMonth = true;
      startDay = Math.min(Math.max(startParsed.day, 1), 30);
    } else {
      // بدأ في شهر سابق -> نعتبر البداية 1 من الشهر الحالي
      isStartedThisMonth = false;
      startDay = 1;
    }
  } else {
    // لم يحدد تاريخ بدء -> افتراض بداية الشهر
    startDay = 1;
  }

  // 2. تحديد يوم النهاية
  if (endParsed) {
    const endMonthIndex = endParsed.year * 12 + endParsed.month;
    if (endMonthIndex < selMonthIndex) {
      // انتهى عقده قبل هذا الشهر
      isContractExpired = true;
    } else if (endMonthIndex === selMonthIndex) {
      // انتهى عقده في نفس الشهر
      isEndedThisMonth = true;
      endDay = Math.min(Math.max(endParsed.day, 1), 30);
    } else {
      // ينتهي في شهر لاحق -> نعتبر نهاية الشهر 30
      endDay = 30;
    }
  } else {
    // لا يوجد نهاية عمل -> اعتبار نهاية الشهر هو 30
    endDay = 30;
  }

  // 3. حساب عدد الأيام الفعلية
  let workingDays = 0;
  let explanation = '';

  if (isNotStartedYet) {
    workingDays = 0;
    explanation = 'لم يبدأ العمل بعد خلال هذا الشهر';
  } else if (isContractExpired) {
    workingDays = 0;
    explanation = 'انتهى العمل قبل بداية هذا الشهر';
  } else if (startDay > endDay) {
    workingDays = 0;
    explanation = 'تاريخ البداية بعد تاريخ النهاية';
  } else {
    workingDays = Math.max(0, Math.min(30, endDay - startDay + 1));
    if (isStartedThisMonth && isEndedThisMonth) {
      explanation = `بدأ في ${startDay} وانتهى في ${endDay} (${workingDays} يوم)`;
    } else if (isStartedThisMonth) {
      explanation = `بدأ في ${startDay} من هذا الشهر (${workingDays} من 30 يوم)`;
    } else if (isEndedThisMonth) {
      explanation = `انتهى في ${endDay} من هذا الشهر (${workingDays} من 30 يوم)`;
    } else {
      explanation = `شهر كامل (30 يوم عمل)`;
    }
  }

  return {
    workingDays,
    startDay,
    endDay,
    isStartedThisMonth,
    isEndedThisMonth,
    isNotStartedYet,
    isContractExpired,
    explanation
  };
}

/**
 * جبر الأرقام التي تحتوي على فواصل إلى أقرب 5 (دائماً للأعلى)
 * مثال: 1213.33 تصبح 1215
 */
export function roundUpToNearest5(value: number): number {
  if (!value || isNaN(value) || value <= 0) return 0;
  
  // فحص الكسر العشري مع تجنب أخطاء الدقة العشرية لـ JavaScript
  const roundedToCents = Math.round(value * 100) / 100;
  const hasDecimals = Math.abs(roundedToCents - Math.round(roundedToCents)) > 0.001;
  
  if (hasDecimals) {
    return Math.ceil(roundedToCents / 5) * 5;
  }
  
  return roundedToCents;
}

/**
 * حساب تفاصيل ومجموع الراتب بناءً على الراتب الأساسي وأيام العمل والإضافي والمرابطة
 */
export function calculateSalaryComponents(
  baseSalary: number,
  workingDays: number,
  extraHoursValue: number = 0,
  morabata: number = 0
): SalaryComponents {
  const validBase = Math.max(0, Number(baseSalary) || 0);
  const validDays = Math.max(0, Math.min(30, Number(workingDays) || 0));
  const validExtra = Math.max(0, Number(extraHoursValue) || 0);
  const validMorabata = Math.max(0, Number(morabata) || 0);

  const dailyRate = validBase > 0 ? validBase / 30 : 0;
  
  // إذا كانت الأيام 30 يوماً، فالراتب المستحق يساوي الأساسي تماماً دون فوارق تقريب (مع جبر الفواصل إذا كان الأساسي يحتوي على فواصل)
  let earnedBaseSalary = 0;
  if (validDays === 30) {
    earnedBaseSalary = roundUpToNearest5(validBase);
  } else if (validDays === 0) {
    earnedBaseSalary = 0;
  } else {
    // حساب الراتب المستحق الفعلي للأيام مع جبر الفواصل دائماً إلى أقرب 5 (مثال: 1213.33 تصبح 1215)
    const rawEarned = dailyRate * validDays;
    earnedBaseSalary = roundUpToNearest5(rawEarned);
  }

  const extraRounded = roundUpToNearest5(validExtra);
  const morabataRounded = roundUpToNearest5(validMorabata);

  const rawTotal = earnedBaseSalary + extraRounded + morabataRounded;
  const totalSalary = roundUpToNearest5(rawTotal);

  return {
    baseSalary: validBase,
    workingDays: validDays,
    earnedBaseSalary,
    extraHoursValue: validExtra,
    morabata: validMorabata,
    totalSalary,
    dailyRate: Math.round(dailyRate * 100) / 100
  };
}

export interface SalarySegmentWorkerInput {
  id?: string;
  workplace?: string;
  clientName?: string;
  basicSalary?: number;
  startDate?: string;
  endDate?: string;
  workHistory?: WorkerPreviousWork[];
}

export interface WorkerSalarySegmentsResult {
  selectedMonth: string;
  segments: SalarySegment[];
  warnings: SalarySegmentWarning[];
  totalDays: number;
  totalEarnedBase: number;
  hasTransfer: boolean;
  hasAssumedBasic: boolean;
}

/**
 * تطبيع التاريخ إلى YYYY-MM-DD (أو سلسلة فارغة إذا كان غير صالح)
 */
export function normalizeIsoDateString(dateStr?: string | null): string {
  const p = parseDateParts(dateStr);
  if (!p) return '';
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * تحويل YYYY-MM-DD إلى رقم يوم UTC صحيح للمقارنة التقويمية بدون انحراف المناطق الزمنية
 */
export function toUtcDayNumber(dateStr?: string | null): number | null {
  const p = parseDateParts(dateStr);
  if (!p) return null;
  return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86400000);
}

/**
 * طرح يوم واحد من تاريخ YYYY-MM-DD (تُستخدم لاقتراح endDate = بداية العمل الجديد - 1)
 */
export function subtractOneDayIso(dateStr?: string | null): string {
  const p = parseDateParts(dateStr);
  if (!p) return '';
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

interface CandidatePeriod {
  source: SalarySegmentSource;
  historyId: string | null;
  workplace: string;
  clientOrProject: string;
  startDate: string;
  endDate: string;
  dayStart: number;
  dayEnd: number;
  basicSalary: number;
  basicSource: SalarySegmentBasicSource;
  orderIndex: number;
}

/**
 * حساب فترات عمل العامل خلال شهر محدد (YYYY-MM) من العمل الحالي والأعمال المؤرشفة
 * دون تعديل قاعدة الاحتساب الحالية (الشهر القياسي 30 يوماً، اليوم 31 يُعتبر 30، الجبر لأقرب 5 لكل فترة).
 */
export function calculateWorkerSalarySegments(
  worker: SalarySegmentWorkerInput,
  selectedMonth: string
): WorkerSalarySegmentsResult {
  const [selYearStr, selMonthStr] = selectedMonth.split('-');
  const selYear = parseInt(selYearStr, 10);
  const selMonth = parseInt(selMonthStr, 10);
  const selMonthIndex = selYear * 12 + selMonth;

  const warnings: SalarySegmentWarning[] = [];
  const candidates: CandidatePeriod[] = [];

  const getMonthBounds = (
    startIso: string,
    endIso: string,
    allowEmptyStart: boolean
  ): { intersects: boolean; dayStart: number; dayEnd: number; invalidRange: boolean } => {
    const startParsed = parseDateParts(startIso);
    const endParsed = parseDateParts(endIso);

    if (!startParsed && !allowEmptyStart) {
      return { intersects: false, dayStart: 1, dayEnd: 30, invalidRange: false };
    }

    if (startIso && endIso && startIso > endIso) {
      return { intersects: false, dayStart: 1, dayEnd: 30, invalidRange: true };
    }

    if (startParsed) {
      const startMonthIdx = startParsed.year * 12 + startParsed.month;
      if (startMonthIdx > selMonthIndex) {
        return { intersects: false, dayStart: 1, dayEnd: 30, invalidRange: false };
      }
    }

    if (endParsed) {
      const endMonthIdx = endParsed.year * 12 + endParsed.month;
      if (endMonthIdx < selMonthIndex) {
        return { intersects: false, dayStart: 1, dayEnd: 30, invalidRange: false };
      }
    }

    const dayStart =
      startParsed && startParsed.year * 12 + startParsed.month === selMonthIndex
        ? Math.min(Math.max(startParsed.day, 1), 30)
        : 1;

    const dayEnd =
      endParsed && endParsed.year * 12 + endParsed.month === selMonthIndex
        ? Math.min(Math.max(endParsed.day, 1), 30)
        : 30;

    if (dayStart > dayEnd) {
      return { intersects: false, dayStart, dayEnd, invalidRange: true };
    }

    return { intersects: true, dayStart, dayEnd, invalidRange: false };
  };

  // 1. فترات الأرشيف (workHistory)
  const historyList = Array.isArray(worker.workHistory) ? worker.workHistory : [];
  historyList.forEach((item, idx) => {
    const startIso = normalizeIsoDateString(item.startDate);
    const endIso = normalizeIsoDateString(item.endDate);
    const label = (item.workplace || item.clientOrProject || 'فترة مؤرشفة').trim();

    if (!startIso) {
      warnings.push({
        type: 'missing_date',
        message: `تاريخ البداية ناقص في الأرشيف (${label})`
      });
      return;
    }

    if (!endIso) {
      warnings.push({
        type: 'missing_date',
        message: `تاريخ النهاية ناقص في الأرشيف (${label})`
      });
    }

    const bounds = getMonthBounds(startIso, endIso, false);
    if (bounds.invalidRange) {
      warnings.push({
        type: 'invalid_range',
        message: `نهاية الفترة تسبق بدايتها في الأرشيف (${label}: ${startIso} ← ${endIso})`
      });
      return;
    }

    if (!bounds.intersects) return;

    const hasExplicitBasic =
      item.basicSalary !== undefined &&
      item.basicSalary !== null &&
      String(item.basicSalary).trim() !== '' &&
      !isNaN(Number(item.basicSalary));

    const resolvedBasic = hasExplicitBasic
      ? Math.max(0, Number(item.basicSalary))
      : Math.max(0, Number(worker.basicSalary ?? 0));

    candidates.push({
      source: 'archive',
      historyId: item.id || `hist_${idx}`,
      workplace: (item.workplace || item.clientOrProject || '').trim(),
      clientOrProject: (item.clientOrProject || item.workplace || '').trim(),
      startDate: startIso,
      endDate: endIso,
      dayStart: bounds.dayStart,
      dayEnd: bounds.dayEnd,
      basicSalary: resolvedBasic,
      basicSource: hasExplicitBasic ? 'explicit' : 'assumed',
      orderIndex: idx
    });
  });

  // 2. فترة العمل الحالي
  const currentStartIso = normalizeIsoDateString(worker.startDate);
  const currentEndIso = normalizeIsoDateString(worker.endDate);
  const currentBounds = getMonthBounds(currentStartIso, currentEndIso, true);
  if (currentBounds.invalidRange) {
    warnings.push({
      type: 'invalid_range',
      message: `تاريخ نهاية العمل الحالي يسبق تاريخ بدايته (${currentStartIso} ← ${currentEndIso})`
    });
  } else if (currentBounds.intersects) {
    candidates.push({
      source: 'current',
      historyId: null,
      workplace: (worker.workplace || worker.clientName || '').trim(),
      clientOrProject: (worker.clientName || worker.workplace || '').trim(),
      startDate: currentStartIso,
      endDate: currentEndIso,
      dayStart: currentBounds.dayStart,
      dayEnd: currentBounds.dayEnd,
      basicSalary: Math.max(0, Number(worker.basicSalary ?? 0)),
      basicSource: 'current',
      orderIndex: historyList.length + 1
    });
  }

  if (candidates.length === 0) {
    return {
      selectedMonth,
      segments: [],
      warnings,
      totalDays: 0,
      totalEarnedBase: 0,
      hasTransfer: false,
      hasAssumedBasic: false
    };
  }

  // 3. ترتيب الفترات المتقاطعة زمنياً (الأقدم أولاً، وعند التساوي للأرشيف أولوية)
  candidates.sort((a, b) => {
    const startA = a.startDate || '0000-00-00';
    const startB = b.startDate || '0000-00-00';
    if (startA !== startB) return startA.localeCompare(startB);
    if (a.source !== b.source) return a.source === 'archive' ? -1 : 1;
    const endA = a.endDate || '9999-12-31';
    const endB = b.endDate || '9999-12-31';
    if (endA !== endB) return endA.localeCompare(endB);
    return a.orderIndex - b.orderIndex;
  });

  // 4. فحص التداخل والفراغ بين الفترات المتتالية بالتواريخ التقويمية الفعلية
  for (let i = 1; i < candidates.length; i++) {
    const prev = candidates[i - 1];
    const curr = candidates[i];
    const prevLabel = prev.workplace || prev.clientOrProject || 'الفترة السابقة';
    const currLabel = curr.workplace || curr.clientOrProject || 'الفترة التالية';

    if (!prev.endDate) {
      warnings.push({
        type: 'overlap',
        message: `تداخل في الفترات بين "${prevLabel}" و"${currLabel}" (الفترة الأقدم بلا تاريخ نهاية)`
      });
      continue;
    }

    if (curr.startDate) {
      const prevEndNum = toUtcDayNumber(prev.endDate);
      const currStartNum = toUtcDayNumber(curr.startDate);
      if (prevEndNum !== null && currStartNum !== null) {
        const diff = currStartNum - prevEndNum;
        if (diff <= 0) {
          warnings.push({
            type: 'overlap',
            message: `تداخل في الفترات بين "${prevLabel}" و"${currLabel}"`
          });
        } else if (diff > 1) {
          const gapDays = diff - 1;
          warnings.push({
            type: 'gap',
            days: gapDays,
            message: `فراغ ${gapDays} أيام بين "${prevLabel}" و"${currLabel}"`
          });
        }
      }
    }
  }

  // 5. إسناد أيام الشهر (1..30) بدون تكرار، مع أولوية الفترة الأقدم
  const assignedDays = new Array<boolean>(31).fill(false);
  const segments: SalarySegment[] = candidates.map((c) => {
    let days = 0;
    let firstDay = 0;
    let lastDay = 0;

    for (let d = c.dayStart; d <= c.dayEnd; d++) {
      if (!assignedDays[d]) {
        assignedDays[d] = true;
        days++;
        if (firstDay === 0) firstDay = d;
        lastDay = d;
      }
    }

    let rawEarnedBase = 0;
    let earnedBase = 0;

    if (days === 30) {
      rawEarnedBase = Math.round(c.basicSalary * 100) / 100;
      earnedBase = roundUpToNearest5(c.basicSalary);
    } else if (days > 0) {
      const exactRaw = (c.basicSalary / 30) * days;
      rawEarnedBase = Math.round(exactRaw * 100) / 100;
      earnedBase = roundUpToNearest5(exactRaw);
    }

    return {
      source: c.source,
      historyId: c.historyId,
      workplace: c.workplace,
      clientOrProject: c.clientOrProject,
      startDate: c.startDate,
      endDate: c.endDate,
      dayStart: days > 0 ? firstDay : c.dayStart,
      dayEnd: days > 0 ? lastDay : c.dayEnd,
      days,
      basicSalary: c.basicSalary,
      basicSource: c.basicSource,
      rawEarnedBase,
      earnedBase
    };
  });

  const totalDays = Math.min(30, segments.reduce((sum, s) => sum + s.days, 0));
  const totalEarnedBase = segments.reduce((sum, s) => sum + s.earnedBase, 0);
  const hasTransfer = segments.length > 1;
  const hasAssumedBasic = segments.some(s => s.basicSource === 'assumed');

  return {
    selectedMonth,
    segments,
    warnings,
    totalDays,
    totalEarnedBase,
    hasTransfer,
    hasAssumedBasic
  };
}

/**
 * حساب إجمالي العامل من مجموعة فترات + الإضافي والمرابطة (تُطبق مرة واحدة على المجموع وليس لكل فترة)
 */
export function calculateMultiSegmentSalaryTotal(
  segments: SalarySegment[],
  extraHoursValue: number = 0,
  morabata: number = 0
): { totalDays: number; totalEarnedBase: number; totalSalary: number } {
  const totalDays = Math.min(30, segments.reduce((sum, s) => sum + (Number(s.days) || 0), 0));
  const totalEarnedBase = segments.reduce((sum, s) => sum + (Number(s.earnedBase) || 0), 0);
  const validExtra = Math.max(0, Number(extraHoursValue) || 0);
  const validMorabata = Math.max(0, Number(morabata) || 0);
  const extraRounded = roundUpToNearest5(validExtra);
  const morabataRounded = roundUpToNearest5(validMorabata);
  const totalSalary = roundUpToNearest5(totalEarnedBase + extraRounded + morabataRounded);

  return {
    totalDays,
    totalEarnedBase,
    totalSalary
  };
}

export interface WorkerTransferValidationResult {
  valid: boolean;
  error?: string;
  oldStartIso: string;
  newStartIso: string;
}

/**
 * التحقق مما إذا تغيّر مكان العمل أو العميل/المشروع عن القيمة المحفوظة للعامل
 */
export function hasWorkSiteOrClientChanged(
  savedWorker: { workplace?: string; clientName?: string } | null | undefined,
  nextData: { workplace?: string; clientName?: string }
): boolean {
  if (!savedWorker) return false;
  const oldWorkplace = (savedWorker.workplace || '').trim();
  const oldClient = (savedWorker.clientName || '').trim();
  if (!oldWorkplace && !oldClient) return false;

  const newWorkplace = (nextData.workplace || '').trim();
  const newClient = (nextData.clientName || '').trim();

  return oldWorkplace !== newWorkplace || oldClient !== newClient;
}

/**
 * التحقق من صلاحية تاريخ بداية العمل الجديد عند الانتقال (إلزامي وبعد بداية العمل القديم)
 */
export function validateWorkerTransfer(
  oldStartDate?: string | null,
  newStartDate?: string | null
): WorkerTransferValidationResult {
  const oldStartIso = normalizeIsoDateString(oldStartDate);
  const newStartIso = normalizeIsoDateString(newStartDate);

  if (!newStartIso) {
    return {
      valid: false,
      error: 'تاريخ بداية العمل الجديد إلزامي عند الانتقال لعمل جديد.',
      oldStartIso,
      newStartIso
    };
  }

  if (oldStartIso && newStartIso <= oldStartIso) {
    return {
      valid: false,
      error: `تاريخ بداية العمل الجديد (${newStartIso}) يجب أن يكون بعد تاريخ بداية العمل القديم (${oldStartIso}).`,
      oldStartIso,
      newStartIso
    };
  }

  return {
    valid: true,
    oldStartIso,
    newStartIso
  };
}

/**
 * إنشاء عنصر أرشيف تلقائي من بيانات العمل المحفوظة قبل التعديل
 */
export function buildArchivedWorkFromWorker(
  savedWorker: {
    workplace?: string;
    clientName?: string;
    startDate?: string;
    basicSalary?: number;
    notes?: string;
  },
  newWorkStartDate: string
): WorkerPreviousWork {
  const newStartIso = normalizeIsoDateString(newWorkStartDate);
  const oldStartIso = normalizeIsoDateString(savedWorker.startDate);
  const archiveEndDate = subtractOneDayIso(newStartIso);
  const clientOrProject = (savedWorker.clientName || savedWorker.workplace || 'عمل سابق').trim();
  const workplace = (savedWorker.workplace || '').trim();
  const cleanNotes = (savedWorker.notes || '').trim();

  const hasBasic =
    savedWorker.basicSalary !== undefined &&
    savedWorker.basicSalary !== null &&
    String(savedWorker.basicSalary).trim() !== '' &&
    !isNaN(Number(savedWorker.basicSalary));

  return {
    id: `hist_tr_${oldStartIso || 'na'}_${archiveEndDate}_${Math.random().toString(36).slice(2, 7)}`,
    clientOrProject,
    workplace,
    startDate: oldStartIso,
    endDate: archiveEndDate,
    ...(hasBasic ? { basicSalary: Math.max(0, Number(savedWorker.basicSalary)) } : {}),
    role: 'سائق / عامل',
    ...(cleanNotes ? { notes: cleanNotes } : {})
  };
}

/**
 * إضافة عنصر الأرشيف مع منع التكرار إذا طابق فترة مؤرشفة موجودة بالفعل
 */
export function appendArchivedWorkDedup(
  existingHistory: WorkerPreviousWork[] | undefined,
  newEntry: WorkerPreviousWork
): WorkerPreviousWork[] {
  const list = Array.isArray(existingHistory) ? [...existingHistory] : [];
  const normClient = (newEntry.clientOrProject || '').trim();
  const normWorkplace = (newEntry.workplace || '').trim();
  const normStart = normalizeIsoDateString(newEntry.startDate);
  const normEnd = normalizeIsoDateString(newEntry.endDate);

  const alreadyExists = list.some((item) => {
    return (
      (item.clientOrProject || '').trim() === normClient &&
      (item.workplace || '').trim() === normWorkplace &&
      normalizeIsoDateString(item.startDate) === normStart &&
      normalizeIsoDateString(item.endDate) === normEnd
    );
  });

  if (alreadyExists) {
    return list;
  }

  return [...list, newEntry];
}

/**
 * تجهيز بيانات العامل عند اختيار "انتقال لعمل جديد":
 * - يتحقق من صحة تاريخ البداية الجديد
 * - يؤرشف العمل القديم تلقائياً في workHistory بدون تكرار
 * - يصفّر endDate للعمل الحالي
 */
export function prepareWorkerTransferSave<
  T extends {
    workplace?: string;
    clientName?: string;
    startDate?: string;
    endDate?: string;
    basicSalary?: number;
    workHistory?: WorkerPreviousWork[];
    notes?: string;
  }
>(
  savedWorker: {
    workplace?: string;
    clientName?: string;
    startDate?: string;
    basicSalary?: number;
    workHistory?: WorkerPreviousWork[];
    notes?: string;
  },
  draftData: T
):
  | { ok: true; data: T; archivedEntry: WorkerPreviousWork }
  | { ok: false; error: string } {
  const validation = validateWorkerTransfer(savedWorker.startDate, draftData.startDate);
  if (!validation.valid) {
    return { ok: false, error: validation.error || 'بيانات الانتقال غير صالحة.' };
  }

  const archivedEntry = buildArchivedWorkFromWorker(savedWorker, validation.newStartIso);
  const baseHistory =
    Array.isArray(draftData.workHistory) && draftData.workHistory.length > 0
      ? draftData.workHistory
      : savedWorker.workHistory;
  const nextHistory = appendArchivedWorkDedup(baseHistory, archivedEntry);

  return {
    ok: true,
    archivedEntry,
    data: {
      ...draftData,
      startDate: validation.newStartIso,
      endDate: '',
      workHistory: nextHistory
    }
  };
}

/**
 * التحقق مما إذا كان لشهر بداية العمل الجديد سجل راتب محفوظ بحالة paid
 */
export function checkPaidSalaryConflictForDate<
  S extends { workerId: string; month: string; status: string }
>(
  salaries: S[] | undefined,
  workerId: string | undefined,
  newStartDate?: string | null
): S | null {
  if (!salaries || !workerId) return null;
  const newStartIso = normalizeIsoDateString(newStartDate);
  if (!newStartIso) return null;
  const monthKey = newStartIso.slice(0, 7);
  return (
    salaries.find(
      (s) => s.workerId === workerId && s.month === monthKey && s.status === 'paid'
    ) || null
  );
}


