import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Bus, 
  MapPin, 
  Calendar,
  Users,
  ShieldCheck,
  Wrench,
  AlertTriangle,
  Activity,
  CheckCircle2,
  Search,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  X,
  Download,
  FileSpreadsheet,
  FileText,
  Phone,
  PhoneCall,
  Loader2,
  PieChart as PieChartIcon,
  BarChart3,
  LayoutGrid,
  Navigation,
  Send,
  Copy,
  Check,
  ExternalLink,
  Link2,
  Shield,
  Award,
  UserCheck,
  Sparkles,
  Clock,
  Globe,
  Briefcase,
  Layers,
  Building2,
  GraduationCap,
  UserX,
  HelpCircle,
  Info
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
  LabelList
} from 'recharts';
import type { Bus as BusType, Worker as WorkerType, DriverResponse, CompanyDriver } from '../types';
import {
  normalizeBusLocation,
  isBusInMaintenance,
  calculateReadinessRate,
  formatReadinessRate,
  getUnifiedBusLocationCounts
} from '../lib/locationUtils';
import {
  resolveDriverType,
  getDriverClassification,
  isDriverActiveInMonitoring,
  isWorkerActiveInMonitoring,
  isDriverEndedInMonitoring,
  DEFAULT_EXIT_REENTRY_REMINDER_DAYS,
  normalizeReminderDays,
  isDriverVisaNeedingAttention,
  getExitReentryVisaInfo
} from '../lib/driverUtils';
import { DmtcLogo } from './DmtcLogo';
import { DashboardSkeleton, useDelayedLoading } from './Skeleton';
import { EmptyState } from './EmptyState';
import { AnimatedNumber } from './AnimatedNumber';

interface DashboardProps {
  buses: BusType[];
  workers?: WorkerType[];
  profile: any;
  workersCount?: number;
  driverResponses?: DriverResponse[];
  companyDrivers?: CompanyDriver[];
  reminderDays?: number;
  isLoading?: boolean;
  onOpenResponsePage?: () => void;
  onOpenAnnouncement?: () => void;
  onNavigateToDrivers?: () => void;
  onNavigateToExpiringVisas?: () => void;
  onNavigateToFleet?: () => void;
  onNavigateToReports?: () => void;
  onNavigateToLocations?: () => void;
  onNavigateToLocation?: (locName: string) => void;
}

const COLORS = ['#059669', '#3b82f6', '#f59e0b', '#ef4444', '#6366f1', '#ec4899', '#8b5cf6'];

const NATIONALITY_METADATA: Record<string, { flag: string; color: string }> = {
  'مصري': { flag: '🇪🇬', color: '#0284c7' },
  'مصر': { flag: '🇪🇬', color: '#0284c7' },
  'هندي': { flag: '🇮🇳', color: '#10b981' },
  'الهند': { flag: '🇮🇳', color: '#10b981' },
  'باكستاني': { flag: '🇵🇰', color: '#f59e0b' },
  'باكستان': { flag: '🇵🇰', color: '#f59e0b' },
  'سوري': { flag: '🇸🇾', color: '#8b5cf6' },
  'سوريا': { flag: '🇸🇾', color: '#8b5cf6' },
  'يمني': { flag: '🇾🇪', color: '#ef4444' },
  'اليمن': { flag: '🇾🇪', color: '#ef4444' },
  'سوداني': { flag: '🇸🇩', color: '#06b6d4' },
  'السودان': { flag: '🇸🇩', color: '#06b6d4' },
  'بنغلاديشي': { flag: '🇧🇩', color: '#14b8a6' },
  'بنغلاديش': { flag: '🇧🇩', color: '#14b8a6' },
  'سعودي': { flag: '🇸🇦', color: '#15803d' },
  'السعودية': { flag: '🇸🇦', color: '#15803d' },
  'نيبالي': { flag: '🇳🇵', color: '#ec4899' },
  'نيبال': { flag: '🇳🇵', color: '#ec4899' },
  'أردني': { flag: '🇯🇴', color: '#6366f1' },
  'الأردن': { flag: '🇯🇴', color: '#6366f1' },
  'غير محدد': { flag: '🌐', color: '#64748b' },
};

const DEFAULT_CHART_COLORS = [
  '#0284c7', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', 
  '#06b6d4', '#14b8a6', '#ec4899', '#6366f1', '#64748b'
];

export function isCountedDriver(
  d: Pick<CompanyDriver, 'driverClassification' | 'status' | 'iqamaNumber' | 'borderNumber' | 'workplace' | 'notes'> & { responseType?: string },
  workers?: WorkerType[],
  precomputedClassification?: string
): boolean {
  const classification = precomputedClassification ?? getDriverClassification(d, workers);
  return !(
    classification === 'خروج نهائي' ||
    d.driverClassification === 'خروج نهائي' ||
    d.status === 'خروج نهائي' ||
    d.status === 'مستبعد'
  );
}

export function computeNationalityXAxisTicks(dataMax: number): number[] {
  if (!Number.isFinite(dataMax) || dataMax <= 0) return [0];
  const maxInt = Math.ceil(dataMax);
  if (maxInt <= 4) {
    return Array.from({ length: maxInt + 1 }, (_, i) => i);
  }
  return Array.from(
    new Set([
      0,
      Math.round(maxInt * 0.25),
      Math.round(maxInt * 0.5),
      Math.round(maxInt * 0.75),
      maxInt,
    ])
  );
}

export function computeDriverNationalityData(companyDrivers: CompanyDriver[], workers: WorkerType[]) {
  const opMap: Record<string, {
    total: number;
    residents: number;
    seasonals: number;
    nationalities: Record<string, { count: number; resident: number; seasonal: number }>;
  }> = {
    'نقل عمال': { total: 0, residents: 0, seasonals: 0, nationalities: {} },
    'عمرة': { total: 0, residents: 0, seasonals: 0, nationalities: {} },
    'النقل المدرسي': { total: 0, residents: 0, seasonals: 0, nationalities: {} },
    'النقل الدولي سوريا': { total: 0, residents: 0, seasonals: 0, nationalities: {} },
    'النقل الدولي اليمن': { total: 0, residents: 0, seasonals: 0, nationalities: {} },
  };

  const overallMap: Record<string, {
    count: number;
    resident: number;
    seasonal: number;
    byOp: Record<string, number>;
  }> = {};

  let totalAll = 0;
  let totalResidents = 0;
  let totalSeasonals = 0;

  companyDrivers.forEach(d => {
    const classification = getDriverClassification(d, workers);
    // مستبعد تماماً من إحصائيات وأعداد المنظومة
    if (!isCountedDriver(d, workers, classification)) {
      return;
    }
    const effType = resolveDriverType(d);
    const isSeasonal = effType === 'موسمي';
    const nat = (d.nationality || '').trim() || 'غير محدد';

    totalAll++;
    if (isSeasonal) totalSeasonals++;
    else totalResidents++;

    if (!opMap[classification]) {
      opMap[classification] = { total: 0, residents: 0, seasonals: 0, nationalities: {} };
    }
    const opEntry = opMap[classification];
    opEntry.total++;
    if (isSeasonal) opEntry.seasonals++;
    else opEntry.residents++;

    if (!opEntry.nationalities[nat]) {
      opEntry.nationalities[nat] = { count: 0, resident: 0, seasonal: 0 };
    }
    opEntry.nationalities[nat].count++;
    if (isSeasonal) opEntry.nationalities[nat].seasonal++;
    else opEntry.nationalities[nat].resident++;

    if (!overallMap[nat]) {
      overallMap[nat] = { count: 0, resident: 0, seasonal: 0, byOp: {} };
    }
    overallMap[nat].count++;
    if (isSeasonal) overallMap[nat].seasonal++;
    else overallMap[nat].resident++;
    overallMap[nat].byOp[classification] = (overallMap[nat].byOp[classification] || 0) + 1;
  });

  return { opMap, overallMap, totalAll, totalResidents, totalSeasonals };
}

export function computeDriverStats(companyDrivers: CompanyDriver[], workers: WorkerType[]) {
  let resident = 0;
  let seasonal = 0;
  const laborTransport = { total: 0, resident: 0, seasonal: 0 };
  const schoolTransport = { total: 0, resident: 0, seasonal: 0 };
  const umrah = { total: 0, resident: 0, seasonal: 0 };
  const intlSyria = { total: 0, resident: 0, seasonal: 0 };
  const intlYemen = { total: 0, resident: 0, seasonal: 0 };
  let active = 0;
  let onLeave = 0;
  let excluded = 0;
  let activeInMonitoring = 0;
  let assignedBuses = 0;
  let total = 0;

  companyDrivers.forEach(d => {
    const classification = getDriverClassification(d, workers);
    // مستبعد تماماً من إحصائيات وأعداد المنظومة
    if (!isCountedDriver(d, workers, classification)) {
      return;
    }

    total++;

    // 1. Legal Document / Type (مقيم / موسمي)
    const effType = resolveDriverType(d);
    const isSeasonal = effType === 'موسمي';
    if (isSeasonal) {
      seasonal++;
    } else {
      resident++;
    }

    // 2. Operational Classification (نقل عمال / النقل المدرسي / عمرة / النقل الدولي سوريا / النقل الدولي اليمن)
    if (classification === 'النقل المدرسي') {
      schoolTransport.total++;
      if (isSeasonal) schoolTransport.seasonal++;
      else schoolTransport.resident++;
    } else if (classification === 'عمرة') {
      umrah.total++;
      if (isSeasonal) umrah.seasonal++;
      else umrah.resident++;
    } else if (classification === 'النقل الدولي سوريا') {
      intlSyria.total++;
      if (isSeasonal) intlSyria.seasonal++;
      else intlSyria.resident++;
    } else if (classification === 'النقل الدولي اليمن') {
      intlYemen.total++;
      if (isSeasonal) intlYemen.seasonal++;
      else intlYemen.resident++;
    } else {
      laborTransport.total++;
      if (isSeasonal) laborTransport.seasonal++;
      else laborTransport.resident++;
    }

    // 3. Status (نشط / في إجازة / مستبعد)
    const st = (d.status || 'نشط').trim();
    if (st === 'في إجازة' || st.includes('إجازة') || st.includes('اجازة')) {
      onLeave++;
    } else if (st === 'مستبعد' || st.includes('مستبعد')) {
      excluded++;
    } else {
      active++;
    }

    // 4. Monitoring match
    if (isDriverActiveInMonitoring(d, workers)) {
      activeInMonitoring++;
    }

    // 5. Assigned bus
    if (d.busNumber && d.busNumber.trim()) {
      assignedBuses++;
    }
  });

  return {
    total,
    resident,
    seasonal,
    laborTransport,
    schoolTransport,
    umrah,
    intlSyria,
    intlYemen,
    active,
    onLeave,
    excluded,
    activeInMonitoring,
    assignedBuses
  };
}

