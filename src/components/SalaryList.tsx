import React, { useState, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { 
  CircleDollarSign, 
  Search, 
  Save, 
  RefreshCw,
  Clock,
  Coins,
  ShieldPlus,
  Users,
  TrendingUp,
  Download,
  Building,
  Filter,
  MapPin,
  CheckCircle2,
  Briefcase,
  Calendar,
  Calculator,
  Info,
  RotateCcw,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Lock,
  Edit2,
  X,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Loader2
} from 'lucide-react';
import { Worker, SalaryRecord, CompanyDriver, SalarySegment, SalarySegmentWarning, BulkSalaryStatusTarget, BulkSalaryStatusUndoTarget } from '../types';
import { normalizeBusLocation } from '../lib/locationUtils';
import { getSalarySegmentDisplayBounds, SalaryExportScope, SalaryExportOptions, formatExportDateForFile, formatExportDateTimeForTitle } from '../lib/salaryExportHelpers';
import { useDebounce } from '../lib/useDebounce';
import { useToast } from './ToastContext';
import {
  calculateWorkerWorkingDays,
  calculateSalaryComponents,
  calculateWorkerSalarySegments,
  calculateMultiSegmentSalaryTotal
} from '../lib/salaryCalculator';

export function computeWorkplaceStats(
  items: Array<{
    workerWorkplace?: string;
    workLocation: string;
    totalSalary: number;
    segments?: SalarySegment[];
  }>
): Array<{ location: string; count: number; total: number }> {
  const map: Record<string, { count: number; total: number }> = {};
  items.forEach((item) => {
    const visibleSegs = (item.segments || []).filter((s) => Number(s.days) > 0);
    if (visibleSegs.length > 0) {
      const seenLocs = new Set<string>();
      const segEarnedSum = visibleSegs.reduce((sum, s) => sum + (Number(s.earnedBase) || 0), 0);
      const extraAndDelta = item.totalSalary - segEarnedSum;

      visibleSegs.forEach((seg, idx) => {
        const loc = normalizeBusLocation(seg.workplace || item.workLocation || item.workerWorkplace);
        if (!map[loc]) {
          map[loc] = { count: 0, total: 0 };
        }
        if (!seenLocs.has(loc)) {
          seenLocs.add(loc);
          map[loc].count += 1;
        }
        map[loc].total += Number(seg.earnedBase) || 0;
        if (idx === visibleSegs.length - 1) {
          map[loc].total += extraAndDelta;
        }
      });
      return;
    }

    const loc = normalizeBusLocation(item.workLocation || item.workerWorkplace);
    if (!map[loc]) {
      map[loc] = { count: 0, total: 0 };
    }
    map[loc].count += 1;
    map[loc].total += item.totalSalary;
  });
  return Object.entries(map).map(([location, data]) => ({ location, ...data }));
}

const formatZeroDayNote = (seg: SalarySegment): string => {
  const parts = (seg.startDate || '').split('-');
  if (parts.length === 3) {
    return `تبدأ ${parts[2]}/${parts[1]} (0 يوم)`;
  }
  return `تبدأ ${seg.startDate || '-'} (0 يوم)`;
};

export function filterWorkersByZeroBase<T>(
  items: T[],
  getBaseSalary: (item: T) => number,
  onlyZeroBase: boolean
): { zeroBaseItems: T[]; displayedItems: T[] } {
  const zeroBaseItems = items.filter((item) => !(Number(getBaseSalary(item)) > 0));
  return {
    zeroBaseItems,
    displayedItems: onlyZeroBase ? zeroBaseItems : items
  };
}

export interface BulkStatusPlanItem {
  workerId: string;
  workerName: string;
  totalSalary: number;
  existingId?: string;
  previousStatus: 'pending' | 'paid';
  isLockedPaid: boolean;
  createPayload?: Omit<SalaryRecord, 'id'>;
}

export interface BulkStatusPlanResult {
  eligibleTargets: BulkSalaryStatusTarget[];
  eligibleWorkers: BulkStatusPlanItem[];
  eligibleTotalAmount: number;
  excludedZeroCount: number;
  excludedLockedCount: number;
  blockedReason: string | null;
}

export function buildBulkStatusPlan(
  selectedItems: BulkStatusPlanItem[],
  nextStatus: 'paid' | 'pending'
): BulkStatusPlanResult {
  if (selectedItems.length === 0) {
    return {
      eligibleTargets: [],
      eligibleWorkers: [],
      eligibleTotalAmount: 0,
      excludedZeroCount: 0,
      excludedLockedCount: 0,
      blockedReason: 'يرجى تحديد صف واحد على الأقل.'
    };
  }

  let excludedZeroCount = 0;
  let excludedLockedCount = 0;
  const eligibleWorkers: BulkStatusPlanItem[] = [];
  const eligibleTargets: BulkSalaryStatusTarget[] = [];

  selectedItems.forEach((item) => {
    if (item.isLockedPaid) {
      excludedLockedCount += 1;
      return;
    }
    if (nextStatus === 'paid' && !(item.totalSalary > 0)) {
      excludedZeroCount += 1;
      return;
    }

    eligibleWorkers.push(item);
    if (item.existingId) {
      eligibleTargets.push({
        workerId: item.workerId,
        existingId: item.existingId,
        previousStatus: item.previousStatus
      });
    } else if (item.createPayload) {
      eligibleTargets.push({
        workerId: item.workerId,
        createPayload: item.createPayload
      });
    }
  });

  if (eligibleTargets.length === 0) {
    let blockedReason = 'لا توجد صفوف قابلة للتحديث.';
    if (nextStatus === 'paid') {
      if (excludedZeroCount > 0 && excludedLockedCount === 0) {
        blockedReason = 'لا يمكن تسجيل الصرف لعامل مجموعه 0 ريال.';
      } else if (excludedLockedCount > 0 && excludedZeroCount === 0) {
        blockedReason = 'الصفوف المحددة مسجلة ومقفلة كـ تم الصرف مسبقاً.';
      } else {
        blockedReason = 'جميع الصفوف المحددة إما مجموعها 0 ريال أو مقفلة مسبقاً.';
      }
    } else if (excludedLockedCount > 0) {
      blockedReason = 'السجلات المصروفة مقفلة ولا يمكن إعادتها لقيد الانتظار.';
    }

    return {
      eligibleTargets: [],
      eligibleWorkers: [],
      eligibleTotalAmount: 0,
      excludedZeroCount,
      excludedLockedCount,
      blockedReason
    };
  }

  const eligibleTotalAmount = eligibleWorkers.reduce((sum, item) => sum + item.totalSalary, 0);

  return {
    eligibleTargets,
    eligibleWorkers,
    eligibleTotalAmount,
    excludedZeroCount,
    excludedLockedCount,
    blockedReason: null
  };
}

export function toggleSelectAllDisplayedIds(
  currentSelected: Set<string>,
  displayedIds: string[]
): Set<string> {
  const next = new Set(currentSelected);
  if (displayedIds.length === 0) return next;
  const allDisplayedSelected = displayedIds.every((id) => next.has(id));
  if (allDisplayedSelected) {
    displayedIds.forEach((id) => next.delete(id));
  } else {
    displayedIds.forEach((id) => next.add(id));
  }
  return next;
}

export function getWorkersInMonth(
  workers: Worker[],
  monthSalariesMap: Record<string, SalaryRecord>,
  liveSegmentsByWorkerId: Map<string, ReturnType<typeof calculateWorkerSalarySegments>>
): Worker[] {
  return workers.filter((w) => {
    const hasSavedSalary = Boolean(monthSalariesMap[w.id]);
    const segResult = liveSegmentsByWorkerId.get(w.id) || null;
    if (!hasSavedSalary && segResult && segResult.segments.length === 0) {
      return false;
    }
    return true;
  });
}

export function formatAppliedSalaryFilters(params: {
  search: string;
  companyFilter: string;
  locationFilter: string;
  statusFilter: 'all' | 'paid' | 'pending';
  onlyZeroBaseFilter: boolean;
}): string {
  const parts: string[] = [];
  if (params.search.trim()) parts.push(`بحث: "${params.search.trim()}"`);
  if (params.companyFilter !== 'all') parts.push(`شركة: ${params.companyFilter}`);
  if (params.locationFilter !== 'all') parts.push(`الموقع: ${params.locationFilter}`);
  if (params.statusFilter !== 'all') {
    parts.push(`الحالة: ${params.statusFilter === 'paid' ? 'تم الصرف' : 'قيد الانتظار'}`);
  }
  if (params.onlyZeroBaseFilter) parts.push('أساسي 0 فقط');
  return parts.length > 0 ? parts.join('، ') : 'بلا فلاتر';
}

export function ensureZeroBaseExportNote(notes: string | undefined, baseSalary: number): string {
  const trimmed = (notes || '').trim();
  if (Number(baseSalary) > 0) return trimmed;
  if (!trimmed) return 'أساسي غير مسجل';
  if (trimmed.includes('أساسي غير مسجل')) return trimmed;
  return `${trimmed} | أساسي غير مسجل`;
}

interface SalaryListProps {
  workers: Worker[];
  salaries: SalaryRecord[];
  companyDrivers?: CompanyDriver[];
  isAdmin: boolean;
  onSaveSalary: (record: Omit<SalaryRecord, 'id'>) => Promise<string | void> | string | void;
  onUpdateSalary: (id: string, updates: Partial<SalaryRecord>) => Promise<void> | void;
  onDeleteSalary?: (id: string) => Promise<void> | void;
  onBulkSalaryStatus?: (
    targets: BulkSalaryStatusTarget[],
    nextStatus: 'paid' | 'pending'
  ) => Promise<BulkSalaryStatusUndoTarget[]>;
  onUndoBulkSalaryStatus?: (undoTargets: BulkSalaryStatusUndoTarget[]) => Promise<void>;
  onExportExcel: (data: SalaryRecord[], options?: SalaryExportOptions) => void;
  onGeneratePDF: (config: { title: string; subtitle?: string; fileName?: string; salaries: SalaryRecord[]; stats: any }) => void;
  onEditWorkerArchive?: (worker: Worker, historyId?: string | null) => void;
}

export const SalaryList: React.FC<SalaryListProps> = ({ 
  workers, 
  salaries, 
  companyDrivers = [],
  isAdmin, 
  onSaveSalary,
  onUpdateSalary,
  onDeleteSalary,
  onBulkSalaryStatus,
  onUndoBulkSalaryStatus,
  onExportExcel,
  onGeneratePDF,
  onEditWorkerArchive
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const [selectedYear, setSelectedYear] = useState(() => {
    const d = new Date();
    return d.getFullYear().toString();
  });
  const [selectedMonthNum, setSelectedMonthNum] = useState(() => {
    const d = new Date();
    return String(d.getMonth() + 1).padStart(2, '0');
  });

  const selectedMonth = useMemo(() => {
    return `${selectedYear}-${selectedMonthNum}`;
  }, [selectedYear, selectedMonthNum]);

  const years = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const startYear = 2024;
    const endYear = currentYear + 2;
    const list = [];
    for (let y = startYear; y <= endYear; y++) {
      list.push(y.toString());
    }
    return list;
  }, []);

  const months = useMemo(() => [
    { value: '01', name: 'يناير (01)' },
    { value: '02', name: 'فبراير (02)' },
    { value: '03', name: 'مارس (03)' },
    { value: '04', name: 'أبريل (04)' },
    { value: '05', name: 'مايو (05)' },
    { value: '06', name: 'يونيو (06)' },
    { value: '07', name: 'يوليو (07)' },
    { value: '08', name: 'أغسطس (08)' },
    { value: '09', name: 'سبتمبر (09)' },
    { value: '10', name: 'أكتوبر (10)' },
    { value: '11', name: 'نوفمبر (11)' },
    { value: '12', name: 'ديسمبر (12)' }
  ], []);

  const [companyFilter, setCompanyFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');

  const [localSalaries, setLocalSalaries] = useState<Record<string, Partial<SalaryRecord>>>({});
  const [confirmRecalcWorkerId, setConfirmRecalcWorkerId] = useState<string | null>(null);
  const [collapsedWorkers, setCollapsedWorkers] = useState<Record<string, boolean>>({});
  const [showRuleModal, setShowRuleModal] = useState(false);
  const [onlyZeroBaseFilter, setOnlyZeroBaseFilter] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [focusedNumericCell, setFocusedNumericCell] = useState<string | null>(null);
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<Set<string>>(() => new Set());
  const [bulkPayConfirmPlan, setBulkPayConfirmPlan] = useState<BulkStatusPlanResult | null>(null);
  const [isBulkCommitting, setIsBulkCommitting] = useState(false);
  const [savingWorkerId, setSavingWorkerId] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const daysInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  React.useEffect(() => {
    setSelectedWorkerIds(new Set());
    setBulkPayConfirmPlan(null);
  }, [selectedMonth]);

  React.useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isExportMenuOpen]);

  const toggleWorkerExpand = (workerId: string) => {
    setCollapsedWorkers(prev => ({
      ...prev,
      [workerId]: !prev[workerId]
    }));
  };

  const companies = useMemo(() => {
    const unique = new Set(workers.map(w => w.recruitmentCompany).filter(Boolean));
    return Array.from(unique).sort();
  }, [workers]);

  // Sync with existing salaries for selected month
  const monthSalariesMap = useMemo(() => {
    const map: Record<string, SalaryRecord> = {};
    salaries.forEach(s => {
      if (s.month === selectedMonth) {
        map[s.workerId] = s;
      }
    });
    return map;
  }, [salaries, selectedMonth]);

  const liveSegmentsByWorkerId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateWorkerSalarySegments>>();
    workers.forEach(w => {
      map.set(w.id, calculateWorkerSalarySegments(w, selectedMonth));
    });
    return map;
  }, [workers, selectedMonth]);

  const locations = useMemo(() => {
    const unique = new Set<string>();
    workers.forEach(w => {
      if (w.workplace) unique.add(normalizeBusLocation(w.workplace));
      (w.workHistory || []).forEach(h => {
        if (h.workplace) unique.add(normalizeBusLocation(h.workplace));
      });
    });
    salaries.forEach(s => {
      if (s.month !== selectedMonth) return;
      if (s.workLocation) unique.add(normalizeBusLocation(s.workLocation));
      (s.segments || []).forEach(seg => {
        if (seg.days > 0 && seg.workplace) unique.add(normalizeBusLocation(seg.workplace));
      });
    });
    return Array.from(unique).filter(Boolean).sort();
  }, [workers, salaries, selectedMonth]);

  const allMonthWorkers = useMemo(() => {
    return getWorkersInMonth(workers, monthSalariesMap, liveSegmentsByWorkerId);
  }, [workers, monthSalariesMap, liveSegmentsByWorkerId]);

  const baseFilteredWorkers = useMemo(() => {
    return allMonthWorkers.filter(w => {
      const saved = monthSalariesMap[w.id];
      const segResult = liveSegmentsByWorkerId.get(w.id) || null;

      const searchLower = debouncedSearch.toLowerCase();
      const matchesSearch = w.name.toLowerCase().includes(searchLower) || 
                           w.workerNumber.includes(debouncedSearch);
      const matchesCompany = companyFilter === 'all' || w.recruitmentCompany === companyFilter;
      
      const currentSalary = localSalaries[w.id] || saved;
      const activeLocation = currentSalary?.workLocation || w.workplace;
      const activeSegments = currentSalary?.segments || segResult?.segments;
      const matchesLocation =
        locationFilter === 'all' ||
        normalizeBusLocation(activeLocation) === locationFilter ||
        Boolean(activeSegments?.some(seg => seg.days > 0 && normalizeBusLocation(seg.workplace) === locationFilter));

      const currentStatus = currentSalary?.status || 'pending';
      const matchesStatus = statusFilter === 'all' || currentStatus === statusFilter;

      return matchesSearch && matchesCompany && matchesLocation && matchesStatus;
    });
  }, [allMonthWorkers, debouncedSearch, companyFilter, locationFilter, statusFilter, monthSalariesMap, localSalaries, liveSegmentsByWorkerId]);

  const getWorkerEffectiveBaseSalary = (w: Worker): number => {
    const local = localSalaries[w.id];
    const saved = monthSalariesMap[w.id];
    if (local && typeof local.baseSalary === 'number') return Number(local.baseSalary);
    if (saved && typeof saved.baseSalary === 'number') return Number(saved.baseSalary);
    return Number(w.basicSalary ?? 0);
  };

  const zeroBaseLocationsSet = useMemo(() => {
    const set = new Set<string>();
    baseFilteredWorkers.forEach((w) => {
      if (!(getWorkerEffectiveBaseSalary(w) > 0)) {
        const local = localSalaries[w.id];
        const saved = monthSalariesMap[w.id];
        const segs = local?.segments || saved?.segments || liveSegmentsByWorkerId.get(w.id)?.segments || [];
        const visibleSegs = segs.filter(s => s.days > 0);
        if (visibleSegs.length > 0) {
          visibleSegs.forEach(s => {
            if (s.workplace || w.workplace) {
              set.add(normalizeBusLocation(s.workplace || w.workplace));
            }
          });
        } else {
          set.add(normalizeBusLocation(local?.workLocation || saved?.workLocation || w.workplace));
        }
      }
    });
    return set;
  }, [baseFilteredWorkers, localSalaries, monthSalariesMap, liveSegmentsByWorkerId]);

  const { zeroBaseItems: zeroBaseWorkers, displayedItems: filteredWorkers } = useMemo(() => {
    return filterWorkersByZeroBase(baseFilteredWorkers, getWorkerEffectiveBaseSalary, onlyZeroBaseFilter);
  }, [baseFilteredWorkers, localSalaries, monthSalariesMap, onlyZeroBaseFilter]);

  const shouldVirtualize = filteredWorkers.length > 50;
  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? filteredWorkers.length : 0,
    getScrollElement: () => tableScrollRef.current,
    estimateSize: () => 88,
    overscan: 8
  });
  const virtualRows = shouldVirtualize ? rowVirtualizer.getVirtualItems() : [];
  const paddingTop = shouldVirtualize && virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom = shouldVirtualize && virtualRows.length > 0
    ? Math.max(0, rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end)
    : 0;

  /**
   * حساب بيانات الراتب الكاملة للعامل:
   * - السجلات المحفوظة (paid أو pending) تُقرأ كما هي دون إعادة حساب تلقائي من الأرشيف.
   * - الأشهر المفتوحة غير المحفوظة تُحسب آلياً من فترات العمل (الأرشيف + العمل الحالي).
   */
  const getWorkerSalaryData = (worker: Worker) => {
    const saved = monthSalariesMap[worker.id];
    const local = localSalaries[worker.id];
    const daysCalc = calculateWorkerWorkingDays(worker.startDate, worker.endDate, selectedMonth);
    const liveSegResult = liveSegmentsByWorkerId.get(worker.id) || calculateWorkerSalarySegments(worker, selectedMonth);
    const warnings: SalarySegmentWarning[] = liveSegResult.warnings || [];
    const isLockedPaid = Boolean(saved && saved.status === 'paid');

    const computePendingDiff = (): boolean => {
      if (!saved || saved.status === 'paid') return false;
      const savedSegs = saved.segments || [];
      const liveSegs = liveSegResult.segments || [];
      if (savedSegs.length !== liveSegs.length) return true;
      if ((saved.workingDays ?? daysCalc.workingDays) !== liveSegResult.totalDays) return true;
      if (savedSegs.length > 0 && (saved.earnedBaseSalary ?? 0) !== liveSegResult.totalEarnedBase) return true;
      return savedSegs.some((seg, idx) => {
        const live = liveSegs[idx];
        if (!live) return true;
        return (
          seg.days !== live.days ||
          seg.earnedBase !== live.earnedBase ||
          seg.basicSalary !== live.basicSalary ||
          normalizeBusLocation(seg.workplace) !== normalizeBusLocation(live.workplace) ||
          seg.basicSource !== live.basicSource
        );
      });
    };

    const hasPendingRecalcDiff = computePendingDiff();

    // 1) مسودة تعديل محلية غير محفوظة بعد
    if (local && !isLockedPaid) {
      const extraHours = Number(local.extraHours ?? 0);
      const extraHoursValue = Number(local.extraHoursValue ?? 0);
      const morabata = Number(local.morabata ?? 0);
      const baseSalary = Number(local.baseSalary ?? worker.basicSalary ?? 0);
      const workingDays = typeof local.workingDays === 'number'
        ? Math.max(0, Math.min(30, Number(local.workingDays)))
        : daysCalc.workingDays;
      const status = (local.status || 'pending') as 'pending' | 'paid';
      const workLocation = local.workLocation || worker.workplace || '';
      const notes = local.notes || '';
      const segments = local.segments;

      let earnedBaseSalary: number;
      let totalSalary: number;
      let dailyRate: number;

      if (segments && segments.length > 1) {
        const multi = calculateMultiSegmentSalaryTotal(segments, extraHoursValue, morabata);
        earnedBaseSalary = typeof local.earnedBaseSalary === 'number'
          ? local.earnedBaseSalary
          : multi.totalEarnedBase;
        totalSalary = multi.totalSalary;
        dailyRate = baseSalary > 0 ? Math.round((baseSalary / 30) * 100) / 100 : 0;
      } else {
        const comp = calculateSalaryComponents(baseSalary, workingDays, extraHoursValue, morabata);
        earnedBaseSalary = comp.earnedBaseSalary;
        totalSalary = comp.totalSalary;
        dailyRate = comp.dailyRate;
      }

      return {
        workerId: worker.id,
        workerName: worker.name,
        workerNumber: worker.workerNumber,
        month: selectedMonth,
        baseSalary,
        workingDays,
        earnedBaseSalary,
        extraHours,
        extraHoursValue,
        morabata,
        totalSalary,
        dailyRate,
        daysCalc,
        segments,
        warnings,
        isLockedPaid,
        hasPendingRecalcDiff,
        status,
        workLocation,
        notes,
        isModified: true,
        isCustomDays: typeof local.workingDays === 'number' && local.workingDays !== daysCalc.workingDays
      };
    }

    // 2) سجل محفوظ (paid مقفل، أو pending لا يتغير تلقائياً)
    if (saved) {
      const baseSalary = Number(saved.baseSalary ?? worker.basicSalary ?? 0);
      const workingDays = typeof saved.workingDays === 'number'
        ? Math.max(0, Math.min(30, Number(saved.workingDays)))
        : daysCalc.workingDays;
      const extraHours = Number(saved.extraHours ?? 0);
      const extraHoursValue = Number(saved.extraHoursValue ?? 0);
      const morabata = Number(saved.morabata ?? 0);
      const savedSegments = saved.segments && saved.segments.length > 0 ? saved.segments : undefined;

      const fallbackComp = calculateSalaryComponents(baseSalary, workingDays, extraHoursValue, morabata);
      const earnedBaseSalary = typeof saved.earnedBaseSalary === 'number'
        ? saved.earnedBaseSalary
        : savedSegments && savedSegments.length > 1
        ? calculateMultiSegmentSalaryTotal(savedSegments, extraHoursValue, morabata).totalEarnedBase
        : fallbackComp.earnedBaseSalary;

      const totalSalary = typeof saved.totalSalary === 'number'
        ? saved.totalSalary
        : savedSegments && savedSegments.length > 1
        ? calculateMultiSegmentSalaryTotal(savedSegments, extraHoursValue, morabata).totalSalary
        : fallbackComp.totalSalary;

      return {
        workerId: worker.id,
        workerName: worker.name,
        workerNumber: worker.workerNumber,
        month: selectedMonth,
        baseSalary,
        workingDays,
        earnedBaseSalary,
        extraHours,
        extraHoursValue,
        morabata,
        totalSalary,
        dailyRate: fallbackComp.dailyRate,
        daysCalc,
        segments: savedSegments,
        warnings,
        isLockedPaid,
        hasPendingRecalcDiff,
        status: (saved.status || 'pending') as 'pending' | 'paid',
        workLocation: saved.workLocation || worker.workplace || '',
        notes: saved.notes || '',
        isModified: false,
        isCustomDays: typeof saved.workingDays === 'number' && saved.workingDays !== daysCalc.workingDays
      };
    }

    // 3) شهر مفتوح / غير محفوظ: احتساب تلقائي من فترات العمل (الأرشيف + العمل الحالي)
    const segResult = liveSegResult;
    const segments: SalarySegment[] | undefined =
      segResult.segments.length > 0 ? segResult.segments : undefined;

    if (segResult.segments.length > 1) {
      const lastSeg = segResult.segments[segResult.segments.length - 1];
      const baseSalary = Number(worker.basicSalary ?? lastSeg.basicSalary ?? 0);
      const workingDays = segResult.totalDays;
      const earnedBaseSalary = segResult.totalEarnedBase;
      const multiTotal = calculateMultiSegmentSalaryTotal(segResult.segments, 0, 0);

      return {
        workerId: worker.id,
        workerName: worker.name,
        workerNumber: worker.workerNumber,
        month: selectedMonth,
        baseSalary,
        workingDays,
        earnedBaseSalary,
        extraHours: 0,
        extraHoursValue: 0,
        morabata: 0,
        totalSalary: multiTotal.totalSalary,
        dailyRate: baseSalary > 0 ? Math.round((baseSalary / 30) * 100) / 100 : 0,
        daysCalc,
        segments,
        warnings,
        isLockedPaid: false,
        hasPendingRecalcDiff: false,
        status: 'pending' as const,
        workLocation: lastSeg.workplace || worker.workplace || '',
        notes: '',
        isModified: false,
        isCustomDays: false
      };
    }

    if (segResult.segments.length === 1) {
      const onlySeg = segResult.segments[0];
      const baseSalary = onlySeg.basicSalary;
      const workingDays = onlySeg.days;
      const comp = calculateSalaryComponents(baseSalary, workingDays, 0, 0);

      return {
        workerId: worker.id,
        workerName: worker.name,
        workerNumber: worker.workerNumber,
        month: selectedMonth,
        baseSalary,
        workingDays,
        earnedBaseSalary: comp.earnedBaseSalary,
        extraHours: 0,
        extraHoursValue: 0,
        morabata: 0,
        totalSalary: comp.totalSalary,
        dailyRate: comp.dailyRate,
        daysCalc,
        segments,
        warnings,
        isLockedPaid: false,
        hasPendingRecalcDiff: false,
        status: 'pending' as const,
        workLocation: onlySeg.workplace || worker.workplace || '',
        notes: '',
        isModified: false,
        isCustomDays: false
      };
    }

    const baseSalary = Number(worker.basicSalary ?? 0);
    const workingDays = daysCalc.workingDays;
    const comp = calculateSalaryComponents(baseSalary, workingDays, 0, 0);

    return {
      workerId: worker.id,
      workerName: worker.name,
      workerNumber: worker.workerNumber,
      month: selectedMonth,
      baseSalary,
      workingDays,
      earnedBaseSalary: comp.earnedBaseSalary,
      extraHours: 0,
      extraHoursValue: 0,
      morabata: 0,
      totalSalary: comp.totalSalary,
      dailyRate: comp.dailyRate,
      daysCalc,
      segments: undefined,
      warnings,
      isLockedPaid: false,
      hasPendingRecalcDiff: false,
      status: 'pending' as const,
      workLocation: worker.workplace || '',
      notes: '',
      isModified: false,
      isCustomDays: false
    };
  };

  const handleInputChange = (workerId: string, field: keyof SalaryRecord, value: any) => {
    if (monthSalariesMap[workerId]?.status === 'paid') return;
    setLocalSalaries(prev => {
      const worker = workers.find(w => w.id === workerId);
      const defaultBase = worker?.basicSalary ?? 0;
      const defaultWorkplace = worker?.workplace || '';
      const computed = worker ? getWorkerSalaryData(worker) : null;

      const current: Partial<SalaryRecord> = prev[workerId] || monthSalariesMap[workerId] || {
        workerId,
        month: selectedMonth,
        baseSalary: computed?.baseSalary ?? defaultBase,
        workingDays: computed?.workingDays ?? 30,
        earnedBaseSalary: computed?.earnedBaseSalary ?? defaultBase,
        extraHours: computed?.extraHours ?? 0,
        extraHoursValue: computed?.extraHoursValue ?? 0,
        morabata: computed?.morabata ?? 0,
        totalSalary: computed?.totalSalary ?? defaultBase,
        workLocation: computed?.workLocation ?? defaultWorkplace,
        ...(computed?.segments && computed.segments.length > 0 ? { segments: computed.segments } : {}),
        status: 'pending',
        notes: ''
      };
      
      const updated: Partial<SalaryRecord> = { ...current, [field]: value };
      
      // إعادة احتساب الراتب المستحق والمجموع عند تغيير أي مدخل مالي أو عدد الأيام
      if (['baseSalary', 'workingDays', 'extraHoursValue', 'morabata'].includes(field as string)) {
        const extraVal = Number(updated.extraHoursValue || 0);
        const morab = Number(updated.morabata || 0);

        if ((field === 'extraHoursValue' || field === 'morabata') && updated.segments && updated.segments.length > 1) {
          const multi = calculateMultiSegmentSalaryTotal(updated.segments, extraVal, morab);
          updated.earnedBaseSalary = multi.totalEarnedBase;
          updated.totalSalary = multi.totalSalary;
        } else {
          const base = Number(updated.baseSalary ?? defaultBase);
          const days = typeof updated.workingDays === 'number' ? Number(updated.workingDays) : (computed?.workingDays ?? 30);
          const comp = calculateSalaryComponents(base, days, extraVal, morab);
          updated.earnedBaseSalary = comp.earnedBaseSalary;
          updated.totalSalary = comp.totalSalary;
          if (field === 'baseSalary' || field === 'workingDays') {
            delete updated.segments;
          }
        }
      }
      
      return { ...prev, [workerId]: updated };
    });
  };

  const handleResetDays = (workerId: string) => {
    const worker = workers.find(w => w.id === workerId);
    if (!worker) return;
    const daysCalc = calculateWorkerWorkingDays(worker.startDate, worker.endDate, selectedMonth);
    handleInputChange(workerId, 'workingDays', daysCalc.workingDays);
  };

  const handleRecalculateSegments = (worker: Worker) => {
    const saved = monthSalariesMap[worker.id];
    if (!saved || saved.status === 'paid') {
      setConfirmRecalcWorkerId(null);
      return;
    }

    const segResult = calculateWorkerSalarySegments(worker, selectedMonth);
    const extraHoursValue = Number(saved.extraHoursValue ?? 0);
    const morabata = Number(saved.morabata ?? 0);

    let baseSalary = Number(worker.basicSalary ?? saved.baseSalary ?? 0);
    let workingDays = 0;
    let earnedBaseSalary = 0;
    let totalSalary = 0;
    let workLocation = worker.workplace || saved.workLocation || '';

    if (segResult.segments.length > 1) {
      const lastSeg = segResult.segments[segResult.segments.length - 1];
      baseSalary = Number(worker.basicSalary ?? lastSeg.basicSalary ?? 0);
      workingDays = segResult.totalDays;
      earnedBaseSalary = segResult.totalEarnedBase;
      totalSalary = calculateMultiSegmentSalaryTotal(segResult.segments, extraHoursValue, morabata).totalSalary;
      workLocation = lastSeg.workplace || worker.workplace || '';
    } else if (segResult.segments.length === 1) {
      const onlySeg = segResult.segments[0];
      baseSalary = onlySeg.basicSalary;
      workingDays = onlySeg.days;
      const comp = calculateSalaryComponents(baseSalary, workingDays, extraHoursValue, morabata);
      earnedBaseSalary = comp.earnedBaseSalary;
      totalSalary = comp.totalSalary;
      workLocation = onlySeg.workplace || worker.workplace || '';
    } else {
      const comp = calculateSalaryComponents(baseSalary, 0, extraHoursValue, morabata);
      earnedBaseSalary = comp.earnedBaseSalary;
      totalSalary = comp.totalSalary;
    }

    onUpdateSalary(saved.id, {
      baseSalary,
      workingDays,
      earnedBaseSalary,
      totalSalary,
      workLocation,
      segments: segResult.segments,
      updatedAt: new Date()
    });

    setLocalSalaries(prev => {
      if (!prev[worker.id]) return prev;
      const next = { ...prev };
      delete next[worker.id];
      return next;
    });
    setConfirmRecalcWorkerId(null);
  };

  const handleSave = async (worker: Worker) => {
    const salaryData = getWorkerSalaryData(worker);
    const existing = monthSalariesMap[worker.id];
    if (existing?.status === 'paid') return;

    setSavingWorkerId(worker.id);
    try {
      if (existing) {
        const previousSnapshot: Partial<SalaryRecord> = {
          baseSalary: existing.baseSalary,
          workingDays: existing.workingDays,
          earnedBaseSalary: existing.earnedBaseSalary,
          extraHours: existing.extraHours,
          extraHoursValue: existing.extraHoursValue,
          morabata: existing.morabata,
          totalSalary: existing.totalSalary,
          workLocation: existing.workLocation,
          ...(existing.segments && existing.segments.length > 0 ? { segments: existing.segments } : {}),
          status: existing.status,
          notes: existing.notes
        };

        const updates: Partial<SalaryRecord> = {
          baseSalary: salaryData.baseSalary,
          workingDays: salaryData.workingDays,
          earnedBaseSalary: salaryData.earnedBaseSalary,
          extraHours: salaryData.extraHours,
          extraHoursValue: salaryData.extraHoursValue,
          morabata: salaryData.morabata,
          totalSalary: salaryData.totalSalary,
          workLocation: salaryData.workLocation,
          ...(salaryData.segments && salaryData.segments.length > 0 ? { segments: salaryData.segments } : {}),
          status: salaryData.status,
          notes: salaryData.notes,
          updatedAt: new Date()
        };

        await Promise.resolve(onUpdateSalary(existing.id, updates));
        setLocalSalaries(prev => {
          const next = { ...prev };
          delete next[worker.id];
          return next;
        });

        showToast({
          message: 'تم حفظ التغيير',
          durationMs: 8000,
          undoLabel: 'تراجع',
          onUndo: async () => {
            await Promise.resolve(onUpdateSalary(existing.id, { ...previousSnapshot, updatedAt: new Date() }));
          }
        });
      } else {
        const dataToSave: Omit<SalaryRecord, 'id'> = {
          workerId: worker.id,
          workerName: worker.name,
          workerNumber: worker.workerNumber,
          month: selectedMonth,
          baseSalary: salaryData.baseSalary,
          workingDays: salaryData.workingDays,
          earnedBaseSalary: salaryData.earnedBaseSalary,
          extraHours: salaryData.extraHours,
          extraHoursValue: salaryData.extraHoursValue,
          morabata: salaryData.morabata,
          totalSalary: salaryData.totalSalary,
          workLocation: salaryData.workLocation,
          ...(salaryData.segments && salaryData.segments.length > 0 ? { segments: salaryData.segments } : {}),
          status: salaryData.status,
          notes: salaryData.notes,
          createdAt: new Date(),
          updatedAt: new Date()
        };

        const createdId = await Promise.resolve(onSaveSalary(dataToSave));
        setLocalSalaries(prev => {
          const next = { ...prev };
          delete next[worker.id];
          return next;
        });

        showToast({
          message: 'تم حفظ التغيير',
          durationMs: 8000,
          ...(createdId && onDeleteSalary
            ? {
                undoLabel: 'تراجع',
                onUndo: async () => {
                  await Promise.resolve(onDeleteSalary(createdId));
                }
              }
            : {})
        });
      }
    } catch {
      showToast({
        message: 'تعذّر حفظ التغيير، حاول مرة أخرى',
        variant: 'error'
      });
    } finally {
      setSavingWorkerId(prev => (prev === worker.id ? null : prev));
    }
  };

  const handleSaveAll = async () => {
    const dirtyIds = Object.keys(localSalaries);
    for (const workerId of dirtyIds) {
      const worker = workers.find(w => w.id === workerId);
      if (worker) {
        await handleSave(worker);
      }
    }
  };

  const selectedDisplayedWorkers = useMemo(() => {
    return filteredWorkers.filter(w => selectedWorkerIds.has(w.id));
  }, [filteredWorkers, selectedWorkerIds]);

  const selectedDisplayedTotal = useMemo(() => {
    return selectedDisplayedWorkers.reduce((sum, w) => sum + getWorkerSalaryData(w).totalSalary, 0);
  }, [selectedDisplayedWorkers, monthSalariesMap, localSalaries, selectedMonth, liveSegmentsByWorkerId]);

  const allDisplayedSelected = useMemo(() => {
    return filteredWorkers.length > 0 && filteredWorkers.every(w => selectedWorkerIds.has(w.id));
  }, [filteredWorkers, selectedWorkerIds]);

  const toggleSelectWorker = (workerId: string) => {
    setSelectedWorkerIds(prev => {
      const next = new Set(prev);
      if (next.has(workerId)) next.delete(workerId);
      else next.add(workerId);
      return next;
    });
  };

  const toggleSelectAllDisplayed = () => {
    setSelectedWorkerIds(prev =>
      toggleSelectAllDisplayedIds(prev, filteredWorkers.map(w => w.id))
    );
  };

  const buildPlanFromSelection = (nextStatus: 'paid' | 'pending'): BulkStatusPlanResult => {
    const items: BulkStatusPlanItem[] = selectedDisplayedWorkers.map(worker => {
      const d = getWorkerSalaryData(worker);
      const saved = monthSalariesMap[worker.id];
      return {
        workerId: worker.id,
        workerName: worker.name,
        totalSalary: d.totalSalary,
        existingId: saved?.id,
        previousStatus: (saved?.status || d.status || 'pending') as 'pending' | 'paid',
        isLockedPaid: Boolean(saved && saved.status === 'paid'),
        ...(!saved
          ? {
              createPayload: {
                workerId: worker.id,
                workerName: worker.name,
                workerNumber: worker.workerNumber,
                month: selectedMonth,
                baseSalary: d.baseSalary,
                workingDays: d.workingDays,
                earnedBaseSalary: d.earnedBaseSalary,
                extraHours: d.extraHours,
                extraHoursValue: d.extraHoursValue,
                morabata: d.morabata,
                totalSalary: d.totalSalary,
                workLocation: d.workLocation,
                ...(d.segments && d.segments.length > 0 ? { segments: d.segments } : {}),
                status: nextStatus,
                notes: d.notes || ''
              }
            }
          : {})
      };
    });
    return buildBulkStatusPlan(items, nextStatus);
  };

  const commitBulkStatusPlan = async (plan: BulkStatusPlanResult, nextStatus: 'paid' | 'pending') => {
    if (plan.eligibleTargets.length === 0) return;
    setIsBulkCommitting(true);
    try {
      let undoTargets: BulkSalaryStatusUndoTarget[] = [];
      if (onBulkSalaryStatus) {
        undoTargets = await onBulkSalaryStatus(plan.eligibleTargets, nextStatus);
      } else {
        for (const target of plan.eligibleTargets) {
          if (target.existingId) {
            await Promise.resolve(onUpdateSalary(target.existingId, { status: nextStatus, updatedAt: new Date() }));
            undoTargets.push({ id: target.existingId, existed: true, previousStatus: target.previousStatus || 'pending' });
          } else if (target.createPayload) {
            const newId = await Promise.resolve(onSaveSalary({ ...target.createPayload, status: nextStatus }));
            if (typeof newId === 'string') {
              undoTargets.push({ id: newId, existed: false });
            }
          }
        }
      }

      const affectedIds = new Set(plan.eligibleTargets.map(t => t.workerId));
      setLocalSalaries(prev => {
        const next = { ...prev };
        affectedIds.forEach(id => { delete next[id]; });
        return next;
      });
      setSelectedWorkerIds(new Set());
      setBulkPayConfirmPlan(null);

      showToast({
        message: nextStatus === 'paid' ? 'تم تسجيل الصرف' : 'تم تحديث الحالة إلى قيد الانتظار',
        durationMs: 5 * 60 * 1000,
        ...(undoTargets.length > 0 && onUndoBulkSalaryStatus
          ? {
              undoLabel: 'تراجع',
              onUndo: async () => {
                await onUndoBulkSalaryStatus(undoTargets);
              }
            }
          : {})
      });
    } catch {
      showToast({
        message: 'فشلت عملية التحديث الجماعي — لم يتغير أي سجل',
        variant: 'error',
        durationMs: 6000
      });
    } finally {
      setIsBulkCommitting(false);
    }
  };

  const handleBulkPaidClick = () => {
    const plan = buildPlanFromSelection('paid');
    if (plan.blockedReason) {
      showToast({
        message: plan.blockedReason,
        variant: 'error',
        durationMs: 6000
      });
      return;
    }
    setBulkPayConfirmPlan(plan);
  };

  const handleBulkPendingClick = async () => {
    const plan = buildPlanFromSelection('pending');
    if (plan.blockedReason) {
      showToast({
        message: plan.blockedReason,
        variant: 'error',
        durationMs: 6000
      });
      return;
    }
    await commitBulkStatusPlan(plan, 'pending');
  };

  const workplaceStats = useMemo(() => {
    const items = filteredWorkers.map(w => {
      const salaryData = getWorkerSalaryData(w);
      return {
        workerWorkplace: w.workplace,
        workLocation: salaryData.workLocation,
        totalSalary: salaryData.totalSalary,
        segments: salaryData.segments
      };
    });
    return computeWorkplaceStats(items);
  }, [filteredWorkers, monthSalariesMap, localSalaries, selectedMonth, liveSegmentsByWorkerId]);

  const stats = useMemo(() => {
    let total = 0;
    let totalExtra = 0;
    let totalMorabata = 0;
    let totalBaseEarned = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let paidAmount = 0;
    let pendingAmount = 0;

    filteredWorkers.forEach(worker => {
      const data = getWorkerSalaryData(worker);
      total += data.totalSalary;
      totalExtra += data.extraHoursValue;
      totalMorabata += data.morabata;
      totalBaseEarned += data.earnedBaseSalary;
      if (data.status === 'paid') {
        paidCount++;
        paidAmount += data.totalSalary;
      } else {
        pendingCount++;
        pendingAmount += data.totalSalary;
      }
    });

    return {
      total,
      totalExtra,
      totalMorabata,
      totalBaseEarned,
      paidCount,
      pendingCount,
      paidAmount,
      pendingAmount
    };
  }, [filteredWorkers, monthSalariesMap, localSalaries, selectedMonth, liveSegmentsByWorkerId]);

  const monthStatusBadge = useMemo(() => {
    const now = new Date();
    const currentMonthIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const totalCount = baseFilteredWorkers.length;
    const paidInMonthCount = baseFilteredWorkers.filter(w => getWorkerSalaryData(w).status === 'paid').length;
    if (totalCount > 0 && paidInMonthCount === totalCount) {
      return { label: 'مكتمل الصرف', variant: 'paid' as const };
    }
    if (selectedMonth === currentMonthIso) {
      return { label: 'تقديري', variant: 'estimated' as const };
    }
    return null;
  }, [baseFilteredWorkers, monthSalariesMap, localSalaries, selectedMonth, liveSegmentsByWorkerId]);

  const driverLookups = useMemo(() => {
    const byIdNum = new Map<string, CompanyDriver>();
    const bySerial = new Map<string, CompanyDriver>();
    const byName = new Map<string, CompanyDriver>();

    companyDrivers.forEach(d => {
      const iqama = (d.iqamaNumber || '').trim();
      const border = (d.borderNumber || '').trim();
      const serial = d.serialNumber ? String(d.serialNumber).trim() : '';
      const name = (d.fullName || '').trim().replace(/\s+/g, ' ');
      if (iqama && !byIdNum.has(iqama)) byIdNum.set(iqama, d);
      if (border && !byIdNum.has(border)) byIdNum.set(border, d);
      if (serial && !bySerial.has(serial)) bySerial.set(serial, d);
      if (name && !byName.has(name)) byName.set(name, d);
    });

    return { byIdNum, bySerial, byName };
  }, [companyDrivers]);

  const appliedFiltersLabel = useMemo(() => {
    return formatAppliedSalaryFilters({
      search: debouncedSearch,
      companyFilter,
      locationFilter,
      statusFilter,
      onlyZeroBaseFilter
    });
  }, [debouncedSearch, companyFilter, locationFilter, statusFilter, onlyZeroBaseFilter]);

  const getSalaryRecordsForExport = (scope: SalaryExportScope): SalaryRecord[] => {
    const targetWorkers = scope === 'all' ? allMonthWorkers : filteredWorkers;

    return targetWorkers.map(worker => {
      const d = getWorkerSalaryData(worker);
      const workerIqama = (worker.iqamaNumber || '').trim();
      const workerNational = (worker.nationalId || '').trim();
      const workerSerial = (worker.fleetSerialNumber || '').trim();
      const workerName = (worker.name || '').trim().replace(/\s+/g, ' ');

      const matchedDriver =
        (workerIqama ? driverLookups.byIdNum.get(workerIqama) : undefined) ||
        (workerNational ? driverLookups.byIdNum.get(workerNational) : undefined) ||
        (workerSerial ? driverLookups.bySerial.get(workerSerial) : undefined) ||
        (workerName ? driverLookups.byName.get(workerName) : undefined);

      const resolvedIqama = workerIqama || (matchedDriver?.iqamaNumber || '').trim();
      const resolvedBorder = ((worker as any).borderNumber || matchedDriver?.borderNumber || '').trim();
      const resolvedNationality = (
        (worker as any).nationality ||
        matchedDriver?.nationality ||
        (workerNational && !workerIqama ? 'السعودية' : '')
      ).trim();

      return {
        workerId: d.workerId,
        workerName: d.workerName,
        workerNumber: d.workerNumber,
        iqamaNumber: resolvedIqama,
        borderNumber: resolvedBorder,
        nationalId: workerNational,
        nationality: resolvedNationality,
        month: d.month,
        baseSalary: d.baseSalary,
        workingDays: d.workingDays,
        earnedBaseSalary: d.earnedBaseSalary,
        extraHours: d.extraHours,
        extraHoursValue: d.extraHoursValue,
        morabata: d.morabata,
        totalSalary: d.totalSalary,
        status: d.status,
        notes: ensureZeroBaseExportNote(d.notes, d.baseSalary),
        workLocation: d.workLocation,
        ...(d.segments && d.segments.length > 0 ? { segments: d.segments } : {})
      } as SalaryRecord;
    });
  };

  const handleExportExcelScope = (scope: SalaryExportScope) => {
    setIsExportMenuOpen(false);
    const records = getSalaryRecordsForExport(scope);
    onExportExcel(records, {
      scope,
      month: selectedMonth,
      filtersLabel: scope === 'all' ? 'بلا فلاتر' : appliedFiltersLabel,
      exportedAt: new Date()
    });
  };

  const handleExportPdfScope = (scope: SalaryExportScope) => {
    setIsExportMenuOpen(false);
    const now = new Date();
    const records = getSalaryRecordsForExport(scope);
    const repTotal = records.reduce((sum, s) => sum + (s.totalSalary || 0), 0);
    const repExtra = records.reduce((sum, s) => sum + (s.extraHoursValue || 0), 0);
    const repMorabata = records.reduce((sum, s) => sum + (s.morabata || 0), 0);
    const repBaseEarned = records.reduce((sum, s) => sum + (s.earnedBaseSalary ?? s.baseSalary ?? 0), 0);
    const zeroBaseCount = records.filter(s => !(Number(s.baseSalary) > 0)).length;
    const scopeLabel = scope === 'all' ? 'الكل' : 'المعروض';
    const scopeDesc = scope === 'all' ? 'كل عمال الشهر' : 'المعروض حسب الفلاتر';
    const filtersText = scope === 'all' ? 'بلا فلاتر' : appliedFiltersLabel;

    onGeneratePDF({
      title: `كشف رواتب تفصيلي - شهر ${selectedMonth} (${scopeDesc})`,
      subtitle: `تاريخ ووقت التصدير: ${formatExportDateTimeForTitle(now)} | عدد العمال: ${records.length} | الفلاتر: ${filtersText} | عمال بأساسي 0: ${zeroBaseCount}`,
      fileName: `كشف_الرواتب_${selectedMonth}_${scopeLabel}_${formatExportDateForFile(now)}.pdf`,
      salaries: records,
      stats: {
        'إجمالي الرواتب المستحقة': repTotal.toLocaleString('en-US') + ' ريال',
        'الراتب الأساسي المستحق': repBaseEarned.toLocaleString('en-US') + ' ريال',
        'العمل الإضافي': repExtra.toLocaleString('en-US') + ' ريال',
        'بدل المرابطة': repMorabata.toLocaleString('en-US') + ' ريال',
        'عدد الموظفين': records.length
      }
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-text-main flex items-center gap-2">
            <CircleDollarSign className="w-7 h-7 text-primary" />
            إدارة سلم الرواتب والأجور
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-text-muted text-xs font-bold">
              احتساب رواتب السائقين آلياً وفق أيام العمل وبداية الخدمة والعمل الإضافي والمرابطة
            </p>
            <button
              type="button"
              onClick={() => setShowRuleModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-xs font-black transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>كيف تُحسب؟</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* فلترة السنة والشهر */}
          <div className="flex items-center gap-2 bg-slate-50 border border-border/80 p-1.5 rounded-xl">
            <div className="flex items-center gap-1.5" dir="rtl">
              <span className="text-xs font-black text-text-muted">السنة:</span>
              <select 
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                dir="ltr"
                className="bg-surface border border-border/60 rounded-lg px-2.5 py-1 text-xs font-mono font-black text-primary outline-none focus:border-primary cursor-pointer"
              >
                {years.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
            <div className="w-px h-4 bg-border/60" />
            <div className="flex items-center gap-1.5" dir="rtl">
              <span className="text-xs font-black text-text-muted">الشهر:</span>
              <select 
                value={selectedMonthNum}
                onChange={(e) => setSelectedMonthNum(e.target.value)}
                className="bg-surface border border-border/60 rounded-lg px-2.5 py-1 text-xs font-black text-primary outline-none focus:border-primary cursor-pointer"
              >
                {months.map(m => (
                  <option key={m.value} value={m.value}>{m.name}</option>
                ))}
              </select>
            </div>
            {monthStatusBadge && (
              <>
                <div className="w-px h-4 bg-border/60" />
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-black border ${
                    monthStatusBadge.variant === 'paid'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-sky-50 text-sky-800 border-sky-200'
                  }`}
                >
                  {monthStatusBadge.label}
                </span>
              </>
            )}
          </div>

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setIsExportMenuOpen(prev => !prev)}
              className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl text-sm font-black hover:bg-secondary transition-all shadow-md cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>تصدير</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${isExportMenuOpen ? 'rotate-180' : ''}`} />
            </button>
            {isExportMenuOpen && (
              <div className="absolute left-0 mt-2 w-72 bg-surface border border-border rounded-xl shadow-xl z-40 overflow-hidden py-1.5">
                <div className="px-3 py-1 text-[10px] font-black text-text-muted">تصدير ملف Excel</div>
                <button
                  type="button"
                  onClick={() => handleExportExcelScope('filtered')}
                  className="w-full px-4 py-2.5 text-right text-xs font-black text-text-main hover:bg-emerald-50 hover:text-emerald-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>تصدير المعروض (حسب الفلاتر)</span>
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">{filteredWorkers.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportExcelScope('all')}
                  className="w-full px-4 py-2.5 text-right text-xs font-black text-text-main hover:bg-emerald-50 hover:text-emerald-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>تصدير كل عمال الشهر</span>
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">{allMonthWorkers.length}</span>
                </button>
                <div className="h-px bg-border/60 my-1.5 mx-2" />
                <div className="px-3 py-1 text-[10px] font-black text-text-muted">تقرير PDF</div>
                <button
                  type="button"
                  onClick={() => handleExportPdfScope('filtered')}
                  className="w-full px-4 py-2.5 text-right text-xs font-black text-text-main hover:bg-rose-50 hover:text-rose-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>طباعة المعروض (حسب الفلاتر)</span>
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">{filteredWorkers.length}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdfScope('all')}
                  className="w-full px-4 py-2.5 text-right text-xs font-black text-text-main hover:bg-rose-50 hover:text-rose-800 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-rose-700 shrink-0" />
                    <span>طباعة كل عمال الشهر</span>
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">{allMonthWorkers.length}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stats Grid (smart merge when total === totalBaseEarned) */}
      {(() => {
        const isTotalEqualBase = stats.total === stats.totalBaseEarned;
        const totalInView = stats.paidCount + stats.pendingCount;
        const paidPercent = totalInView > 0 ? Math.round((stats.paidCount / totalInView) * 100) : 0;

        return (
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${isTotalEqualBase ? 'lg:grid-cols-3' : 'lg:grid-cols-4'} gap-4`}>
            <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black text-text-muted">
                  {isTotalEqualBase ? 'إجمالي الرواتب (مطابق للأساسي المستحق)' : 'إجمالي الرواتب المستحقة'}
                </span>
                <Coins className="w-5 h-5 text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-text-main font-mono">
                {stats.total.toLocaleString('en-US')} <span className="text-xs font-sans">ريال</span>
              </div>
              <div className="text-xs font-bold text-emerald-600 mt-1 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>
                  {isTotalEqualBase
                    ? `أساسي مستحق كامل لشهر ${selectedMonth} (دون إضافي أو مرابطة)`
                    : `صافي مستحق لشهر ${selectedMonth}`}
                </span>
              </div>
            </div>

            {!isTotalEqualBase && (
              <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-black text-text-muted">الراتب الأساسي المستحق</span>
                  <Briefcase className="w-5 h-5 text-indigo-500" />
                </div>
                <div className="text-2xl font-black text-text-main font-mono">
                  {stats.totalBaseEarned.toLocaleString('en-US')} <span className="text-xs font-sans">ريال</span>
                </div>
                <div className="text-xs font-bold text-text-muted mt-1">
                  محسوب حسب أيام العمل الفعلية
                </div>
              </div>
            )}

            <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-black text-text-muted">الإضافي والمرابطة</span>
                <div className="flex items-center gap-1">
                  <Clock className="w-4 h-4 text-amber-500" />
                  <ShieldPlus className="w-4 h-4 text-blue-500" />
                </div>
              </div>
              <div className="text-2xl font-black text-text-main font-mono">
                {(stats.totalExtra + stats.totalMorabata).toLocaleString('en-US')} <span className="text-xs font-sans">ريال</span>
              </div>
              <div className="text-xs font-bold text-text-muted mt-1 flex items-center gap-2">
                <span>إضافي: {stats.totalExtra.toLocaleString('en-US')}</span>
                <span>•</span>
                <span>مرابطة: {stats.totalMorabata.toLocaleString('en-US')}</span>
              </div>
            </div>

            <div className="bg-surface p-5 rounded-2xl border border-border shadow-sm space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-text-muted">حالة الدفع</span>
                <span className="text-xs font-black text-primary font-mono">
                  صُرف {stats.paidCount} من {totalInView} ({paidPercent}%)
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${paidPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-700">
                  المصروف: <span className="font-mono font-black">{stats.paidAmount.toLocaleString('en-US')}</span> ر.س
                </span>
                <span className="text-amber-700">
                  المتبقي: <span className="font-mono font-black">{stats.pendingAmount.toLocaleString('en-US')}</span> ر.س
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: قاعدة احتساب الراتب وتجزئة الانتقال */}
      {showRuleModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowRuleModal(false)}
        >
          <div
            className="bg-surface border border-border rounded-2xl shadow-2xl max-w-2xl w-full p-5 space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-black text-text-main text-base">كيف تُحسب الرواتب؟</h4>
                  <p className="text-xs text-text-muted font-bold">قواعد الاحتساب وتجزئة فترات الانتقال وجبر الفواصل</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRuleModal(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 bg-blue-100 text-blue-900 font-black text-xs rounded-lg">
                الشهر القياسي = 30 يوماً
              </span>
              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-900 font-black text-xs rounded-lg">
                جبر الفواصل للأعلى لأقرب 5 ر.س (مثلاً 1213.33 ← 1215)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-text-main leading-relaxed">
              <div className="bg-slate-50 p-3 rounded-xl border border-border">
                <strong className="block text-primary mb-1">1. بداية ونهاية العمل:</strong>
                إذا بدأ العامل خلال الشهر يُحسب من تاريخ مباشرته حتى يوم 30 (أو تاريخ النهاية إن وُجد في نفس الشهر). وإذا بدأ قبل الشهر يُحسب من اليوم 1.
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-border">
                <strong className="block text-primary mb-1">2. الانتقال بين المواقع خلال الشهر:</strong>
                تُحسب لكل فترة في موقعها المستحق الأساسي عن أيامها فقط <span className="font-mono">(الأساسي ÷ 30 × أيام الفترة)</span> مع جبر كل فترة لأقرب 5 ر.س.
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-border md:col-span-2">
                <strong className="block text-primary mb-1">3. الإضافي والمرابطة والمجموع النهائي:</strong>
                يُضاف الإضافي والمرابطة <span className="font-black">مرة واحدة على الموقع الحالي</span>، ويكون:
                <span className="block font-black text-emerald-800 mt-1">
                  المجموع = مجموع المستحق الأساسي للفترات + الإضافي + المرابطة (مع الجبر للأعلى لأقرب 5 ر.س)
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowRuleModal(false)}
                className="px-4 py-2 bg-primary text-white rounded-xl text-xs font-black hover:bg-secondary transition-colors cursor-pointer"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List Section */}
      <div className="bg-surface rounded-2xl border border-border shadow-sm overflow-hidden">
        <div className="p-4 border-b border-border bg-slate-50/50 flex flex-col md:flex-row gap-4 items-center justify-between">
           <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto flex-1">
              <div className="relative flex-1 md:max-w-xs">
                 <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4" />
                 <input 
                   type="text" 
                   placeholder="بحث باسم العامل أو الرقم الوظيفي..."
                   value={search}
                   onChange={(e) => setSearch(e.target.value)}
                   className="w-full pr-10 pl-4 py-2 text-sm bg-background border border-border rounded-xl outline-none focus:border-primary transition-all font-black"
                 />
              </div>
              
              <div className="relative w-full md:w-64">
                 <Building className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4 shadow-sm" />
                 <select
                   value={companyFilter}
                   onChange={(e) => setCompanyFilter(e.target.value)}
                   className="w-full pr-10 pl-4 py-2 text-sm bg-background border border-border rounded-xl outline-none focus:border-primary appearance-none cursor-pointer font-black text-text-main"
                 >
                   <option value="all">جميع شركات الاستقدام</option>
                   {companies.map(company => (
                     <option key={company} value={company}>{company}</option>
                   ))}
                 </select>
              </div>

              <div className="relative w-full md:w-56">
                 <MapPin className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4" />
                 <select
                   value={locationFilter}
                   onChange={(e) => setLocationFilter(e.target.value)}
                   className="w-full pr-10 pl-4 py-2 text-sm bg-background border border-border rounded-xl outline-none focus:border-primary appearance-none cursor-pointer font-black text-text-main"
                 >
                   <option value="all">جميع مواقع العمل</option>
                   {locations.map(loc => (
                     <option key={loc} value={loc}>{loc}</option>
                   ))}
                 </select>
              </div>

              <div className="relative w-full md:w-48">
                 <Filter className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4" />
                 <select
                   value={statusFilter}
                   onChange={(e) => setStatusFilter(e.target.value as any)}
                   className="w-full pr-10 pl-4 py-2 text-sm bg-background border border-border rounded-xl outline-none focus:border-primary appearance-none cursor-pointer font-black text-text-main"
                 >
                   <option value="all">جميع الحالات</option>
                   <option value="paid">تم الصرف (تم الدفع)</option>
                   <option value="pending">قيد الانتظار</option>
                 </select>
              </div>
           </div>
           
           <div className="flex items-center gap-2">
              <span className="text-[11px] font-black text-text-muted px-2.5 py-1 bg-background rounded-lg border border-border">
                عرض {filteredWorkers.length} سائق / عامل
              </span>
           </div>
        </div>

        {/* Workplace Breakdown Badges */}
        {workplaceStats.length > 0 && (
          <div className="p-3 bg-slate-100/60 dark:bg-slate-800/50 border-b border-border flex flex-wrap items-center gap-2">
             <span className="text-[13px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0">
               <Briefcase className="w-4 h-4 text-primary" /> توزيع الرواتب حسب موقع العمل:
             </span>
             <div className="flex flex-wrap items-center gap-2">
               {workplaceStats.map(stat => {
                 const hasZeroBase = zeroBaseLocationsSet.has(stat.location);
                 return (
                   <div
                     key={stat.location}
                     title={hasZeroBase ? 'يوجد عامل واحد على الأقل براتب أساسي 0 في هذا الموقع' : undefined}
                     className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[13px] shadow-2xs shrink-0 border ${
                       hasZeroBase
                         ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                         : 'bg-surface border-border/80'
                     }`}
                   >
                     <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                     <span className="font-black text-text-main">{stat.location}:</span>
                     <span className="font-mono font-bold text-primary tabular-nums" dir="ltr">{stat.total.toLocaleString('en-US')}</span>
                     <span className="font-bold text-primary">ريال</span>
                     <span className="text-[13px] text-slate-600 dark:text-slate-300">({stat.count} سائق)</span>
                     {hasZeroBase && (
                       <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                     )}
                   </div>
                 );
               })}
             </div>
          </div>
        )}

        {/* Zero Basic Salary Warning Banner */}
        {zeroBaseWorkers.length > 0 && (
          <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-black text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>يوجد {zeroBaseWorkers.length} عمال براتب أساسي 0 — يرجى مراجعتهم قبل الصرف</span>
            </div>
            <button
              type="button"
              onClick={() => setOnlyZeroBaseFilter(prev => !prev)}
              className={`px-3 py-1 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                onlyZeroBaseFilter
                  ? 'bg-amber-700 text-white border-amber-700 hover:bg-amber-800'
                  : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              {onlyZeroBaseFilter ? 'عرض الكل' : 'عرض'}
            </button>
          </div>
        )}

        {/* Bulk Selection Action Bar */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-border flex flex-wrap items-center justify-between gap-3 text-xs">
           {selectedDisplayedWorkers.length > 0 ? (
             <div className="flex flex-wrap items-center gap-2.5">
               <span className="px-3 py-1 rounded-lg bg-indigo-100 text-indigo-950 border border-indigo-200 font-black">
                 تم تحديد {selectedDisplayedWorkers.length} · المجموع {selectedDisplayedTotal.toLocaleString('en-US')} ريال
               </span>
               <button
                 type="button"
                 disabled={isBulkCommitting}
                 onClick={handleBulkPaidClick}
                 className="px-3 py-1.5 bg-emerald-600 text-white border border-emerald-700 rounded-lg hover:bg-emerald-700 font-black transition-all flex items-center gap-1.5 text-xs cursor-pointer disabled:opacity-50"
               >
                 <CheckCircle2 className="w-3.5 h-3.5" />
                 <span>تم الصرف</span>
               </button>
               <button
                 type="button"
                 disabled={isBulkCommitting}
                 onClick={handleBulkPendingClick}
                 className="px-3 py-1.5 bg-amber-50 text-amber-800 border border-amber-300 rounded-lg hover:bg-amber-100 font-black transition-all flex items-center gap-1.5 text-xs cursor-pointer disabled:opacity-50"
               >
                 <Clock className="w-3.5 h-3.5" />
                 <span>قيد الانتظار</span>
               </button>
               <button
                 type="button"
                 onClick={() => setSelectedWorkerIds(new Set())}
                 className="px-2.5 py-1 text-text-muted hover:text-text-main font-bold cursor-pointer text-xs"
               >
                 إلغاء التحديد
               </button>
             </div>
           ) : (
             <div className="flex items-center gap-2 text-xs text-text-muted font-bold">
               <span>حدد عاملاً أو أكثر من الجدول لتنفيذ تحديث الحالة أو الصرف الجماعي.</span>
             </div>
           )}

           {Object.keys(localSalaries).length > 0 && (
              <button
                onClick={handleSaveAll}
                className="px-4 py-1.5 bg-primary text-white font-black rounded-xl shadow-md hover:bg-secondary transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                حفظ كافة التغييرات ({Object.keys(localSalaries).length})
              </button>
           )}
        </div>

        {/* Bulk Payout Confirmation Modal */}
        {bulkPayConfirmPlan && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !isBulkCommitting && setBulkPayConfirmPlan(null)}
          >
            <div
              className="bg-surface border border-border rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4 text-right"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h4 className="font-black text-text-main text-base">تأكيد تسجيل الصرف</h4>
                </div>
                <button
                  type="button"
                  disabled={isBulkCommitting}
                  onClick={() => setBulkPayConfirmPlan(null)}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2 text-xs text-text-main">
                <div className="p-3 rounded-xl bg-slate-50 border border-border flex items-center justify-between">
                  <span className="font-bold text-text-muted">عدد العمال المؤهلين للصرف:</span>
                  <span className="font-black text-base text-text-main font-mono">{bulkPayConfirmPlan.eligibleWorkers.length}</span>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                  <span className="font-bold text-emerald-900">المبلغ الإجمالي للصرف:</span>
                  <span className="font-black text-base text-emerald-800 font-mono">
                    {bulkPayConfirmPlan.eligibleTotalAmount.toLocaleString('en-US')} ريال
                  </span>
                </div>
                {(bulkPayConfirmPlan.excludedZeroCount > 0 || bulkPayConfirmPlan.excludedLockedCount > 0) && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      تم استثناء {bulkPayConfirmPlan.excludedZeroCount + bulkPayConfirmPlan.excludedLockedCount} صف (مجموعه 0 ريال أو مقفل كـ تم الصرف مسبقاً) ولن يتم تعديلها.
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isBulkCommitting}
                  onClick={() => setBulkPayConfirmPlan(null)}
                  className="px-4 py-2 rounded-xl border border-border bg-background text-xs font-black text-text-muted hover:text-text-main cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={isBulkCommitting}
                  onClick={() => commitBulkStatusPlan(bulkPayConfirmPlan, 'paid')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isBulkCommitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>تأكيد الصرف</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <div
          ref={tableScrollRef}
          className="overflow-auto max-h-[70vh]"
        >
          <table className="w-full text-right border-collapse">
             <thead className="sticky top-0 z-20 bg-slate-100 border-b border-border shadow-2xs">
                <tr className="bg-slate-100">
                   <th className="sticky right-0 z-30 bg-slate-100 w-10 min-w-[40px] px-3 py-4 text-center">
                     <input
                       type="checkbox"
                       checked={allDisplayedSelected}
                       onChange={toggleSelectAllDisplayed}
                       aria-label="تحديد جميع المعروضين"
                       title="تحديد جميع السائقين المعروضين"
                       className="w-4 h-4 rounded border-border text-primary cursor-pointer accent-primary"
                     />
                   </th>
                   <th className="sticky right-10 z-30 bg-slate-100 px-5 py-4 min-w-[240px] text-xs font-black text-text-muted shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">السائق / العامل</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">مكان العمل</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">الراتب الأساسي</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">أيام العمل</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">الأساسي المستحق</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">ساعات إضافي</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">قيمة الإضافي</th>
                   <th className="px-3 py-4 text-xs font-black text-text-muted text-center">المرابطة</th>
                   <th className="px-4 py-4 text-xs font-black text-primary text-center">المجموع</th>
                   <th className="sticky left-[112px] z-30 bg-slate-100 w-[116px] min-w-[116px] px-3 py-4 text-xs font-black text-text-muted text-center shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]">الحالة</th>
                   <th className="sticky left-0 z-30 bg-slate-100 w-[112px] min-w-[112px] px-3 py-4 text-xs font-black text-text-muted text-center">الإجراء</th>
                </tr>
             </thead>
             {shouldVirtualize && paddingTop > 0 && (
               <tbody>
                 <tr aria-hidden="true">
                   <td colSpan={12} style={{ height: paddingTop, padding: 0, border: 0 }} />
                 </tr>
               </tbody>
             )}
             {(shouldVirtualize
               ? virtualRows.map(vRow => ({ worker: filteredWorkers[vRow.index], vIndex: vRow.index }))
               : filteredWorkers.map((worker, vIndex) => ({ worker, vIndex }))
             ).map(({ worker, vIndex }) => {
               const data = getWorkerSalaryData(worker);
               const isModified = data.isModified;
               const isSelected = selectedWorkerIds.has(worker.id);
               const visibleSegments = (data.segments || []).filter(s => Number(s.days) > 0);
               const zeroDaySegments = (data.segments || []).filter(s => Number(s.days) === 0);
               const zeroDayNoteText = zeroDaySegments.map(formatZeroDayNote).join(' · ');
               const isMultiPeriod = visibleSegments.length > 1;
               const isExpanded = !collapsedWorkers[worker.id];
               const singleAssumedSeg = !isMultiPeriod ? visibleSegments.find(s => s.basicSource === 'assumed') : undefined;
               const warningsText = data.warnings.map(w => w.message).join(' | ');
               const stickyRowBg = isSelected
                 ? 'bg-indigo-50'
                 : data.isLockedPaid
                 ? 'bg-emerald-50'
                 : isModified
                 ? 'bg-amber-50'
                 : 'bg-surface';

               return (
                 <tbody
                   key={worker.id}
                   data-index={shouldVirtualize ? vIndex : undefined}
                   ref={shouldVirtualize ? rowVirtualizer.measureElement : undefined}
                   className="divide-y divide-border/50 border-b border-border/60"
                 >
                    <tr
                      className={`hover:bg-primary/[0.02] transition-colors ${
                        isSelected
                          ? 'bg-indigo-50/40'
                          : data.isLockedPaid
                          ? 'bg-emerald-50/20'
                          : isModified
                          ? 'bg-amber-50/30'
                          : ''
                      }`}
                    >
                       {/* Selection Checkbox */}
                       <td className={`sticky right-0 z-10 ${stickyRowBg} w-10 min-w-[40px] px-3 py-4 text-center`}>
                         <input
                           type="checkbox"
                           checked={isSelected}
                           onChange={() => toggleSelectWorker(worker.id)}
                           aria-label={`تحديد ${worker.name}`}
                           className="w-4 h-4 rounded border-border text-primary cursor-pointer accent-primary"
                         />
                       </td>

                       {/* Worker Details & Date Badges */}
                       <td className={`sticky right-10 z-10 ${stickyRowBg} min-w-[240px] px-5 py-4 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.06)]`}>
                          <div className="flex flex-col">
                             <div className="flex flex-wrap items-center gap-1.5 mb-1">
                               {isMultiPeriod && (
                                 <button
                                   type="button"
                                   onClick={() => toggleWorkerExpand(worker.id)}
                                   className="inline-flex items-center justify-center w-6 h-6 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer shrink-0"
                                   title={isExpanded ? 'طي فترات الشهر' : 'عرض فترات الشهر'}
                                 >
                                   {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                 </button>
                               )}
                               <span className="text-sm font-black text-text-main leading-none">{worker.name}</span>
                               {data.warnings.length > 0 && (
                                 <span
                                   title={warningsText}
                                   className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold cursor-help"
                                 >
                                   <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                 </span>
                               )}
                               {isMultiPeriod && (
                                 <button
                                   type="button"
                                   onClick={() => toggleWorkerExpand(worker.id)}
                                   className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-black hover:bg-indigo-100 transition-colors cursor-pointer"
                                   title="اضغط لطي أو عرض تفاصيل الفترات"
                                 >
                                   <span>انتقل خلال الشهر ({visibleSegments.length})</span>
                                 </button>
                               )}
                               {singleAssumedSeg && (
                                 <span
                                   title="الراتب غير مسجل في الأرشيف، احتُسب براتب العامل الحالي"
                                   className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold"
                                 >
                                   <span>راتب مفترض</span>
                                   {onEditWorkerArchive && (
                                     <button
                                       type="button"
                                       onClick={() => onEditWorkerArchive(worker, singleAssumedSeg.historyId)}
                                       className="underline font-black text-amber-900 hover:text-primary cursor-pointer inline-flex items-center gap-0.5 mr-1"
                                     >
                                       <Edit2 className="w-3 h-3" />
                                       <span>تعديل</span>
                                     </button>
                                   )}
                                 </span>
                               )}
                               {data.daysCalc.isStartedThisMonth && !isMultiPeriod && (
                                 <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md flex items-center gap-1">
                                   <Calendar className="w-2.5 h-2.5" />
                                   <span>بدأ: {worker.startDate}</span>
                                 </span>
                               )}
                               {worker.endDate && !isMultiPeriod && (
                                 <span className="text-[10px] font-bold px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-md flex items-center gap-1">
                                   <Clock className="w-2.5 h-2.5" />
                                   <span>نهاية: {worker.endDate}</span>
                                 </span>
                               )}
                             </div>
                             <div className="flex items-center gap-2">
                                <span className="text-[10px] font-bold text-text-muted">الرقم: {worker.workerNumber}</span>
                                {worker.recruitmentCompany && (
                                  <>
                                    <span className="w-1 h-1 bg-border rounded-full" />
                                    <span className="text-[10px] font-bold text-text-muted">{worker.recruitmentCompany}</span>
                                  </>
                                )}
                             </div>
                             {!isMultiPeriod ? (
                               <div className="text-xs text-primary/80 font-bold mt-1 flex items-center gap-1.5 flex-wrap">
                                 {!data.isLockedPaid ? (
                                   <button
                                     type="button"
                                     onClick={() => {
                                       const el = daysInputRefs.current[worker.id];
                                       if (el) {
                                         el.focus();
                                         el.select();
                                       }
                                     }}
                                     className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer font-bold"
                                     title="اضغط لتعديل أيام العمل"
                                   >
                                     <span>
                                       {data.workingDays === 30
                                         ? 'فترة العمل: كاملة الشهر'
                                         : `فترة العمل: ${data.workingDays} من 30 يوم`}
                                     </span>
                                     <Edit2 className="w-3 h-3 shrink-0" />
                                   </button>
                                 ) : (
                                   <span className="inline-flex items-center gap-1 text-primary/80 font-bold">
                                     <Info className="w-3 h-3 shrink-0" />
                                     <span>
                                       {data.workingDays === 30
                                         ? 'فترة العمل: كاملة الشهر'
                                         : `فترة العمل: ${data.workingDays} من 30 يوم`}
                                     </span>
                                   </span>
                                 )}
                                 {data.daysCalc.explanation && data.workingDays !== 30 && (
                                   <span className="text-xs text-text-muted">({data.daysCalc.explanation})</span>
                                 )}
                                 {zeroDayNoteText && (
                                   <span
                                     title={zeroDayNoteText}
                                     className="text-xs text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md mr-1"
                                   >
                                     {zeroDayNoteText}
                                   </span>
                                 )}
                               </div>
                             ) : (
                               <div className="text-xs text-indigo-700 font-bold mt-1">
                                 مجموع {data.workingDays} من 30 يوماً عبر {visibleSegments.length} فترات
                               </div>
                             )}
                          </div>
                       </td>

                       {/* Workplace */}
                       <td className="px-2 py-4">
                          <input 
                            type="text" 
                            value={data.workLocation}
                            disabled={data.isLockedPaid}
                            onChange={(e) => handleInputChange(worker.id, 'workLocation', e.target.value)}
                            placeholder="مكان العمل..."
                            className={`w-28 mx-auto block p-2 text-center text-xs font-bold border border-border rounded-lg outline-none shadow-2xs ${
                              data.isLockedPaid
                                ? 'bg-slate-100 text-text-muted opacity-75 cursor-not-allowed'
                                : 'bg-background focus:border-primary text-text-main'
                            }`}
                          />
                       </td>

                       {/* Monthly Base Salary */}
                       <td className="px-2 py-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                            <input 
                              type="number" 
                              value={data.baseSalary}
                              disabled={data.isLockedPaid}
                              onChange={(e) => handleInputChange(worker.id, 'baseSalary', Number(e.target.value))}
                              className={`w-24 mx-auto block p-2 text-center text-xs rounded-lg outline-none shadow-2xs border ${
                                data.isLockedPaid
                                  ? 'bg-slate-100 border-border text-text-muted opacity-75 cursor-not-allowed font-bold'
                                  : !(Number(data.baseSalary) > 0)
                                  ? 'bg-amber-50/70 border-amber-400 text-amber-900 font-black focus:border-amber-600'
                                  : 'bg-background border-border text-text-main font-black focus:border-primary'
                              }`}
                              title="الراتب الأساسي الشهري الكامل"
                            />
                            {!(Number(data.baseSalary) > 0) && (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-xs font-black">
                                0 · مطلوب
                              </span>
                            )}
                          </div>
                       </td>

                       {/* Working Days */}
                       <td className="px-2 py-4 text-center">
                          <div className="flex flex-col items-center gap-1">
                             <div className="flex items-center justify-center gap-1">
                                <input 
                                  ref={(el) => { daysInputRefs.current[worker.id] = el; }}
                                  type="number" 
                                  min="0"
                                  max="30"
                                  value={data.workingDays}
                                  disabled={data.isLockedPaid}
                                  onChange={(e) => handleInputChange(worker.id, 'workingDays', Math.max(0, Math.min(30, Number(e.target.value))))}
                                  className={`w-14 p-1.5 text-center text-xs font-black rounded-lg outline-none border shadow-2xs ${
                                    data.isLockedPaid
                                      ? 'bg-slate-100 border-border text-text-muted opacity-75 cursor-not-allowed'
                                      : data.workingDays === 30 
                                      ? 'bg-background border-border text-text-main focus:border-primary' 
                                      : 'bg-amber-50 border-amber-300 text-amber-900 focus:border-primary'
                                  }`}
                                  title="عدد أيام العمل في هذا الشهر (الشهر معتمد 30 يوماً)"
                                />
                                <span className="text-[11px] font-bold text-text-muted">/ 30</span>
                             </div>
                             {data.isCustomDays && !data.isLockedPaid && (
                               <button
                                 onClick={() => handleResetDays(worker.id)}
                                 className="text-[9px] text-amber-700 hover:text-amber-900 underline font-bold flex items-center gap-0.5"
                                 title="استعادة الأيام المحسوبة تلقائياً"
                               >
                                 <RotateCcw className="w-2.5 h-2.5" />
                                 تلقائي ({data.daysCalc.workingDays})
                               </button>
                             )}
                          </div>
                       </td>

                       {/* Earned Base Salary (الأساسي المستحق) */}
                       <td className="px-2 py-4 text-center">
                          <div className="font-mono font-black text-xs text-text-main">
                             {data.earnedBaseSalary.toLocaleString()} <span className="text-[10px]">ريال</span>
                          </div>
                          {data.workingDays < 30 ? (
                            <div className="text-[9px] font-bold text-amber-700 mt-0.5">
                               ({data.workingDays} من 30 يوم)
                            </div>
                          ) : (
                            <div className="text-[9px] text-emerald-600 font-bold mt-0.5">
                               (كامل الشهر)
                            </div>
                          )}
                       </td>

                       {/* Extra Hours */}
                       <td className="px-2 py-4">
                          {(() => {
                            const cellKey = `${worker.id}:extraHours`;
                            const isFocused = focusedNumericCell === cellKey;
                            const isZero = !data.extraHours;
                            return (
                              <input 
                                type="number" 
                                value={isZero && !isFocused ? '' : data.extraHours}
                                placeholder="—"
                                disabled={data.isLockedPaid}
                                onFocus={() => setFocusedNumericCell(cellKey)}
                                onBlur={() => setFocusedNumericCell(prev => (prev === cellKey ? null : prev))}
                                onChange={(e) => handleInputChange(worker.id, 'extraHours', Number(e.target.value || 0))}
                                className={`w-14 mx-auto block p-2 text-center text-xs border border-border rounded-lg outline-none shadow-2xs placeholder:text-text-muted/70 ${
                                  data.isLockedPaid
                                    ? 'bg-slate-100 text-text-muted opacity-75 cursor-not-allowed font-medium'
                                    : isZero
                                    ? 'bg-background focus:border-primary font-medium text-text-muted'
                                    : 'bg-background focus:border-primary font-black text-text-main'
                                }`}
                              />
                            );
                          })()}
                       </td>

                       {/* Extra Hours Value */}
                       <td className="px-2 py-4">
                          {(() => {
                            const cellKey = `${worker.id}:extraHoursValue`;
                            const isFocused = focusedNumericCell === cellKey;
                            const isZero = !data.extraHoursValue;
                            return (
                              <input 
                                type="number" 
                                value={isZero && !isFocused ? '' : data.extraHoursValue}
                                placeholder="—"
                                disabled={data.isLockedPaid}
                                onFocus={() => setFocusedNumericCell(cellKey)}
                                onBlur={() => setFocusedNumericCell(prev => (prev === cellKey ? null : prev))}
                                onChange={(e) => handleInputChange(worker.id, 'extraHoursValue', Number(e.target.value || 0))}
                                className={`w-20 mx-auto block p-2 text-center text-xs border border-border rounded-lg outline-none shadow-2xs placeholder:text-text-muted/70 ${
                                  data.isLockedPaid
                                    ? 'bg-slate-100 text-text-muted opacity-75 cursor-not-allowed font-medium'
                                    : isZero
                                    ? 'bg-background focus:border-primary font-medium text-text-muted'
                                    : 'bg-background focus:border-primary font-black text-text-main'
                                }`}
                              />
                            );
                          })()}
                       </td>

                       {/* Morabata */}
                       <td className="px-2 py-4">
                          {(() => {
                            const cellKey = `${worker.id}:morabata`;
                            const isFocused = focusedNumericCell === cellKey;
                            const isZero = !data.morabata;
                            return (
                              <input 
                                type="number" 
                                value={isZero && !isFocused ? '' : data.morabata}
                                placeholder="—"
                                disabled={data.isLockedPaid}
                                onFocus={() => setFocusedNumericCell(cellKey)}
                                onBlur={() => setFocusedNumericCell(prev => (prev === cellKey ? null : prev))}
                                onChange={(e) => handleInputChange(worker.id, 'morabata', Number(e.target.value || 0))}
                                className={`w-20 mx-auto block p-2 text-center text-xs border border-border rounded-lg outline-none shadow-2xs placeholder:text-text-muted/70 ${
                                  data.isLockedPaid
                                    ? 'bg-slate-100 text-text-muted opacity-75 cursor-not-allowed font-medium'
                                    : isZero
                                    ? 'bg-background focus:border-primary font-medium text-text-muted'
                                    : 'bg-background focus:border-primary font-black text-text-main'
                                }`}
                              />
                            );
                          })()}
                       </td>

                       {/* Total Salary (المجموع) */}
                       <td className="px-3 py-4 text-center">
                          <div className="text-sm font-black text-primary">
                             {data.totalSalary.toLocaleString()} <span className="text-[10px]">ريال</span>
                          </div>
                          <div className="text-[9px] text-text-muted font-mono mt-0.5" title="الأساسي المستحق + الإضافي + المرابطة">
                             {data.earnedBaseSalary.toLocaleString()} + {data.extraHoursValue.toLocaleString()} + {data.morabata.toLocaleString()}
                          </div>
                       </td>

                       {/* Status */}
                       <td className={`sticky left-[112px] z-10 ${stickyRowBg} w-[116px] min-w-[116px] px-2 py-4 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.06)]`}>
                          <select 
                            value={data.status}
                            disabled={data.isLockedPaid}
                            onChange={(e) => handleInputChange(worker.id, 'status', e.target.value)}
                            className={`
                              w-24 mx-auto block p-2 text-center text-xs font-black rounded-lg outline-none border transition-colors shadow-2xs
                              ${data.isLockedPaid ? 'cursor-not-allowed opacity-85' : 'cursor-pointer'}
                              ${data.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}
                            `}
                          >
                             <option value="pending">قيد الانتظار</option>
                             <option value="paid">تم الصرف</option>
                          </select>
                       </td>

                       {/* Action */}
                       <td className={`sticky left-0 z-10 ${stickyRowBg} w-[112px] min-w-[112px] px-2 py-4 text-center`}>
                          <div className="flex flex-col items-center gap-1.5">
                            {data.isLockedPaid ? (
                              <span
                                title="السجل مقفل بعد الصرف ولا يُعاد حسابه"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black"
                              >
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>مقفل</span>
                              </span>
                            ) : (
                              <>
                                <button 
                                  onClick={() => handleSave(worker)}
                                  disabled={!isModified || savingWorkerId === worker.id}
                                  title={isModified ? 'حفظ التغييرات (توجد تعديلات غير محفوظة)' : 'لا توجد تغييرات معلقة'}
                                  className={`
                                    relative p-2 rounded-xl transition-all flex items-center justify-center mx-auto
                                    ${isModified 
                                      ? 'bg-primary text-white shadow-md hover:bg-secondary cursor-pointer' 
                                      : 'bg-background text-text-muted opacity-40 cursor-not-allowed'}
                                  `}
                                >
                                   <Save className="w-4 h-4" />
                                   {isModified && (
                                     <span
                                       aria-label="تغيير غير محفوظ"
                                       className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white"
                                     />
                                   )}
                                </button>

                                {monthSalariesMap[worker.id] && monthSalariesMap[worker.id].status !== 'paid' && (
                                  confirmRecalcWorkerId === worker.id ? (
                                    <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                                      <button
                                        type="button"
                                        onClick={() => handleRecalculateSegments(worker)}
                                        className="text-xs font-black text-amber-800 hover:underline cursor-pointer"
                                      >
                                        تأكيد
                                      </button>
                                      <span className="text-amber-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRecalcWorkerId(null)}
                                        className="text-xs font-bold text-text-muted hover:underline cursor-pointer"
                                      >
                                        إلغاء
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmRecalcWorkerId(worker.id)}
                                      className={`px-2 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                                        data.hasPendingRecalcDiff
                                          ? 'bg-amber-100 border-amber-400 text-amber-900 hover:bg-amber-200 shadow-2xs'
                                          : 'bg-background border-border text-text-muted hover:bg-amber-50 hover:border-amber-300 hover:text-amber-800'
                                      }`}
                                      title={
                                        data.hasPendingRecalcDiff
                                          ? 'توجد فروقات بين المحفوظ وفترات العمل الحالية — اضغط لإعادة الاحتساب'
                                          : 'إعادة احتساب فترات العمل من الأرشيف والعمل الحالي'
                                      }
                                    >
                                      <RotateCcw className="w-3 h-3 shrink-0" />
                                      <span>إعادة احتساب الفترات</span>
                                    </button>
                                  )
                                )}
                              </>
                            )}
                          </div>
                       </td>
                    </tr>

                    {isMultiPeriod && isExpanded && visibleSegments.map((seg, segIdx) => {
                      const bounds = getSalarySegmentDisplayBounds(seg, selectedMonth);
                      const isLastVisible = segIdx === visibleSegments.length - 1;
                      const segLocation = normalizeBusLocation(seg.workplace || data.workLocation) || 'غير محدد';

                      return (
                        <tr
                          key={`${worker.id}_seg_${segIdx}`}
                          className="bg-slate-50/80 border-t border-dashed border-border/70"
                        >
                          <td colSpan={12} className="px-6 py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-main pr-6 border-r-2 border-indigo-400">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-black text-indigo-900">
                                  [{segLocation} · من <span dir="ltr" className="font-mono">{bounds.from}</span> إلى <span dir="ltr" className="font-mono">{bounds.to}</span> · {seg.days} يوماً · الأساسي {seg.basicSalary.toLocaleString()} · المستحق {seg.earnedBase.toLocaleString()} ريال]
                                </span>
                                {seg.basicSource === 'assumed' && (
                                  <span
                                    title="الراتب غير مسجل في الأرشيف، احتُسب براتب العامل الحالي"
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold"
                                  >
                                    <span>راتب مفترض</span>
                                    {onEditWorkerArchive && (
                                      <button
                                        type="button"
                                        onClick={() => onEditWorkerArchive(worker, seg.historyId)}
                                        className="underline font-black text-amber-900 hover:text-primary cursor-pointer inline-flex items-center gap-0.5"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        <span>تعديل</span>
                                      </button>
                                    )}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {isLastVisible && (data.extraHoursValue > 0 || data.morabata > 0) && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200 text-xs font-bold">
                                    <span>إضافي: {data.extraHoursValue.toLocaleString()}</span>
                                    <span>·</span>
                                    <span>مرابطة: {data.morabata.toLocaleString()}</span>
                                    <span className="text-blue-700 font-black">· على الموقع الحالي</span>
                                  </span>
                                )}
                                {isLastVisible && zeroDayNoteText && (
                                  <span
                                    title={zeroDayNoteText}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold"
                                  >
                                    <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                    <span>{zeroDayNoteText}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                 </tbody>
               );
             })}
             {shouldVirtualize && paddingBottom > 0 && (
               <tbody>
                 <tr aria-hidden="true">
                   <td colSpan={12} style={{ height: paddingBottom, padding: 0, border: 0 }} />
                 </tr>
               </tbody>
             )}
             {filteredWorkers.length > 0 && (
               <tfoot className="sticky bottom-0 z-20 bg-slate-100 border-t-2 border-border font-black text-xs text-text-main">
                 <tr className="bg-slate-100">
                   <td colSpan={5} className="px-5 py-3.5 text-right font-black text-text-main">
                     إجمالي المعروض ({filteredWorkers.length} عامل)
                   </td>
                   <td className="px-2 py-3.5 text-center font-mono font-black text-text-main">
                     {stats.totalBaseEarned.toLocaleString('en-US')} <span className="font-sans text-xs">ريال</span>
                   </td>
                   <td className="px-2 py-3.5 text-center text-text-muted">—</td>
                   <td className="px-2 py-3.5 text-center font-mono font-black text-text-main">
                     {stats.totalExtra.toLocaleString('en-US')} <span className="font-sans text-xs">ريال</span>
                   </td>
                   <td className="px-2 py-3.5 text-center font-mono font-black text-text-main">
                     {stats.totalMorabata.toLocaleString('en-US')} <span className="font-sans text-xs">ريال</span>
                   </td>
                   <td className="px-3 py-3.5 text-center font-mono font-black text-primary text-sm">
                     {stats.total.toLocaleString('en-US')} <span className="font-sans text-xs">ريال</span>
                   </td>
                   <td colSpan={2} className="px-3 py-3.5 text-center text-xs font-bold text-text-muted">
                     صُرف {stats.paidCount} / {stats.paidCount + stats.pendingCount}
                   </td>
                 </tr>
               </tfoot>
             )}
          </table>
        </div>
      </div>
    </div>
  );
};