export const Dashboard: React.FC<DashboardProps> = ({ 
  buses, 
  workers = [], 
  profile, 
  workersCount = 0,
  driverResponses = [],
  companyDrivers = [],
  reminderDays = DEFAULT_EXIT_REENTRY_REMINDER_DAYS,
  isLoading = false,
  onOpenResponsePage,
  onOpenAnnouncement,
  onNavigateToDrivers,
  onNavigateToExpiringVisas,
  onNavigateToFleet,
  onNavigateToReports,
  onNavigateToLocations
}) => {
  const showSkeleton = useDelayedLoading(isLoading, 200);
  const totalBuses = buses.length;
  const effectiveReminderDays = normalizeReminderDays(reminderDays);
  const expiringVisaDrivers = React.useMemo(() => {
    return companyDrivers
      .filter(d => isDriverVisaNeedingAttention(d, workers, effectiveReminderDays))
      .map(driver => ({
        driver,
        visaInfo: getExitReentryVisaInfo(driver, effectiveReminderDays)
      }))
      .sort((a, b) => {
        const daysA = a.visaInfo.daysRemaining ?? Number.POSITIVE_INFINITY;
        const daysB = b.visaInfo.daysRemaining ?? Number.POSITIVE_INFINITY;
        return daysA - daysB;
      });
  }, [companyDrivers, workers, effectiveReminderDays]);
  const expiringVisaCount = expiringVisaDrivers.length;
  const [copiedResponseLink, setCopiedResponseLink] = useState(false);
  const [chartTab, setChartTab] = useState<'year' | 'brand'>('year');
  const [activePathTooltip, setActivePathTooltip] = useState<string | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [modalCategoryFilter, setModalCategoryFilter] = useState('');
  const [modalStatusFilter, setModalStatusFilter] = useState('');
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement | null>(null);
  const panelListMeasureRef = React.useRef<HTMLDivElement | null>(null);
  const [panelVisibleCount, setPanelVisibleCount] = useState<number>(5);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  React.useEffect(() => {
    if (!isExportMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsExportMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExportMenuOpen]);

  // Real connectivity status listener
  const [isOnline, setIsOnline] = useState<boolean>(() => 
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  React.useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleExportExcel = async () => {
    const { exportDashboardStatsToExcel } = await import('../lib/excelService');
    exportDashboardStatsToExcel(buses, workers);
    setIsExportMenuOpen(false);
  };

  const handleExportLocationModels = async (locFilter: string = 'all') => {
    const { exportLocationModelStatsToExcel } = await import('../lib/excelService');
    exportLocationModelStatsToExcel(buses, workers, locFilter);
    setIsExportMenuOpen(false);
  };

  // ── Driver Distribution by Nationality & Field Operation ────────────────
  const [driverOpChartFilter, setDriverOpChartFilter] = useState<'all' | 'نقل عمال' | 'عمرة' | 'النقل المدرسي' | 'النقل الدولي سوريا' | 'النقل الدولي اليمن'>('all');
  const [driverNationalityChartMode, setDriverNationalityChartMode] = useState<'bar' | 'donut'>('bar');
  const [selectedNationalityKey, setSelectedNationalityKey] = useState<string | null>(null);
  const [showAllNationalities, setShowAllNationalities] = useState(false);

  const driverNationalityData = React.useMemo(
    () => computeDriverNationalityData(companyDrivers, workers),
    [companyDrivers, workers]
  );

  const currentNationalityList = React.useMemo(() => {
    interface NationalityDataRecord {
      count: number;
      resident: number;
      seasonal: number;
      byOp?: Record<string, number>;
    }

    if (driverOpChartFilter === 'all') {
      const total = driverNationalityData.totalAll;
      const entries = Object.entries(driverNationalityData.overallMap) as [string, NationalityDataRecord][];
      return entries
        .map(([nationality, data], idx) => {
          const meta = NATIONALITY_METADATA[nationality] || {
            flag: '🌐',
            color: DEFAULT_CHART_COLORS[idx % DEFAULT_CHART_COLORS.length]
          };
          return {
            nationality,
            count: data.count,
            resident: data.resident,
            seasonal: data.seasonal,
            percentage: total > 0 ? (data.count / total) * 100 : 0,
            color: meta.color,
            flag: meta.flag,
            byOp: data.byOp
          };
        })
        .sort((a, b) => b.count - a.count);
    } else {
      const opEntry = driverNationalityData.opMap[driverOpChartFilter] || { total: 0, nationalities: {} };
      const total = opEntry.total;
      const entries = Object.entries(opEntry.nationalities) as [string, NationalityDataRecord][];
      return entries
        .map(([nationality, data], idx) => {
          const meta = NATIONALITY_METADATA[nationality] || {
            flag: '🌐',
            color: DEFAULT_CHART_COLORS[idx % DEFAULT_CHART_COLORS.length]
          };
          return {
            nationality,
            count: data.count,
            resident: data.resident,
            seasonal: data.seasonal,
            percentage: total > 0 ? (data.count / total) * 100 : 0,
            color: meta.color,
            flag: meta.flag
          };
        })
        .sort((a, b) => b.count - a.count);
    }
  }, [driverNationalityData, driverOpChartFilter]);

  const activeFilterTotal = driverOpChartFilter === 'all'
    ? driverNationalityData.totalAll
    : (driverNationalityData.opMap[driverOpChartFilter]?.total || 0);

  const displayedNationalityList = React.useMemo(
    () => (showAllNationalities ? currentNationalityList : currentNationalityList.slice(0, 8)),
    [currentNationalityList, showAllNationalities]
  );

  const nationalityMaxCount = React.useMemo(
    () => Math.max(0, ...displayedNationalityList.map(item => item.count)),
    [displayedNationalityList]
  );

  const nationalityXAxisTicks = React.useMemo(
    () => computeNationalityXAxisTicks(nationalityMaxCount),
    [nationalityMaxCount]
  );

  const nationalityChartHeight = Math.max(260, displayedNationalityList.length * 44);

  // Driver statistics: مقيم - موسمي - نقل عمال - عمرة - دولي سوريا - دولي اليمن - نشط - في إجازة - مستبعد - بالرقابة
  const driverStats = React.useMemo(
    () => computeDriverStats(companyDrivers, workers),
    [companyDrivers, workers]
  );



  // Stats by Location (canonical helper shared with Operational Reports)
  const locationCounts = React.useMemo(() => {
    return getUnifiedBusLocationCounts(buses);
  }, [buses]);

  const locationData = React.useMemo(() => {
    return Object.keys(locationCounts)
      .map(name => ({ name, value: locationCounts[name] }))
      .sort((a, b) => b.value - a.value);
  }, [locationCounts]);

  const topLocation = locationData[0]?.name || 'في الشركة';

  const [locSearch, setLocSearch] = useState('');
  const [locSort, setLocSort] = useState<'value' | 'name'>('value');
  const [locationViewMode, setLocationViewMode] = useState<'grid' | 'barChart' | 'pieChart'>('grid');

  const filteredLocationData = React.useMemo(() => {
    return locationData
      .filter(loc => {
        const displayName = loc.name?.trim() || 'في الشركة';
        return displayName.toLowerCase().includes(locSearch.trim().toLowerCase());
      })
      .sort((a, b) => {
        if (locSort === 'value') {
          return b.value - a.value;
        } else {
          const nameA = a.name?.trim() || 'في الشركة';
          const nameB = b.name?.trim() || 'في الشركة';
          return nameA.localeCompare(nameB, 'ar');
        }
      });
  }, [locationData, locSearch, locSort]);

  const busesInSelectedLocation = React.useMemo(() => {
    if (!selectedLocation) return [];
    const targetLoc = normalizeBusLocation(selectedLocation);
    return buses.filter(b => normalizeBusLocation(b.location) === targetLoc);
  }, [buses, selectedLocation]);

  const uniqueCategories = React.useMemo(() => {
    const cats = new Set(busesInSelectedLocation.map(b => b.category).filter(Boolean));
    return Array.from(cats);
  }, [busesInSelectedLocation]);

  const uniqueStatuses = React.useMemo(() => {
    const stats = new Set(busesInSelectedLocation.map(b => b.technicalStatus).filter(Boolean));
    return Array.from(stats);
  }, [busesInSelectedLocation]);

  // Helper to resolve only the active driver and their phone number for any bus
  const getBusDrivers = React.useCallback((bus: BusType) => {
    const today = new Date().toISOString().split('T')[0];
    const opNum = String(bus.operationalNumber || '').trim();
    const plateNum = String(bus.plateNumber || '').trim();

    // 1. Direct active assigned workers from workers collection (الرقابة والمتابعة)
    const activeAssignedWorkers = workers.filter(w => {
      const isAssigned = (
        (w.assignedBusId && w.assignedBusId === bus.id) ||
        (w.assignedBusOperationalNumber && String(w.assignedBusOperationalNumber).trim() === opNum) ||
        (w.assignedBusPlateNumber && String(w.assignedBusPlateNumber).trim() === plateNum)
      );
      if (!isAssigned) return false;
      return isWorkerActiveInMonitoring(w, today);
    });

    if (activeAssignedWorkers.length > 0) {
      // Sort by startDate descending (or workerNumber / id) to pick the most recent active assignment
      const sorted = [...activeAssignedWorkers].sort((a, b) => {
        const dateA = a.startDate || '';
        const dateB = b.startDate || '';
        if (dateA !== dateB) return dateB.localeCompare(dateA);
        return (b.workerNumber || 0) - (a.workerNumber || 0);
      });
      const activeWorker = sorted[0];

      let phone = (activeWorker.mobileNumber || '').trim();
      if (!phone) {
        const matchCd = companyDrivers.find(cd => 
          (activeWorker.iqamaNumber && cd.iqamaNumber && cd.iqamaNumber.trim() === activeWorker.iqamaNumber.trim()) ||
          (activeWorker.name && cd.fullName && cd.fullName.trim() === activeWorker.name.trim())
        );
        if (matchCd?.mobileNumber) {
          phone = matchCd.mobileNumber.trim();
        }
      }

      return [{
        id: activeWorker.id,
        name: activeWorker.name,
        phone,
        iqama: activeWorker.iqamaNumber
      }];
    }

    // 2. Fallback: Only if NO active worker is assigned in monitoring, check active companyDrivers
    const activeCompanyDrivers = companyDrivers.filter(d => {
      if (d.driverClassification === 'خروج نهائي' || (d.statusReason && d.statusReason.includes('خروج نهائي'))) return false;
      if (!d.busNumber) return false;
      const bNum = String(d.busNumber).trim();
      const matches = bNum === opNum || bNum === `#${opNum}` || bNum === plateNum;
      if (!matches) return false;

      // Driver status check
      const st = (d.status || 'نشط').trim();
      if (st === 'خروج نهائي' || st === 'مستبعد' || st.includes('مستبعد') || st.includes('خروج نهائي') || st === 'في إجازة' || st.includes('إجازة')) return false;

      // Check if driver has an ended assignment in monitoring
      if (isDriverEndedInMonitoring(d, workers, today)) return false;

      return true;
    });

    if (activeCompanyDrivers.length > 0) {
      const cd = activeCompanyDrivers[0];
      return [{
        id: cd.id,
        name: cd.fullName,
        phone: (cd.mobileNumber || '').trim(),
        iqama: cd.iqamaNumber
      }];
    }

    return [];
  }, [workers, companyDrivers]);

  const filteredBusesInSelectedLocation = React.useMemo(() => {
    return busesInSelectedLocation.filter(bus => {
      const searchLower = modalSearch.trim().toLowerCase();
      const opNum = (bus.operationalNumber || '').toLowerCase();
      const plateNum = (bus.plateNumber || '').toLowerCase();
      const category = (bus.category || '').toLowerCase();
      const manufacturer = (bus.manufacturer || '').toLowerCase();

      const busDrivers = getBusDrivers(bus);
      const driverMatch = Boolean(searchLower && busDrivers.some(d => 
        (d.name || '').toLowerCase().includes(searchLower) ||
        (d.phone || '').includes(searchLower)
      ));

      const searchMatch = !searchLower || 
        opNum.includes(searchLower) || 
        plateNum.includes(searchLower) || 
        category.includes(searchLower) || 
        manufacturer.includes(searchLower) ||
        driverMatch;
      
      const categoryMatch = !modalCategoryFilter || bus.category === modalCategoryFilter;
      const statusMatch = !modalStatusFilter || bus.technicalStatus === modalStatusFilter;
      
      return searchMatch && categoryMatch && statusMatch;
    });
  }, [busesInSelectedLocation, modalSearch, modalCategoryFilter, modalStatusFilter, getBusDrivers]);

  // Stats by Status
  const statusCounts = buses.reduce((acc: any, bus) => {
    const status = bus.technicalStatus || 'غير محدد';
    if (status.includes('ممتاز') || status.includes('جديد')) acc.excellent = (acc.excellent || 0) + 1;
    else if (status.includes('جيد')) acc.good = (acc.good || 0) + 1;
    else if (status.includes('صيانة')) acc.maintenance = (acc.maintenance || 0) + 1;
    else if (status.includes('متوقف') || status.includes('عطل')) acc.stopped = (acc.stopped || 0) + 1;
    else acc.other = (acc.other || 0) + 1;
    return acc;
  }, { excellent: 0, good: 0, maintenance: 0, stopped: 0, other: 0 });

  const statusData = [
    { name: 'حالة ممتازة', value: statusCounts.excellent, color: '#059669', icon: CheckCircle2 },
    { name: 'حالة جيدة', value: statusCounts.good, color: '#f59e0b', icon: Activity },
    { name: 'تحت الصيانة', value: statusCounts.maintenance, color: '#ef4444', icon: Wrench },
    { name: 'متوقفة حالياً', value: statusCounts.stopped, color: '#475569', icon: AlertTriangle },
  ].filter(s => s.value > 0);

  // Stats by Model Year
  const modelData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    buses.forEach((bus) => {
      const year = String(bus.model ?? '').trim() || 'غير محدد';
      counts[year] = (counts[year] || 0) + 1;
    });
    return Object.keys(counts)
      .map(year => ({ year, count: counts[year] }))
      .sort((a, b) => {
        if (a.year === 'غير محدد') return 1;
        if (b.year === 'غير محدد') return -1;
        const numA = Number(a.year);
        const numB = Number(b.year);
        const isNumA = !Number.isNaN(numA) && numA > 0;
        const isNumB = !Number.isNaN(numB) && numB > 0;
        if (isNumA && isNumB) return numA - numB;
        if (isNumA) return -1;
        if (isNumB) return 1;
        return a.year.localeCompare(b.year, 'ar');
      });
  }, [buses]);

  // Stats by Manufacturer
  const manufacturerData = React.useMemo(() => {
    const counts: Record<string, number> = {};
    buses.forEach((bus) => {
      const brand = String(bus.manufacturer ?? '').trim() || 'غير محدد';
      counts[brand] = (counts[brand] || 0) + 1;
    });

    return Object.keys(counts)
      .map(name => ({ name, count: counts[name] }))
      .sort((a, b) => {
        if (a.name === 'غير محدد') return 1;
        if (b.name === 'غير محدد') return -1;
        return b.count - a.count;
      });
  }, [buses]);

  // Active and Maintenance Bus counts linked directly to live buses data
  const activeBusesCount = React.useMemo(() => {
    return buses.filter(b => {
      const status = b.technicalStatus || '';
      return !isBusInMaintenance(status);
    }).length;
  }, [buses]);

  const maintenanceBuses = React.useMemo(() => {
    return buses
      .filter(b => isBusInMaintenance(b.technicalStatus))
      .slice()
      .sort((a, b) => {
        const numA = String(a.operationalNumber || '').trim();
        const numB = String(b.operationalNumber || '').trim();
        return numA.localeCompare(numB, 'ar', { numeric: true });
      });
  }, [buses]);

  const maintenanceBusesCount = maintenanceBuses.length;

  // Model distribution by location state & logic
  const [modelLocationFilter, setModelLocationFilter] = useState<string>('all');

  const availableLocationsForModels = React.useMemo(() => {
    const locMap: { [key: string]: number } = {};
    buses.forEach(b => {
      const loc = normalizeBusLocation(b.location);
      locMap[loc] = (locMap[loc] || 0) + 1;
    });
    return Object.entries(locMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [buses]);

  const modelsInSelectedLocation = React.useMemo(() => {
    const targetBuses = modelLocationFilter === 'all'
      ? buses
      : buses.filter(b => {
          const loc = normalizeBusLocation(b.location);
          return loc === normalizeBusLocation(modelLocationFilter);
        });

    const modelMap: { [key: string]: number } = {};
    targetBuses.forEach(b => {
      const m = (b.model || '').trim() || 'غير محدد';
      modelMap[m] = (modelMap[m] || 0) + 1;
    });

    const totalInFilter = targetBuses.length;

    const list = Object.entries(modelMap).map(([model, count]) => {
      const percentage = totalInFilter > 0 ? (count / totalInFilter) * 100 : 0;
      const numValue = parseInt(model, 10);
      const isNumeric = !isNaN(numValue) && numValue > 1900;
      const matchingBuses = targetBuses.filter(b => ((b.model || '').trim() || 'غير محدد') === model);
      const categories = Array.from(new Set(matchingBuses.map(b => (b.category || '').trim()).filter(Boolean)));
      return {
        model,
        count,
        percentage,
        isNumeric,
        numValue: isNumeric ? numValue : 0,
        categories
      };
    });

    // Sort: newest years first, or highest count if non-numeric
    list.sort((a, b) => {
      if (a.isNumeric && b.isNumeric) return b.numValue - a.numValue;
      if (a.isNumeric) return -1;
      if (b.isNumeric) return 1;
      return b.count - a.count;
    });

    return {
      total: totalInFilter,
      models: list,
      selectedLocationName: modelLocationFilter === 'all' ? 'جميع المواقع' : normalizeBusLocation(modelLocationFilter)
    };
  }, [buses, modelLocationFilter]);

  // Model and fleet age stats
  const fleetAgeStats = React.useMemo(() => {
    const currentYear = new Date().getFullYear();
    if (buses.length === 0) {
      return {
        avgAge: 0,
        mostCommonBrand: 'غير محدد',
        newest: 'غير محدد',
        oldest: 'غير محدد',
        avgYear: 0,
        currentYear,
        validCount: 0,
        newCount: 0,
        midCount: 0,
        oldCount: 0,
        newPct: 0,
        midPct: 0,
        oldPct: 0
      };
    }

    const years = buses
      .map(b => parseInt(String(b.model ?? '').trim(), 10))
      .filter(y => !isNaN(y) && y > 1900 && y <= currentYear + 1);

    const validCount = years.length;
    const newest = validCount > 0 ? Math.max(...years) : 'غير معروف';
    const oldest = validCount > 0 ? Math.min(...years) : 'غير معروف';

    const sumYears = years.reduce((sum, val) => sum + val, 0);
    const avgYear = validCount > 0 ? Math.round(sumYears / validCount) : 0;
    const avgAge = avgYear > 0 ? Math.max(0, currentYear - avgYear) : 0;

    let newCount = 0;
    let midCount = 0;
    let oldCount = 0;
    years.forEach(y => {
      const age = Math.max(0, currentYear - y);
      if (age <= 3) newCount++;
      else if (age <= 7) midCount++;
      else oldCount++;
    });

    const newPct = validCount > 0 ? Math.round((newCount / validCount) * 100) : 0;
    const midPct = validCount > 0 ? Math.round((midCount / validCount) * 100) : 0;
    const oldPct = validCount > 0 ? Math.round((oldCount / validCount) * 100) : 0;

    // Brand counts
    const brands: { [key: string]: number } = {};
    buses.forEach(b => {
      const brand = String(b.manufacturer ?? '').trim() || 'غير محدد';
      brands[brand] = (brands[brand] || 0) + 1;
    });
    let mostCommonBrand = 'غير محدد';
    let maxBrandCount = 0;
    Object.entries(brands).forEach(([brand, count]) => {
      if (count > maxBrandCount) {
        maxBrandCount = count;
        mostCommonBrand = brand;
      }
    });

    return {
      avgAge,
      newest,
      oldest,
      mostCommonBrand,
      avgYear,
      currentYear,
      validCount,
      newCount,
      midCount,
      oldCount,
      newPct,
      midPct,
      oldPct
    };
  }, [buses]);

  const readinessScore = calculateReadinessRate(totalBuses, maintenanceBusesCount);
  const readinessScoreText = formatReadinessRate(readinessScore);

  const statsCards = [
    { 
      label: 'إجمالي الحافلات', 
      value: totalBuses, 
      icon: Bus, 
      color: 'text-primary dark:text-sky-400', 
      valueColor: 'text-primary dark:text-sky-300',
      bg: 'bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/60', 
      trend: 'الأسطول الكلي المسجل',
      trendColor: 'text-primary dark:text-sky-300 bg-blue-50 dark:bg-blue-950/40'
    },
    { 
      label: 'الحافلات الجاهزة للعمل', 
      value: activeBusesCount, 
      icon: CheckCircle2, 
      color: 'text-emerald-600 dark:text-emerald-400', 
      valueColor: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50', 
      trend: `جاهزة وتعمل (${readinessScoreText}%)`,
      trendColor: 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40'
    },
    { 
      label: 'تحت الصيانة / متوقفة', 
      value: maintenanceBusesCount, 
      icon: Wrench, 
      color: 'text-rose-600 dark:text-rose-400', 
      valueColor: 'text-rose-600 dark:text-rose-400',
      bg: 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/50', 
      trend: maintenanceBusesCount > 0 ? `تتطلب فحص ومتابعة (${maintenanceBusesCount})` : 'جاهزية كاملة 100%',
      trendColor: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40'
    },
    { 
      label: 'مواقع العمل النشطة', 
      value: Object.keys(locationCounts).length, 
      icon: MapPin, 
      color: 'text-amber-600 dark:text-amber-400', 
      valueColor: 'text-amber-700 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50', 
      trend: `أبرزها: ${topLocation}`,
      trendColor: 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40'
    },
    { 
      label: 'الكوادر والسائقين', 
      value: workersCount || workers.length, 
      icon: Users, 
      color: 'text-[#4A148C] dark:text-purple-400', 
      valueColor: 'text-[#4A148C] dark:text-purple-300',
      bg: 'bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800/50', 
      trend: 'الكوادر الميدانية المسجلة',
      trendColor: 'text-purple-800 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40'
    },
  ];

  const handleCopyResponseLink = () => {
    const link = `${window.location.origin}${window.location.pathname}?action=driver-response`;
    navigator.clipboard.writeText(link);
    setCopiedResponseLink(true);
    setTimeout(() => setCopiedResponseLink(false), 2000);
  };

  // Check if current user is authorized to access driver response registration
  const canAccessDriverResponse = profile?.role !== 'readonly' && (
    profile?.role === 'admin' || 
    profile?.role === 'bus_supervisor' || 
    profile?.role === 'inspector' || 
    profile?.role === 'supervisor' || 
    profile?.role === 'operator' || 
    Boolean(profile?.canSubmitDriverResponses)
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setIsDesktopViewport(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  React.useEffect(() => {
    if (!isDesktopViewport) {
      setPanelVisibleCount(5);
      return;
    }
    const el = panelListMeasureRef.current;
    if (!el) return;
    const ROW_HEIGHT = 50;
    const updateCount = () => {
      const h = el.clientHeight;
      if (h > 0) {
        setPanelVisibleCount(Math.max(1, Math.floor(h / ROW_HEIGHT)));
      }
    };
    updateCount();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateCount);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateCount);
    return () => window.removeEventListener('resize', updateCount);
  }, [isDesktopViewport, expiringVisaCount, showSkeleton]);

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  const selectedNationalityRecord = selectedNationalityKey
    ? currentNationalityList.find(n => n.nationality === selectedNationalityKey) || null
    : null;
  const visibleExpiringVisas = expiringVisaDrivers.slice(0, panelVisibleCount);
  const visibleMaintenanceBuses = maintenanceBuses.slice(0, panelVisibleCount);
  const visibleTopLocations = locationData.slice(0, panelVisibleCount);
  const maxLocationCount = locationData[0]?.value || 1;
  const isAdmin = profile?.role === 'admin';

  return (
    <div
      className="space-y-6 pb-8 min-w-0 text-right overflow-x-clip"
      dir="rtl"
    >
      {/* Above-the-Fold Top Summary (Unchanged Layout & Order) */}
      <div className="flex flex-col gap-2.5 xl:gap-3 lg:h-[calc(100vh-116px)] lg:min-h-[600px] lg:overflow-hidden">
      {/* 1. Compact Header Row: Title + Announcement + Consolidated Export */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap sm:flex-nowrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
          <h2 className="text-lg xl:text-xl font-black text-slate-900 dark:text-white tracking-tight font-cairo leading-tight whitespace-nowrap">
            لوحة القيادة والمتابعة
          </h2>
          <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
            <span className="hidden sm:inline mx-1 text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
            <span className={isOnline ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-amber-700 dark:text-amber-400 font-bold'}>
              {isOnline ? 'متزامن لحظياً' : 'وضع مؤقت'}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenAnnouncement && (
            <button
              id="open-announcement-btn"
              type="button"
              onClick={onOpenAnnouncement}
              className="min-h-[38px] px-3.5 py-1.5 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-border rounded-xl text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="عرض بيان وتوجيهات إدارة مكتب التشغيل"
            >
              <Award className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>بيان التشغيل</span>
            </button>
          )}

          {/* Single Consolidated Export Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setIsExportMenuOpen(prev => !prev)}
              aria-expanded={isExportMenuOpen}
              aria-haspopup="menu"
              className="min-h-[38px] px-4 py-1.5 bg-[#0A1A33] hover:bg-[#13294b] text-white rounded-xl text-[13px] font-bold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>تصدير</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExportMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {isExportMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  role="menu"
                  className="absolute left-0 mt-2 w-80 max-w-[90vw] bg-surface border border-border rounded-2xl shadow-xl z-40 overflow-hidden text-right"
                  dir="rtl"
                >
                  <div className="px-4 py-2.5 border-b border-border bg-slate-50/70 dark:bg-slate-900/60">
                    <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">
                      تصدير التقارير والملفات
                    </span>
                  </div>

                  <div className="p-1.5 space-y-1">
                    {modelLocationFilter !== 'all' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleExportLocationModels(modelLocationFilter)}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-right flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="block text-[13px] font-bold text-slate-900 dark:text-white">
                            موديلات موقع «{modelsInSelectedLocation.selectedLocationName}» (Excel)
                          </span>
                          <span className="block text-[13px] text-slate-600 dark:text-slate-300">
                            الموديلات والأنواع وأعداد الحافلات للموقع المحدد
                          </span>
                        </div>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleExportLocationModels('all')}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-right flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="block text-[13px] font-bold text-slate-900 dark:text-white">
                          المواقع والموديلات والأنواع — شامل (Excel)
                        </span>
                        <span className="block text-[13px] text-slate-600 dark:text-slate-300">
                          تقرير تفصيلي لكافة المواقع ({availableLocationsForModels.length} موقع)
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportExcel}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-950/40 text-right flex items-start gap-2.5 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="block text-[13px] font-bold text-slate-900 dark:text-white">
                          التقرير الإحصائي الشامل للأسطول (Excel)
                        </span>
                        <span className="block text-[13px] text-slate-600 dark:text-slate-300">
                          الملخص العام · المواقع · الموديلات · تفاصيل الأسطول
                        </span>
                      </div>
                    </button>

                    {onNavigateToReports && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          onNavigateToReports();
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-right flex items-start gap-2.5 transition-colors cursor-pointer border-t border-border/60 mt-1 pt-2.5"
                      >
                        <FileText className="w-4 h-4 text-[#2563EB] dark:text-sky-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="block text-[13px] font-bold text-slate-900 dark:text-white">
                            التقرير التشغيلي الشامل (Word .docx)
                          </span>
                          <span className="block text-[13px] text-slate-600 dark:text-slate-300">
                            وثيقة رسمية متكاملة · مدير النظام فقط
                          </span>
                        </div>
                      </button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* 2. Single-Line Exit & Re-entry Visa Expiry Alert Banner (hidden when empty or non-admin) */}
      {expiringVisaCount > 0 && isAdmin && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl px-4 py-2 flex items-center justify-between gap-3 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span className="text-[13px] font-bold text-amber-950 dark:text-amber-100 truncate">
              تأشيرات خروج وعودة تنتهي خلال <span dir="ltr" className="font-mono tabular-nums">{effectiveReminderDays}</span> أيام
              <span className="mx-1.5 text-amber-600 dark:text-amber-400" aria-hidden="true">·</span>
              <span dir="ltr" className="font-mono tabular-nums font-black text-amber-900 dark:text-amber-200">
                {expiringVisaCount}
              </span>{' '}
              {expiringVisaCount === 1 ? 'حالة' : 'حالات'}
            </span>
          </div>

          {onNavigateToExpiringVisas && (
            <button
              type="button"
              onClick={onNavigateToExpiringVisas}
              className="min-h-[30px] px-3.5 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-[13px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              عرض
            </button>
          )}
        </motion.div>
      )}

      {/* 3. Four Clickable KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 xl:gap-3 shrink-0">
        {/* Card 1: الأسطول */}
        <button
          type="button"
          onClick={onNavigateToFleet}
          className="bg-surface px-4 py-3 xl:py-3.5 rounded-xl border border-border hover:border-primary/50 text-right flex flex-col justify-between gap-2 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[14px] font-bold text-slate-700 dark:text-slate-200">الأسطول</span>
            <Bus className="w-4 h-4 text-primary dark:text-sky-400 shrink-0" />
          </div>
          <div className="text-2xl xl:text-[28px] font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none" dir="ltr">
            <AnimatedNumber value={totalBuses} />
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px] text-slate-700 dark:text-slate-300 pt-1.5 border-t border-border/60 w-full">
            <span className="truncate font-medium">
              جاهزة <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{activeBusesCount}</span>
              {' · '}
              صيانة <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400" dir="ltr">{maintenanceBusesCount}</span>
            </span>
            <span className="text-primary dark:text-sky-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
          </div>
        </button>

        {/* Card 2: السائقون */}
        <button
          type="button"
          onClick={onNavigateToDrivers}
          className="bg-surface px-4 py-3 xl:py-3.5 rounded-xl border border-border hover:border-indigo-400 text-right flex flex-col justify-between gap-2 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/40"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[14px] font-bold text-slate-700 dark:text-slate-200">السائقون</span>
            <Users className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
          </div>
          <div className="text-2xl xl:text-[28px] font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none" dir="ltr">
            <AnimatedNumber value={driverStats.total} />
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px] text-slate-700 dark:text-slate-300 pt-1.5 border-t border-border/60 w-full">
            <span className="truncate font-medium">
              نشط <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{driverStats.active}</span>
              {' · '}
              عمال الرقابة <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300" dir="ltr">{workersCount || workers.length}</span>
            </span>
            <span className="text-indigo-700 dark:text-indigo-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
          </div>
        </button>

        {/* Card 3: حافلات في الصيانة (Single source of Technical Readiness rate on Dashboard) */}
        <button
          type="button"
          onClick={onNavigateToFleet}
          className="bg-surface px-4 py-3 xl:py-3.5 rounded-xl border border-border hover:border-rose-400 text-right flex flex-col justify-between gap-2 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/40"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[14px] font-bold text-slate-700 dark:text-slate-200">حافلات في الصيانة</span>
            <Wrench className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          </div>
          <div className={`text-2xl xl:text-[28px] font-black font-mono tabular-nums leading-none ${maintenanceBusesCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`} dir="ltr">
            <AnimatedNumber value={maintenanceBusesCount} />
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px] text-slate-700 dark:text-slate-300 pt-1.5 border-t border-border/60 w-full">
            <span className="truncate font-medium">
              الجاهزية{' '}
              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white" dir="ltr">
                {readinessScoreText}%
              </span>
              {' · '}
              {maintenanceBusesCount > 0 ? `من أصل ${totalBuses}` : 'جاهزية كاملة'}
            </span>
            <span className="text-rose-700 dark:text-rose-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
          </div>
        </button>

        {/* Card 4: المواقع */}
        <button
          type="button"
          onClick={onNavigateToLocations}
          className="bg-surface px-4 py-3 xl:py-3.5 rounded-xl border border-border hover:border-amber-400 text-right flex flex-col justify-between gap-2 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40"
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[14px] font-bold text-slate-700 dark:text-slate-200">المواقع</span>
            <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>
          <div className="text-2xl xl:text-[28px] font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none" dir="ltr">
            <AnimatedNumber value={Object.keys(locationCounts).length} />
          </div>
          <div className="flex items-center justify-between gap-2 text-[13px] text-slate-700 dark:text-slate-300 pt-1.5 border-t border-border/60 w-full">
            <span className="truncate font-medium" title={topLocation}>
              الأكثر: <span className="font-bold text-slate-900 dark:text-white">{topLocation}</span>
            </span>
            <span className="text-amber-700 dark:text-amber-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
          </div>
        </button>
      </div>

      {/* 4. Driver Response Form Row */}
      <div className="bg-surface px-4 py-2.5 rounded-xl border border-border flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {canAccessDriverResponse ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (onOpenResponsePage) {
                    onOpenResponsePage();
                  } else {
                    window.location.search = '?action=driver-response';
                  }
                }}
                className="min-h-[38px] px-4 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-[13px] font-bold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-4 h-4 shrink-0" />
                <span>نموذج تسجيل رد وحركة السائق</span>
              </button>
              <button
                type="button"
                onClick={handleCopyResponseLink}
                className="min-h-[38px] px-3.5 py-1.5 bg-background hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-border rounded-xl text-[13px] font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                title="نسخ رابط نموذج رد السائق"
                aria-label="نسخ رابط نموذج رد السائق"
              >
                {copiedResponseLink ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                <span>{copiedResponseLink ? 'تم النسخ' : 'نسخ الرابط'}</span>
              </button>
            </>
          ) : (
            <span className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
              اختر أي بطاقة أعلاه أو أحد السجلات أدناه لفتح التفاصيل الكاملة.
            </span>
          )}
        </div>

        <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
          ردود السائقين المسجلة:{' '}
          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white" dir="ltr">
            {driverResponses.length}
          </span>
        </div>
      </div>

      {/* 5. Three Equal-Height Side-by-Side Panels Filling Remaining Screen Height */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5 xl:gap-3 lg:flex-1 lg:min-h-0">
        {/* Panel A: التأشيرات المنتهية قريباً */}
        <section
          aria-label="التأشيرات المنتهية قريباً"
          className="bg-surface rounded-xl border border-border flex flex-col min-h-0 lg:overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-[14px] font-black text-slate-900 dark:text-white truncate">
                التأشيرات المنتهية قريباً
              </h3>
              {isAdmin && (
                <span className="font-mono tabular-nums text-[13px] font-bold text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                  ({expiringVisaDrivers.length})
                </span>
              )}
            </div>
            {isAdmin && onNavigateToExpiringVisas && (
              <button
                type="button"
                onClick={onNavigateToExpiringVisas}
                className="text-[13px] font-bold text-primary dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                عرض الكل
              </button>
            )}
          </div>

          <div
            ref={panelListMeasureRef}
            className="flex-1 min-h-0 overflow-hidden divide-y divide-border/60"
          >
            {!isAdmin ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center p-5 text-center gap-2">
                <Shield className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  تفاصيل تأشيرات الخروج والعودة متاحة لمدير النظام فقط.
                </p>
              </div>
            ) : visibleExpiringVisas.length === 0 ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center p-5 text-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  لا توجد تأشيرات خروج وعودة تنتهي خلال {effectiveReminderDays} أيام.
                </p>
              </div>
            ) : (
              visibleExpiringVisas.map(({ driver, visaInfo }) => {
                const days = visaInfo.daysRemaining;
                const isExpired = days !== null && days < 0;
                const isToday = days === 0;
                const daysText =
                  days === null
                    ? 'غير محدد'
                    : isExpired
                      ? `منتهية منذ ${Math.abs(days)} يوم`
                      : isToday
                        ? 'تنتهي اليوم'
                        : `متبقي ${days} ${days === 1 ? 'يوم' : days <= 10 ? 'أيام' : 'يوماً'}`;

                return (
                  <button
                    key={driver.id}
                    type="button"
                    onClick={onNavigateToExpiringVisas || onNavigateToDrivers}
                    className="w-full h-[50px] px-4 flex flex-col justify-center gap-0.5 text-right hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 w-full min-w-0">
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                        {driver.fullName || 'سائق غير محدد'}
                      </span>
                      <span
                        className={`text-[13px] font-bold whitespace-nowrap shrink-0 ${
                          isExpired || isToday
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {daysText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 w-full text-[13px] text-slate-600 dark:text-slate-300">
                      <span className="truncate">{driver.nationality || 'غير محدد'}</span>
                      <span className="font-mono tabular-nums shrink-0" dir="ltr">
                        {visaInfo.expiryDate || '—'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Panel B: الحافلات في الصيانة */}
        <section
          aria-label="الحافلات في الصيانة"
          className="bg-surface rounded-xl border border-border flex flex-col min-h-0 lg:overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Wrench className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <h3 className="text-[14px] font-black text-slate-900 dark:text-white truncate">
                الحافلات في الصيانة
              </h3>
              <span className="font-mono tabular-nums text-[13px] font-bold text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                ({maintenanceBuses.length})
              </span>
            </div>
            {onNavigateToFleet && (
              <button
                type="button"
                onClick={onNavigateToFleet}
                className="text-[13px] font-bold text-primary dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                عرض الكل
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-hidden divide-y divide-border/60">
            {visibleMaintenanceBuses.length === 0 ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center p-5 text-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  لا توجد حافلات تحت الصيانة حالياً.
                </p>
              </div>
            ) : (
              visibleMaintenanceBuses.map((bus) => {
                const locName = normalizeBusLocation(bus.location);
                return (
                  <button
                    key={bus.id}
                    type="button"
                    onClick={onNavigateToFleet}
                    className="w-full h-[50px] px-4 flex flex-col justify-center gap-0.5 text-right hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 w-full min-w-0">
                      <span className="text-[13px] font-black text-slate-900 dark:text-white font-mono tabular-nums shrink-0" dir="ltr">
                        {bus.operationalNumber || '—'}
                      </span>
                      <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 truncate" dir="ltr">
                        {bus.plateNumber || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 w-full text-[13px] text-slate-600 dark:text-slate-300">
                      <span className="truncate" title={locName}>{locName}</span>
                      {bus.technicalStatus && (
                        <span className="text-rose-700 dark:text-rose-400 font-bold whitespace-nowrap shrink-0">
                          {bus.technicalStatus}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Panel C: أكبر المواقع */}
        <section
          aria-label="أكبر المواقع"
          className="bg-surface rounded-xl border border-border flex flex-col min-h-0 lg:overflow-hidden"
        >
          <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-[14px] font-black text-slate-900 dark:text-white truncate">
                أكبر المواقع
              </h3>
              <span className="font-mono tabular-nums text-[13px] font-bold text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                ({locationData.length})
              </span>
            </div>
            {onNavigateToLocations && (
              <button
                type="button"
                onClick={onNavigateToLocations}
                className="text-[13px] font-bold text-primary dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                عرض الكل
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-hidden divide-y divide-border/60">
            {visibleTopLocations.length === 0 ? (
              <div className="h-full min-h-[140px] flex flex-col items-center justify-center p-5 text-center gap-2">
                <MapPin className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  لا توجد مواقع مسجلة حالياً.
                </p>
              </div>
            ) : (
              visibleTopLocations.map((loc, idx) => {
                const widthPct = Math.max(4, Math.round((loc.value / maxLocationCount) * 100));
                return (
                  <button
                    key={loc.name}
                    type="button"
                    onClick={() => setSelectedLocation(loc.name)}
                    className="w-full h-[50px] px-4 flex flex-col justify-center gap-1.5 text-right hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 w-full min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[13px] font-bold text-slate-500 dark:text-slate-400 w-5 shrink-0 text-center" dir="ltr">
                          {idx + 1}
                        </span>
                        <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate" title={loc.name}>
                          {loc.name}
                        </span>
                      </div>
                      <span className="text-[13px] font-black text-primary dark:text-sky-300 whitespace-nowrap shrink-0">
                        <span className="font-mono tabular-nums" dir="ltr">{loc.value}</span> حافلة
                      </span>
                    </div>
                    <div className="w-full h-1 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500/85 dark:bg-amber-400/85 rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>

      </div>

      {/* ============================================================== */}
      {/* Section 1: إحصائيات الأسطول والموديلات                         */}
      {/* ============================================================== */}
      <section aria-label="إحصائيات الأسطول والموديلات" className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-lg font-black text-slate-900 dark:text-white font-cairo flex items-center gap-2">
              <Bus className="w-5 h-5 text-primary dark:text-sky-400 shrink-0" />
              <span>إحصائيات الأسطول والموديلات</span>
            </h2>
            <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>إجمالي الحافلات: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{totalBuses}</strong></span>
              <span aria-hidden="true">·</span>
              <span>جاهزة للعمل: <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400" dir="ltr">{activeBusesCount}</strong></span>
              <span aria-hidden="true">·</span>
              <span>صيانة / متوقفة: <strong className="font-mono tabular-nums text-rose-700 dark:text-rose-400" dir="ltr">{maintenanceBusesCount}</strong></span>
            </p>
          </div>
          {onNavigateToFleet && (
            <button
              type="button"
              onClick={onNavigateToFleet}
              className="min-h-[38px] px-4 py-1.5 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-border rounded-xl text-[13px] font-bold text-primary dark:text-sky-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              فتح صفحة الأسطول الكاملة ←
            </button>
          )}
        </div>

        {/* 1.1 متوسط عمر الأسطول */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary dark:text-sky-400 shrink-0" />
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                متوسط عمر الأسطول
              </h3>
            </div>
            <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              محسوب من <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white" dir="ltr">{fleetAgeStats.validCount}</span> حافلة بسنة صنع مسجلة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-background border border-border flex flex-col justify-between gap-1">
              <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">متوسط العمر</span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black font-mono tabular-nums text-primary dark:text-sky-400" dir="ltr">
                  {fleetAgeStats.avgAge}
                </span>
                <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">سنة</span>
              </div>
              <span className="text-[13px] text-slate-600 dark:text-slate-300 font-medium">
                مقارنة بسنة <span className="font-mono tabular-nums" dir="ltr">{fleetAgeStats.currentYear}</span>
              </span>
            </div>

            <div className="p-4 rounded-xl bg-background border border-border flex flex-col justify-between gap-1">
              <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">حافلات حديثة (≤ 3 سنوات)</span>
              <span className="text-2xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400" dir="ltr">
                <AnimatedNumber value={fleetAgeStats.newCount} />
              </span>
              <span className="text-[13px] text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums font-bold" dir="ltr">{fleetAgeStats.newPct}%</span> من الأسطول
              </span>
            </div>

            <div className="p-4 rounded-xl bg-background border border-border flex flex-col justify-between gap-1">
              <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">متوسطة العمر (4 - 7 سنوات)</span>
              <span className="text-2xl font-black font-mono tabular-nums text-primary dark:text-sky-400" dir="ltr">
                <AnimatedNumber value={fleetAgeStats.midCount} />
              </span>
              <span className="text-[13px] text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums font-bold" dir="ltr">{fleetAgeStats.midPct}%</span> من الأسطول
              </span>
            </div>

            <div className="p-4 rounded-xl bg-background border border-border flex flex-col justify-between gap-1">
              <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">قديمة (&gt; 7 سنوات)</span>
              <span className="text-2xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400" dir="ltr">
                <AnimatedNumber value={fleetAgeStats.oldCount} />
              </span>
              <span className="text-[13px] text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums font-bold" dir="ltr">{fleetAgeStats.oldPct}%</span> من الأسطول
              </span>
            </div>
          </div>
        </div>

        {/* 1.2 سنوات الصنع والماركات */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                {chartTab === 'year' ? 'توزيع الحافلات حسب سنة الصنع' : 'توزيع الحافلات حسب الشركة المصنعة'}
              </h3>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                مقارنة عددية شاملة لتحديثات ومواصفات الأسطول
                {' · '}
                إجمالي الحافلات:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                  {chartTab === 'year'
                    ? modelData.reduce((sum, item) => sum + item.count, 0)
                    : manufacturerData.reduce((sum, item) => sum + item.count, 0)}
                </strong>
              </p>
            </div>
            <div className="flex items-center p-0.5 bg-background rounded-lg border border-border self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartTab('year')}
                className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                  chartTab === 'year'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                سنوات الصنع
              </button>
              <button
                type="button"
                onClick={() => setChartTab('brand')}
                className={`px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                  chartTab === 'brand'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                الماركات
              </button>
            </div>
          </div>

          <div className="h-[360px] w-full min-w-0 overflow-hidden" dir="ltr">
            {chartTab === 'year' ? (
              modelData.length === 0 ? (
                <div className="h-full flex items-center justify-center" dir="rtl">
                  <p className="text-[14px] font-bold text-slate-600 dark:text-slate-300">لا توجد بيانات</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={modelData} margin={{ top: 28, right: 16, left: 0, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} vertical={false} />
                    <XAxis
                      dataKey="year"
                      stroke="#64748b"
                      fontSize={13}
                      fontWeight="bold"
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#64748b"
                      fontSize={13}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      formatter={(val: any) => [val, 'عدد الحافلات']}
                      labelFormatter={(label: any) => `سنة الصنع: ${label}`}
                      contentStyle={{
                        backgroundColor: 'var(--color-surface)',
                        borderRadius: '10px',
                        border: '1px solid var(--color-border)',
                        fontSize: '13px',
                        fontWeight: 'bold',
                        color: 'var(--color-text-main)',
                        direction: 'rtl',
                        textAlign: 'right'
                      }}
                    />
                    <Bar dataKey="count" name="عدد الحافلات" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {modelData.map((_, idx) => (
                        <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                      ))}
                      <LabelList
                        dataKey="count"
                        position="top"
                        className="fill-slate-800 dark:fill-slate-100"
                        style={{ fontSize: 13, fontWeight: 700 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )
            ) : manufacturerData.length === 0 ? (
              <div className="h-full flex items-center justify-center" dir="rtl">
                <p className="text-[14px] font-bold text-slate-600 dark:text-slate-300">لا توجد بيانات</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={manufacturerData}
                    dataKey="count"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={62}
                    outerRadius={112}
                    paddingAngle={2}
                  >
                    {manufacturerData.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any, name: any) => [val, name]}
                    contentStyle={{
                      backgroundColor: 'var(--color-surface)',
                      borderRadius: '10px',
                      border: '1px solid var(--color-border)',
                      fontSize: '13px',
                      fontWeight: 'bold',
                      color: 'var(--color-text-main)',
                      direction: 'rtl',
                      textAlign: 'right'
                    }}
                  />
                  <Legend
                    verticalAlign="bottom"
                    formatter={(val: string, entry: any) => (
                      <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 mx-1.5">
                        {val}{' '}
                        <span className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                          ({entry?.payload?.count ?? 0})
                        </span>
                      </span>
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 1.3 توزيع الموديلات حسب الموقع */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                توزيع الموديلات حسب الموقع
              </h3>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                الموقع المعروض: <strong className="text-slate-900 dark:text-white">{modelsInSelectedLocation.selectedLocationName}</strong> · استخدم زر «تصدير» بالأعلى لتنزيل ملف Excel.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="model-loc-filter" className="text-[13px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                الموقع:
              </label>
              <select
                id="model-loc-filter"
                value={modelLocationFilter}
                onChange={(e) => setModelLocationFilter(e.target.value)}
                className="bg-background border border-border rounded-lg px-3 py-1.5 text-[13px] font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer max-w-full"
              >
                <option value="all">جميع المواقع ({totalBuses})</option>
                {availableLocationsForModels.map((loc) => (
                  <option key={loc.name} value={loc.name}>
                    {loc.name} ({loc.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {modelsInSelectedLocation.models.length === 0 ? (
            <EmptyState
              icon={Bus}
              title="لا توجد موديلات مسجلة"
              description="لا توجد حافلات مطابقة للموقع المحدد."
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {modelsInSelectedLocation.models.map((item) => (
                <div
                  key={item.model}
                  className="p-4 rounded-xl bg-background border border-border flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-black font-mono text-slate-900 dark:text-white" dir="ltr">
                      {item.model}
                    </span>
                    <span className="text-[13px] font-mono tabular-nums font-bold text-primary dark:text-sky-400" dir="ltr">
                      {item.percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                      {item.count}
                    </span>
                    <span className="text-[13px] text-slate-600 dark:text-slate-300 font-medium truncate">
                      {item.categories.slice(0, 2).join(' · ') || 'حافلة'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${Math.min(100, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ============================================================== */}
      {/* Section 2: إحصائيات السائقين                                   */}
      {/* ============================================================== */}
      <section aria-label="إحصائيات السائقين" className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-lg font-black text-slate-900 dark:text-white font-cairo flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-700 dark:text-indigo-400 shrink-0" />
              <span>إحصائيات السائقين</span>
            </h2>
            <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>إجمالي السائقين المحتسبين: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{driverStats.total}</strong></span>
              <span aria-hidden="true">·</span>
              <span>عمال الرقابة: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{workersCount || workers.length}</strong></span>
            </p>
          </div>
          {onNavigateToDrivers && (
            <button
              type="button"
              onClick={onNavigateToDrivers}
              className="min-h-[38px] px-4 py-1.5 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-border rounded-xl text-[13px] font-bold text-primary dark:text-sky-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              فتح سجل السائقين الكامل ←
            </button>
          )}
        </div>

        {/* 2.1 الحالة التشغيلية للسائقين (4 بطاقات) */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-3">
          <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
            الحالة التشغيلية للسائقين
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={onNavigateToDrivers}
              className="p-4 rounded-xl bg-background border border-border hover:border-emerald-400 text-right flex flex-col gap-1 transition-colors cursor-pointer"
            >
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">نشط بالخدمة</span>
              <span className="text-2xl font-black font-mono tabular-nums text-emerald-700 dark:text-emerald-400" dir="ltr">
                <AnimatedNumber value={driverStats.active} />
              </span>
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">على رأس العمل</span>
            </button>

            <button
              type="button"
              onClick={onNavigateToDrivers}
              className="p-4 rounded-xl bg-background border border-border hover:border-amber-400 text-right flex flex-col gap-1 transition-colors cursor-pointer"
            >
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">في إجازة</span>
              <span className="text-2xl font-black font-mono tabular-nums text-amber-700 dark:text-amber-400" dir="ltr">
                <AnimatedNumber value={driverStats.onLeave} />
              </span>
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">خروج وعودة / إجازة</span>
            </button>

            <button
              type="button"
              onClick={onNavigateToDrivers}
              className="p-4 rounded-xl bg-background border border-border hover:border-primary/50 text-right flex flex-col gap-1 transition-colors cursor-pointer"
            >
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">مرتبطون بالرقابة</span>
              <span className="text-2xl font-black font-mono tabular-nums text-primary dark:text-sky-400" dir="ltr">
                <AnimatedNumber value={driverStats.activeInMonitoring} />
              </span>
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">سائقون لديهم موقع فعال</span>
            </button>

            <button
              type="button"
              onClick={onNavigateToDrivers}
              className="p-4 rounded-xl bg-background border border-border hover:border-rose-400 text-right flex flex-col gap-1 transition-colors cursor-pointer"
            >
              <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">خروج نهائي / مستبعد</span>
              <span className="text-2xl font-black font-mono tabular-nums text-rose-700 dark:text-rose-400" dir="ltr">
                <AnimatedNumber value={companyDrivers.filter(d => !isCountedDriver(d, workers)).length} />
              </span>
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">مؤرشف خارج الإجمالي</span>
            </button>
          </div>
        </div>

        {/* 2.2 الصفة النظامية للسائقين (مقيم / موسمي) */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border">
          <div
            onClick={onNavigateToDrivers}
            className={`flex flex-col justify-between gap-4 ${onNavigateToDrivers ? 'cursor-pointer hover:opacity-95 transition-opacity' : ''}`}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary dark:text-sky-400 shrink-0" />
                <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                  الصفة النظامية للسائقين
                </h3>
              </div>
              <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">
                الإجمالي: <span className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{driverStats.total}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-background border border-border flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">سائق مقيم</span>
                  <span className="text-[13px] font-mono tabular-nums font-bold text-primary dark:text-sky-400" dir="ltr">
                    {driverStats.total > 0 ? Math.round((driverStats.resident / driverStats.total) * 100) : 0}%
                  </span>
                </div>
                <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                  <AnimatedNumber value={driverStats.resident} />
                </div>
                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-500"
                    style={{ width: `${driverStats.total > 0 ? (driverStats.resident / driverStats.total) * 100 : 0}%` }}
                  />
                </div>
              </div>

              <div className="p-4 rounded-lg bg-background border border-border flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200">سائق موسمي</span>
                  <span className="text-[13px] font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400" dir="ltr">
                    {driverStats.total > 0 ? Math.round((driverStats.seasonal / driverStats.total) * 100) : 0}%
                  </span>
                </div>
                <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                  <AnimatedNumber value={driverStats.seasonal} />
                </div>
                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 rounded-full transition-all duration-500"
                    style={{ width: `${driverStats.total > 0 ? (driverStats.seasonal / driverStats.total) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 2.3 مسارات العمل التشغيلية للسائقين */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-primary dark:text-sky-400 shrink-0" />
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                مسارات العمل التشغيلية للسائقين
              </h3>
            </div>
            <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">
              5 مسارات نشطة
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            {[
              {
                id: 'labor',
                title: 'نقل عمال',
                subtitle: 'الرقابة والمتابعة',
                stats: driverStats.laborTransport,
                icon: Layers,
                barClass: 'bg-sky-600',
                accentClass: 'text-sky-700 dark:text-sky-400',
              },
              {
                id: 'school',
                title: 'النقل المدرسي',
                subtitle: 'مدارس وجامعات',
                stats: driverStats.schoolTransport,
                icon: GraduationCap,
                barClass: 'bg-rose-600',
                accentClass: 'text-rose-700 dark:text-rose-400',
              },
              {
                id: 'umrah',
                title: 'عمرة',
                subtitle: 'ضيوف الرحمن',
                stats: driverStats.umrah,
                icon: Building2,
                barClass: 'bg-emerald-600',
                accentClass: 'text-emerald-700 dark:text-emerald-400',
              },
              {
                id: 'syria',
                title: 'النقل الدولي سوريا',
                subtitle: 'رحلات دولية',
                stats: driverStats.intlSyria,
                icon: Globe,
                barClass: 'bg-amber-600',
                accentClass: 'text-amber-700 dark:text-amber-400',
              },
              {
                id: 'yemen',
                title: 'النقل الدولي اليمن',
                subtitle: 'رحلات دولية',
                stats: driverStats.intlYemen,
                icon: Globe,
                barClass: 'bg-indigo-600',
                accentClass: 'text-indigo-700 dark:text-indigo-400',
              },
            ].map((path) => {
              const PathIcon = path.icon;
              const pct = driverStats.total > 0 ? Math.round((path.stats.total / driverStats.total) * 100) : 0;
              const resPct = path.stats.total > 0 ? Math.round((path.stats.resident / path.stats.total) * 100) : 0;
              const seaPct = path.stats.total > 0 ? Math.round((path.stats.seasonal / path.stats.total) * 100) : 0;
              const isTooltipOpen = activePathTooltip === path.id;

              return (
                <div
                  key={path.id}
                  onClick={onNavigateToDrivers}
                  onMouseLeave={() => isTooltipOpen && setActivePathTooltip(null)}
                  className={`relative p-4 rounded-xl bg-background border border-border hover:border-primary/40 flex flex-col justify-between gap-3 transition-colors ${onNavigateToDrivers ? 'cursor-pointer' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PathIcon className={`w-4 h-4 shrink-0 ${path.accentClass}`} />
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">{path.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePathTooltip(isTooltipOpen ? null : path.id);
                      }}
                      onMouseEnter={() => setActivePathTooltip(path.id)}
                      className="p-1 text-slate-500 dark:text-slate-400 hover:text-primary rounded-md transition-colors cursor-pointer shrink-0"
                      aria-label={`تفاصيل ${path.title}`}
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                      <AnimatedNumber value={path.stats.total} />
                    </span>
                    <span className={`text-[13px] font-mono tabular-nums font-bold ${path.accentClass}`} dir="ltr">
                      {pct}%
                    </span>
                  </div>

                  <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className={`h-full rounded-full transition-all duration-500 ${path.barClass}`} style={{ width: `${pct}%` }} />
                  </div>

                  <div className="flex items-center justify-between text-[13px] font-bold text-slate-600 dark:text-slate-300">
                    <span>مقيم: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{path.stats.resident}</strong></span>
                    <span>موسمي: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{path.stats.seasonal}</strong></span>
                  </div>

                  {isTooltipOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute inset-x-2 bottom-2 z-20 p-2.5 rounded-lg bg-slate-900 text-white text-[13px] shadow-lg space-y-1"
                    >
                      <div className="font-bold text-sky-300 flex items-center justify-between gap-2">
                        <span className="truncate">{path.title}</span>
                        <span className="shrink-0">{path.subtitle}</span>
                      </div>
                      <div className="flex justify-between font-mono tabular-nums text-[13px]">
                        <span>مقيم: {path.stats.resident} ({resPct}%)</span>
                        <span>موسمي: {path.stats.seasonal} ({seaPct}%)</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 2.4 السائقون حسب الجنسية */}
        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                السائقون حسب الجنسية
              </h3>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white" dir="ltr">{currentNationalityList.length}</span> جنسيات مسجلة
                {currentNationalityList.length > 0 && (
                  <>
                    {' · '}
                    الأكثر عدداً:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {currentNationalityList[0].nationality} (<span className="font-mono tabular-nums" dir="ltr">{currentNationalityList[0].count}</span>)
                    </strong>
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center p-0.5 bg-background rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setDriverNationalityChartMode('bar')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                    driverNationalityChartMode === 'bar'
                      ? 'bg-primary text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>أعمدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDriverNationalityChartMode('donut')}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-bold transition-colors cursor-pointer ${
                    driverNationalityChartMode === 'donut'
                      ? 'bg-primary text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <PieChartIcon className="w-4 h-4" />
                  <span>دائري</span>
                </button>
              </div>

              {currentNationalityList.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllNationalities(prev => !prev)}
                  className="px-3 py-1.5 bg-background hover:bg-slate-100 dark:hover:bg-slate-800 border border-border rounded-lg text-[13px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  {showAllNationalities ? 'عرض أعلى 8' : `عرض الكل (${currentNationalityList.length})`}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'all', label: 'جميع المسارات', count: driverNationalityData.totalAll },
              { key: 'نقل عمال', label: 'نقل عمال', count: driverNationalityData.opMap['نقل عمال']?.total || 0 },
              { key: 'عمرة', label: 'عمرة', count: driverNationalityData.opMap['عمرة']?.total || 0 },
              { key: 'النقل المدرسي', label: 'النقل المدرسي', count: driverNationalityData.opMap['النقل المدرسي']?.total || 0 },
              { key: 'النقل الدولي سوريا', label: 'دولي سوريا', count: driverNationalityData.opMap['النقل الدولي سوريا']?.total || 0 },
              { key: 'النقل الدولي اليمن', label: 'دولي اليمن', count: driverNationalityData.opMap['النقل الدولي اليمن']?.total || 0 },
            ].map((op) => {
              const isSelected = driverOpChartFilter === op.key;
              return (
                <button
                  key={op.key}
                  type="button"
                  onClick={() => {
                    setDriverOpChartFilter(op.key as any);
                    setSelectedNationalityKey(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[13px] font-bold border transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? 'bg-[#0A1A33] dark:bg-sky-600 text-white border-[#0A1A33] dark:border-sky-600'
                      : 'bg-background text-slate-800 dark:text-slate-200 border-border hover:border-primary/40'
                  }`}
                >
                  <span>{op.label}</span>
                  <span className={`font-mono tabular-nums text-[13px] ${isSelected ? 'text-white/90' : 'text-slate-600 dark:text-slate-300'}`} dir="ltr">
                    {op.count}
                  </span>
                </button>
              );
            })}
          </div>

          {displayedNationalityList.length === 0 ? (
            <div className="py-12 flex items-center justify-center">
              <EmptyState
                icon={Users}
                title="لا توجد بيانات"
                description="لا يوجد سائقون مسجلون في مسار العمل المحدد."
              />
            </div>
          ) : (
            <div
              className="w-full min-w-0 overflow-hidden"
              style={{ height: driverNationalityChartMode === 'bar' ? `${nationalityChartHeight}px` : '340px' }}
              dir="ltr"
            >
              {driverNationalityChartMode === 'bar' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={displayedNationalityList}
                    layout="vertical"
                    margin={{ top: 8, right: 92, left: 10, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis
                      type="number"
                      domain={[0, 'dataMax']}
                      ticks={nationalityXAxisTicks}
                      allowDecimals={false}
                      stroke="#64748b"
                      fontSize={13}
                      tickLine={false}
                    />
                    <YAxis
                      dataKey="nationality"
                      type="category"
                      width={96}
                      stroke="#64748b"
                      fontSize={13}
                      fontWeight="bold"
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload as (typeof displayedNationalityList)[number];
                        return (
                          <div className="bg-surface border border-border rounded-xl px-3.5 py-2.5 shadow-lg text-right text-[13px] space-y-1" dir="rtl">
                            <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{item.flag}</span>
                              <span>{item.nationality}</span>
                            </div>
                            <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              العدد: <strong>{item.count}</strong> ({item.percentage.toFixed(1)}%)
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              مقيم: <strong className="font-mono">{item.resident}</strong> · موسمي: <strong className="font-mono">{item.seasonal}</strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="count"
                      radius={[0, 6, 6, 0]}
                      maxBarSize={30}
                      onClick={(data) => {
                        if (data && data.nationality) {
                          setSelectedNationalityKey(prev => prev === data.nationality ? null : data.nationality);
                        }
                      }}
                      className="cursor-pointer"
                    >
                      {displayedNationalityList.map((entry) => (
                        <Cell
                          key={entry.nationality}
                          fill={entry.color}
                          opacity={selectedNationalityKey && selectedNationalityKey !== entry.nationality ? 0.35 : 1}
                        />
                      ))}
                      <LabelList
                        dataKey="count"
                        position="right"
                        formatter={(value: any) => {
                          const num = Number(value) || 0;
                          const pct = activeFilterTotal > 0 ? ((num / activeFilterTotal) * 100).toFixed(1) : '0';
                          return `${num} (${pct}%)`;
                        }}
                        style={{ fill: '#64748b', fontSize: 13, fontWeight: 700 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={displayedNationalityList}
                      dataKey="count"
                      nameKey="nationality"
                      cx="50%"
                      cy="50%"
                      innerRadius={65}
                      outerRadius={112}
                      paddingAngle={2}
                      onClick={(data) => {
                        const nat = (data as any)?.nationality || (data as any)?.payload?.nationality || data?.name;
                        if (typeof nat === 'string' && nat) {
                          setSelectedNationalityKey(prev => prev === nat ? null : nat);
                        }
                      }}
                    >
                      {displayedNationalityList.map((entry) => (
                        <Cell
                          key={entry.nationality}
                          fill={entry.color}
                          opacity={selectedNationalityKey && selectedNationalityKey !== entry.nationality ? 0.35 : 1}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0].payload as (typeof displayedNationalityList)[number];
                        return (
                          <div className="bg-surface border border-border rounded-xl px-3.5 py-2.5 shadow-lg text-right text-[13px] space-y-1" dir="rtl">
                            <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{item.flag}</span>
                              <span>{item.nationality}</span>
                            </div>
                            <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                              العدد: <strong>{item.count}</strong> ({item.percentage.toFixed(1)}%)
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              مقيم: <strong className="font-mono">{item.resident}</strong> · موسمي: <strong className="font-mono">{item.seasonal}</strong>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      verticalAlign="bottom"
                      formatter={(value: string) => (
                        <span className="text-[13px] font-bold text-slate-700 dark:text-slate-200 mx-1">{value}</span>
                      )}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          )}

          {selectedNationalityRecord && (
            <div className="px-4 py-3 rounded-lg bg-background border border-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>{selectedNationalityRecord.flag}</span>
                  <span>{selectedNationalityRecord.nationality}</span>
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  الإجمالي: <strong className="font-mono tabular-nums" dir="ltr">{selectedNationalityRecord.count}</strong>{' '}
                  (<span className="font-mono tabular-nums" dir="ltr">{selectedNationalityRecord.percentage.toFixed(1)}%</span>)
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  مقيم: <strong className="font-mono tabular-nums" dir="ltr">{selectedNationalityRecord.resident}</strong>
                </span>
                <span className="text-slate-700 dark:text-slate-200">
                  موسمي: <strong className="font-mono tabular-nums" dir="ltr">{selectedNationalityRecord.seasonal}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNationalityKey(null)}
                className="text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================== */}
      {/* Section 3: إحصائيات المواقع                                    */}
      {/* ============================================================== */}
      <section aria-label="إحصائيات المواقع" className="space-y-4 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-lg font-black text-slate-900 dark:text-white font-cairo flex items-center gap-2">
              <MapPin className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>إحصائيات المواقع</span>
            </h2>
            <p className="text-[13px] font-medium text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>إجمالي المواقع: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{locationData.length}</strong></span>
              <span aria-hidden="true">·</span>
              <span>إجمالي الحافلات: <strong className="font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">{totalBuses}</strong></span>
            </p>
          </div>
          {onNavigateToLocations && (
            <button
              type="button"
              onClick={onNavigateToLocations}
              className="min-h-[38px] px-4 py-1.5 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-border rounded-xl text-[13px] font-bold text-primary dark:text-sky-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              فتح صفحة المواقع الكاملة ←
            </button>
          )}
        </div>

        <div className="bg-surface p-4 sm:p-5 rounded-xl border border-border space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-slate-900 dark:text-white font-cairo">
                توزيع الحافلات حسب المواقع الميدانية
              </h3>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                اضغط على أي موقع لعرض تفاصيل الحافلات المسجلة فيه
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none min-w-[180px]">
                <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={locSearch}
                  onChange={(e) => setLocSearch(e.target.value)}
                  placeholder="ابحث عن موقع..."
                  className="bg-background border border-border rounded-lg pr-9 pl-3 py-1.5 text-[13px] font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/20 w-full sm:w-52"
                />
              </div>

              <button
                type="button"
                onClick={() => setLocSort(prev => prev === 'value' ? 'name' : 'value')}
                className="px-3 py-1.5 bg-background hover:bg-slate-100 dark:hover:bg-slate-800 border border-border rounded-lg text-[13px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowUpDown className="w-4 h-4" />
                <span>{locSort === 'value' ? 'حسب العدد' : 'أبجدي'}</span>
              </button>

              <div className="flex items-center p-0.5 bg-background rounded-lg border border-border">
                <button
                  type="button"
                  onClick={() => setLocationViewMode('grid')}
                  className={`p-2 rounded-md cursor-pointer transition-colors ${locationViewMode === 'grid' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300'}`}
                  title="شبكة بطاقات"
                  aria-label="شبكة بطاقات"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLocationViewMode('barChart')}
                  className={`p-2 rounded-md cursor-pointer transition-colors ${locationViewMode === 'barChart' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300'}`}
                  title="مخطط أعمدة"
                  aria-label="مخطط أعمدة"
                >
                  <BarChart3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setLocationViewMode('pieChart')}
                  className={`p-2 rounded-md cursor-pointer transition-colors ${locationViewMode === 'pieChart' ? 'bg-primary text-white' : 'text-slate-600 dark:text-slate-300'}`}
                  title="مخطط دائري"
                  aria-label="مخطط دائري"
                >
                  <PieChartIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {filteredLocationData.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title="لا توجد مواقع مطابقة"
              description="جرّب مسح نص البحث لعرض جميع المواقع."
            />
          ) : locationViewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredLocationData.map((loc, idx) => {
                const pct = totalBuses > 0 ? (loc.value / totalBuses) * 100 : 0;
                const locName = loc.name?.trim() || 'في الشركة';
                const dotColor = COLORS[idx % COLORS.length];
                return (
                  <button
                    key={locName}
                    type="button"
                    onClick={() => setSelectedLocation(locName)}
                    className="p-4 rounded-xl bg-background border border-border hover:border-primary/50 text-right flex flex-col justify-between gap-2.5 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
                        <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">{locName}</span>
                      </div>
                      <span className="text-[13px] font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300 shrink-0" dir="ltr">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between w-full">
                      <span className="text-2xl font-black font-mono tabular-nums text-slate-900 dark:text-white" dir="ltr">
                        {loc.value}
                      </span>
                      <span className="text-[13px] font-bold text-primary dark:text-sky-400">عرض الحافلات ←</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: dotColor }} />
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {locationViewMode === 'barChart' ? (
                <div
                  className="w-full min-w-0 overflow-hidden"
                  style={{ height: `${Math.max(300, Math.min(filteredLocationData.length, 15) * 38)}px` }}
                  dir="ltr"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={filteredLocationData.slice(0, 15)}
                      layout="vertical"
                      margin={{ top: 5, right: 32, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} horizontal={false} />
                      <XAxis type="number" stroke="#64748b" fontSize={13} tickLine={false} axisLine={false} />
                      <YAxis
                        dataKey="name"
                        type="category"
                        width={110}
                        stroke="#64748b"
                        fontSize={13}
                        fontWeight="bold"
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-surface)',
                          borderRadius: '10px',
                          border: '1px solid var(--color-border)',
                          fontSize: '13px',
                          fontWeight: 'bold',
                          color: 'var(--color-text-main)'
                        }}
                      />
                      <Bar
                        dataKey="value"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={24}
                        onClick={(data) => {
                          if (data && data.name) setSelectedLocation(data.name);
                        }}
                        className="cursor-pointer"
                      >
                        {filteredLocationData.slice(0, 15).map((_, idx) => (
                          <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <>
                  <div className="h-[340px] w-full min-w-0 overflow-hidden" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={filteredLocationData.slice(0, 8)}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={65}
                          outerRadius={112}
                          paddingAngle={2}
                          onClick={(data) => {
                            if (data && data.name) setSelectedLocation(data.name);
                          }}
                        >
                          {filteredLocationData.slice(0, 8).map((_, idx) => (
                            <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--color-surface)',
                            borderRadius: '10px',
                            border: '1px solid var(--color-border)',
                            fontSize: '13px',
                            fontWeight: 'bold',
                            color: 'var(--color-text-main)'
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-3 border-t border-border">
                    {filteredLocationData.slice(0, 12).map((loc, idx) => {
                      const percentage = totalBuses > 0 ? (loc.value / totalBuses) * 100 : 0;
                      return (
                        <button
                          key={loc.name}
                          type="button"
                          onClick={() => setSelectedLocation(loc.name)}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-background border border-transparent hover:border-border transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                            <span className="text-[13px] font-bold text-slate-800 dark:text-slate-200 truncate">{loc.name}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[13px] font-bold text-slate-900 dark:text-white font-mono tabular-nums min-w-[2.25rem] text-left" dir="ltr">
                              {loc.value}
                            </span>
                            <span className="text-[13px] text-slate-600 dark:text-slate-300 font-mono tabular-nums min-w-[3.25rem] text-left" dir="ltr">
                              {percentage.toFixed(1)}%
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>


      {/* 6. Compact Official Supervision Footer */}
      <div className="px-4 py-1.5 xl:py-2 bg-surface rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[13px] shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-600 dark:text-slate-300">إشراف ومتابعة إدارة التشغيل:</span>
          <span
            className="text-base text-primary dark:text-sky-400 font-bold tracking-normal select-none inline-block leading-tight"
            style={{ fontFamily: "'Aref Ruqaa', cursive" }}
            title="إشراف ومتابعة إدارة التشغيل: الاستاذ عبد الحميد سالمة"
          >
            الاستاذ عبد الحميد سالمة
          </span>
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <span className="font-bold text-slate-600 dark:text-slate-300">إعداد وتدقيق:</span>
          <span
            className="text-base text-primary dark:text-sky-400 font-bold tracking-normal select-none inline-block leading-tight"
            style={{ fontFamily: "'Aref Ruqaa', cursive" }}
            title="إعداد وتدقيق: أحمد عبد الجليل"
          >
            أحمد عبد الجليل
          </span>
        </div>
      </div>

      {/* Elegant, interactive details modal for selected location */}
      <AnimatePresence>
        {selectedLocation && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setSelectedLocation(null)}
          >
            <motion.div 
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              className="bg-surface w-full max-w-6xl rounded-3xl border border-border/80 shadow-2xl overflow-hidden flex flex-col h-[88vh] text-right"
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="bg-slate-50 dark:bg-slate-900/80 border-b border-border/60 p-5 sm:p-6 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 bg-primary/10 rounded-2xl flex items-center justify-center text-primary shadow-xs">
                    <MapPin className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-text-main flex items-center gap-2 font-cairo">
                      <span>حافلات موقع:</span>
                      <span className="text-primary">{selectedLocation ? normalizeBusLocation(selectedLocation) : ''}</span>
                    </h3>
                    <p className="text-xs sm:text-sm text-text-muted font-bold mt-1">
                      يوجد {busesInSelectedLocation.length} حافلة مسجلة ميدانياً في هذا الموقع
                    </p>
                  </div>
                </div>

                <button 
                  onClick={() => setSelectedLocation(null)}
                  className="w-11 h-11 bg-white dark:bg-slate-800 border border-border hover:bg-slate-50 dark:hover:bg-slate-700 text-text-muted hover:text-text-main rounded-xl flex items-center justify-center transition-all cursor-pointer shadow-xs hover:scale-105"
                  title="إغلاق النافذة"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Filters Bar */}
              <div className="p-4 sm:p-5 border-b border-border/40 bg-white dark:bg-slate-900 flex flex-col md:flex-row items-stretch md:items-center gap-4 shrink-0">
                {/* Search field */}
                <div className="relative flex-1">
                  <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4" />
                  <input 
                    type="text"
                    placeholder="البحث بالرقم التشغيلي، رقم اللوحة، هاتف السائق، اسم السائق، الماركة..."
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    className="w-full pr-10 pl-4 py-2.5 bg-background border border-border rounded-xl text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all text-right"
                  />
                  {modalSearch && (
                    <button 
                      onClick={() => setModalSearch('')} 
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-xs bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-text-muted py-0.5 px-2 rounded-md font-bold transition-colors"
                    >
                      مسح
                    </button>
                  )}
                </div>

                {/* Category filter */}
                <div className="flex items-center gap-2 min-w-[200px]">
                  <span className="text-xs font-black text-text-muted shrink-0">الفئة:</span>
                  <select
                    value={modalCategoryFilter}
                    onChange={(e) => setModalCategoryFilter(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">كل الفئات ({uniqueCategories.length})</option>
                    {uniqueCategories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                {/* Status filter */}
                <div className="flex items-center gap-2 min-w-[200px]">
                  <span className="text-xs font-black text-text-muted shrink-0">الحالة:</span>
                  <select
                    value={modalStatusFilter}
                    onChange={(e) => setModalStatusFilter(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-background border border-border rounded-xl text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">كل الحالات ({uniqueStatuses.length})</option>
                    {uniqueStatuses.map(stat => (
                      <option key={stat} value={stat}>{stat}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Scrollable Buses List */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50/50 dark:bg-slate-950/30 custom-scrollbar">
                {filteredBusesInSelectedLocation.length === 0 ? (
                  <div className="max-w-lg mx-auto mt-8">
                    <EmptyState
                      icon={Bus}
                      title="لا توجد حافلات مطابقة"
                      description="جرّب تغيير الفلاتر أو كلمة البحث."
                      actionLabel={(modalSearch || modalCategoryFilter || modalStatusFilter) ? 'مسح الفلاتر' : undefined}
                      onAction={(modalSearch || modalCategoryFilter || modalStatusFilter) ? () => {
                        setModalSearch('');
                        setModalCategoryFilter('');
                        setModalStatusFilter('');
                      } : undefined}
                    />
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block overflow-hidden bg-white dark:bg-slate-900 border border-border rounded-2xl shadow-sm">
                      <table className="w-full text-right border-collapse">
                        <thead>
                          <tr className="bg-slate-100/90 dark:bg-slate-800/90 border-b border-border text-xs sm:text-sm font-black text-slate-700 dark:text-slate-200 uppercase">
                            <th className="px-5 py-4">الرقم التشغيلي</th>
                            <th className="px-5 py-4">رقم اللوحة وهاتف السائق</th>
                            <th className="px-5 py-4">الفئة</th>
                            <th className="px-5 py-4">الماركة / الموديل</th>
                            <th className="px-5 py-4">الحالة الفنية</th>
                            <th className="px-5 py-4 text-center">السائق النشط</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60 text-sm sm:text-base text-text-main">
                          {filteredBusesInSelectedLocation.map(bus => {
                            const busDrivers = getBusDrivers(bus);
                            const primaryDriver = busDrivers[0];
                            
                            let statusColor = 'bg-slate-100 text-slate-800 border-slate-200';
                            const status = bus.technicalStatus || '';
                            if (status.includes('ممتاز') || status.includes('جديد')) {
                              statusColor = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
                            } else if (status.includes('جيد جداً')) {
                              statusColor = 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800';
                            } else if (status.includes('جيد')) {
                              statusColor = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
                            } else if (status.includes('صيانة') || status.includes('متوقف') || status.includes('عطل')) {
                              statusColor = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
                            }

                            return (
                              <tr key={bus.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                                {/* 1. الرقم التشغيلي بخط كبير وواضح */}
                                <td className="px-5 py-4.5 font-black text-primary font-mono text-base sm:text-lg tabular-nums">
                                  #{bus.operationalNumber}
                                </td>

                                {/* 2. رقم اللوحة متضمناً مع رقم هاتف السائق */}
                                <td className="px-5 py-4.5">
                                  <div className="flex flex-col gap-1.5 items-start">
                                    {/* لوحة الحافلة بخط واضح ومكبر */}
                                    <div className="inline-flex items-center bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 text-sm sm:text-base font-mono font-black select-none shadow-2xs gap-2">
                                      <span className="text-slate-900 dark:text-white tracking-widest">{bus.plateNumber || '—'}</span>
                                      <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-black tracking-tighter">KSA</span>
                                    </div>

                                    {/* رقم هاتف السائق متضمن مع اللوحة */}
                                    {primaryDriver?.phone ? (
                                      <a
                                        href={`tel:${primaryDriver.phone}`}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-300/80 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-mono font-black transition-colors shadow-2xs group"
                                        title={`اتصال مباشر بالسائق: ${primaryDriver.name}`}
                                        dir="ltr"
                                      >
                                        <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 group-hover:scale-110 transition-transform" />
                                        <span>{primaryDriver.phone}</span>
                                      </a>
                                    ) : busDrivers.length > 0 ? (
                                      <span className="text-xs text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                                        <Phone className="w-3 h-3 text-amber-500 shrink-0" />
                                        <span>الهاتف غير مسجل</span>
                                      </span>
                                    ) : (
                                      <span className="text-xs text-slate-400 dark:text-slate-500 font-medium flex items-center gap-1">
                                        <Phone className="w-3 h-3 text-slate-300 dark:text-slate-600 shrink-0" />
                                        <span>بدون سائق معين</span>
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* 3. الفئة بخط كبير ومقروء */}
                                <td className="px-5 py-4.5 font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                                  {bus.category || '—'}
                                </td>

                                {/* 4. الماركة / الموديل */}
                                <td className="px-5 py-4.5 font-bold text-slate-700 dark:text-slate-200 text-sm sm:text-base">
                                  <span>{bus.manufacturer || 'غير محدد'}</span>
                                  <span className="text-slate-400 mx-1.5">/</span>
                                  <span className="font-mono text-primary font-black">{bus.model || '—'}</span>
                                </td>

                                {/* 5. الحالة الفنية */}
                                <td className="px-5 py-4.5">
                                  <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 border rounded-xl text-xs sm:text-sm font-black shadow-2xs ${statusColor}`}>
                                    <span className="w-2 h-2 rounded-full bg-current" />
                                    <span>{bus.technicalStatus || 'غير محدد'}</span>
                                  </span>
                                </td>

                                {/* 6. السائق النشط فقط */}
                                <td className="px-5 py-4.5 text-center">
                                  {busDrivers.length > 0 ? (
                                    <div className="flex flex-col gap-1.5 items-center justify-center">
                                      {busDrivers.map((driver, idx) => (
                                        <div 
                                          key={driver.id || idx} 
                                          className="inline-flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border border-indigo-200/90 dark:border-indigo-800 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-black shadow-2xs"
                                        >
                                          <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                          <span>{driver.name}</span>
                                          {driver.phone && (
                                            <a
                                              href={`tel:${driver.phone}`}
                                              className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-md text-emerald-700 dark:text-emerald-400 font-mono text-xs border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 transition-colors"
                                              dir="ltr"
                                              title={`اتصال بالسائق ${driver.name}`}
                                            >
                                              <Phone className="w-3 h-3 text-emerald-600 shrink-0" />
                                              <span>{driver.phone}</span>
                                            </a>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold">
                                      <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
                                      <span>لا يوجد سائق نشط</span>
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile View Card List */}
                    <div className="block md:hidden space-y-4">
                      {filteredBusesInSelectedLocation.map(bus => {
                        const busDrivers = getBusDrivers(bus);
                        const primaryDriver = busDrivers[0];

                        let statusColor = 'bg-slate-100 text-slate-800 border-slate-200';
                        const status = bus.technicalStatus || '';
                        if (status.includes('ممتاز') || status.includes('جديد')) {
                          statusColor = 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
                        } else if (status.includes('جيد جداً')) {
                          statusColor = 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800';
                        } else if (status.includes('جيد')) {
                          statusColor = 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
                        } else if (status.includes('صيانة') || status.includes('متوقف') || status.includes('عطل')) {
                          statusColor = 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
                        }

                        return (
                          <div key={bus.id} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-border shadow-xs space-y-3.5">
                            <div className="flex justify-between items-center border-b border-border/40 pb-2.5">
                              <span className="text-sm sm:text-base font-black text-primary font-mono">حافلة تشغيلية: #{bus.operationalNumber}</span>
                              <span className={`inline-flex items-center gap-1.5 px-3 py-1 border rounded-lg text-xs font-black ${statusColor}`}>
                                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                <span>{bus.technicalStatus || 'غير محدد'}</span>
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm font-bold text-text-muted">
                              {/* رقم اللوحة متضمن مع هاتف السائق */}
                              <div className="col-span-2 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-border/60 flex flex-wrap items-center justify-between gap-2.5">
                                <div>
                                  <span className="block text-xs text-text-muted font-bold mb-1">رقم اللوحة</span>
                                  <div className="inline-flex items-center bg-white dark:bg-slate-900 border-2 border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-0.5 text-sm sm:text-base font-mono font-black gap-2 shadow-2xs">
                                    <span className="text-slate-900 dark:text-white tracking-wider">{bus.plateNumber || '—'}</span>
                                    <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-black">KSA</span>
                                  </div>
                                </div>
                                <div>
                                  <span className="block text-xs text-text-muted font-bold mb-1">هاتف السائق المرتبط</span>
                                  {primaryDriver?.phone ? (
                                    <a
                                      href={`tel:${primaryDriver.phone}`}
                                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-mono font-black"
                                      dir="ltr"
                                    >
                                      <Phone className="w-3.5 h-3.5 text-emerald-600" />
                                      <span>{primaryDriver.phone}</span>
                                    </a>
                                  ) : (
                                    <span className="text-xs text-slate-400 font-medium">غير متوفر</span>
                                  )}
                                </div>
                              </div>

                              <div>
                                <span className="block text-xs text-text-muted font-bold mb-0.5">الفئة</span>
                                <span className="text-text-main text-sm sm:text-base font-black">{bus.category || '—'}</span>
                              </div>
                              <div>
                                <span className="block text-xs text-text-muted font-bold mb-0.5">الماركة / الموديل</span>
                                <span className="text-text-main text-sm sm:text-base font-black">{bus.manufacturer || '—'} / {bus.model || '—'}</span>
                              </div>
                            </div>

                            {/* Active Driver */}
                            <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-border/50">
                              <span className="block text-xs text-text-muted font-black mb-1.5">السائق النشط:</span>
                              {busDrivers.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                  {busDrivers.map((driver, idx) => (
                                    <div key={driver.id || idx} className="inline-flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 px-3 py-1 rounded-xl text-xs sm:text-sm font-black">
                                      <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                      <span>{driver.name}</span>
                                      {driver.phone && (
                                        <a href={`tel:${driver.phone}`} className="font-mono text-emerald-700 dark:text-emerald-300 text-xs" dir="ltr">
                                          ({driver.phone})
                                        </a>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs text-slate-500 font-bold flex items-center gap-1.5">
                                  <AlertTriangle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>لا يوجد سائق نشط</span>
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Modal Footer */}
              <div className="bg-slate-50 dark:bg-slate-900/80 border-t border-border/40 p-4 sm:p-5 shrink-0 flex items-center justify-between text-xs sm:text-sm font-bold text-text-muted">
                <span>يتم تحديث هذه البيانات ديناميكياً بناءً على إدخالات قسم التشغيل</span>
                <span>الحافلات المعروضة: {filteredBusesInSelectedLocation.length} من أصل {busesInSelectedLocation.length}</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};
