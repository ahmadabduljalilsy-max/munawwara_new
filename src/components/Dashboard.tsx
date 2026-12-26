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
import { normalizeBusLocation } from '../lib/locationUtils';
import {
  resolveDriverType,
  getDriverClassification,
  isDriverActiveInMonitoring,
  isWorkerActiveInMonitoring,
  isDriverEndedInMonitoring,
  DEFAULT_EXIT_REENTRY_REMINDER_DAYS,
  normalizeReminderDays,
  isDriverVisaNeedingAttention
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
  onNavigateToReports
}) => {
  const showSkeleton = useDelayedLoading(isLoading, 200);
  const totalBuses = buses.length;
  const effectiveReminderDays = normalizeReminderDays(reminderDays);
  const expiringVisaCount = React.useMemo(() => {
    return companyDrivers.filter(d => isDriverVisaNeedingAttention(d, workers, effectiveReminderDays)).length;
  }, [companyDrivers, workers, effectiveReminderDays]);
  const [copiedResponseLink, setCopiedResponseLink] = useState(false);
  const [chartTab, setChartTab] = useState<'year' | 'brand'>('year');
  const [selectedLocation, setSelectedLocation] = useState<string | null>(null);
  const [modalSearch, setModalSearch] = useState('');
  const [modalCategoryFilter, setModalCategoryFilter] = useState('');
  const [modalStatusFilter, setModalStatusFilter] = useState('');
  const [activeDashboardTab, setActiveDashboardTab] = useState<'overview' | 'drivers' | 'fleet' | 'locations'>('overview');
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement | null>(null);
  const [showReadinessInfo, setShowReadinessInfo] = useState(false);
  const [activePathTooltip, setActivePathTooltip] = useState<string | null>(null);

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



  // Stats by Location
  const locationCounts = React.useMemo(() => {
    return buses.reduce((acc: any, bus) => {
      const loc = normalizeBusLocation(bus.location);
      acc[loc] = (acc[loc] || 0) + 1;
      return acc;
    }, {});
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
  const modelCounts = buses.reduce((acc: any, bus) => {
    acc[bus.model] = (acc[bus.model] || 0) + 1;
    return acc;
  }, {});
  const modelData = Object.keys(modelCounts)
    .map(year => ({ year, count: modelCounts[year] }))
    .sort((a, b) => Number(a.year) - Number(b.year));

  // Stats by Manufacturer
  const manufacturerData = React.useMemo(() => {
    const counts = buses.reduce((acc: any, bus) => {
      const brand = bus.manufacturer || 'غير محدد';
      acc[brand] = (acc[brand] || 0) + 1;
      return acc;
    }, {});
    
    return Object.keys(counts)
      .map(name => ({ name, count: counts[name] }))
      .sort((a, b) => b.count - a.count);
  }, [buses]);

  // Active and Maintenance Bus counts linked directly to live buses data
  const activeBusesCount = React.useMemo(() => {
    return buses.filter(b => {
      const status = b.technicalStatus || '';
      return !status.includes('صيانة') && !status.includes('متوقف') && !status.includes('عطل');
    }).length;
  }, [buses]);

  const maintenanceBusesCount = React.useMemo(() => {
    return buses.filter(b => {
      const status = b.technicalStatus || '';
      return status.includes('صيانة') || status.includes('متوقف') || status.includes('عطل');
    }).length;
  }, [buses]);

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
    if (buses.length === 0) {
      return { avgAge: 0, mostCommonBrand: 'غير محدد', newest: 'غير محدد', oldest: 'غير محدد', avgYear: 0 };
    }
    
    const currentYear = new Date().getFullYear();
    const years = buses
      .map(b => parseInt(b.model, 10))
      .filter(y => !isNaN(y) && y > 1900 && y <= currentYear + 1);

    const newest = years.length > 0 ? Math.max(...years) : 'غير معروف';
    const oldest = years.length > 0 ? Math.min(...years) : 'غير معروف';
    
    const sumYears = years.reduce((sum, val) => sum + val, 0);
    const avgYear = years.length > 0 ? Math.round(sumYears / years.length) : 0;
    const avgAge = avgYear > 0 ? Math.max(0, currentYear - avgYear) : 0;

    // Brand counts
    const brands: { [key: string]: number } = {};
    buses.forEach(b => {
      const brand = b.manufacturer || 'غير محدد';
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

    return { avgAge, newest, oldest, mostCommonBrand, avgYear };
  }, [buses]);

  const readinessScore = totalBuses > 0 
    ? Math.round(((totalBuses - maintenanceBusesCount) / totalBuses) * 100) 
    : 100;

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
      trend: `جاهزة وتعمل (${totalBuses > 0 ? Math.round((activeBusesCount / totalBuses) * 100) : 0}%)`,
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

  if (showSkeleton) {
    return <DashboardSkeleton />;
  }

  const dashboardTabs: Array<{
    id: 'overview' | 'drivers' | 'fleet' | 'locations';
    label: string;
    count?: number;
  }> = [
    { id: 'overview', label: 'نظرة عامة' },
    { id: 'drivers', label: 'السائقون', count: driverStats.total },
    { id: 'fleet', label: 'الأسطول', count: totalBuses },
    { id: 'locations', label: 'المواقع', count: locationData.length }
  ];

  const selectedNationalityRecord = selectedNationalityKey
    ? currentNationalityList.find(n => n.nationality === selectedNationalityKey) || null
    : null;

  return (
    <div className="space-y-4 pb-6 text-right overflow-x-clip" dir="rtl">
      {/* Compact Desktop Header + Single Consolidated Export Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight font-cairo leading-snug">
            لوحة القيادة والمتابعة
          </h2>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
            متابعة الأسطول والسائقين ومواقع العمل الميدانية
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className={isOnline ? 'text-emerald-700 dark:text-emerald-400 font-bold' : 'text-amber-700 dark:text-amber-400 font-bold'}>
              {isOnline ? 'متزامن لحظياً' : 'وضع مؤقت (غير متصل)'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenAnnouncement && (
            <button
              id="open-announcement-btn"
              type="button"
              onClick={onOpenAnnouncement}
              className="min-h-[40px] px-3.5 py-2 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 border border-border rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="عرض بيان وتوجيهات إدارة مكتب التشغيل"
            >
              <Award className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>بيان التشغيل</span>
            </button>
          )}

          {/* Single Consolidated Export Dropdown for ALL Tabs */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setIsExportMenuOpen(prev => !prev)}
              aria-expanded={isExportMenuOpen}
              aria-haspopup="menu"
              className="min-h-[40px] px-4 py-2 bg-[#0A1A33] hover:bg-[#13294b] text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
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
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      تصدير التقارير والملفات
                    </span>
                  </div>

                  <div className="p-1.5 space-y-1">
                    {activeDashboardTab === 'fleet' && modelLocationFilter !== 'all' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleExportLocationModels(modelLocationFilter)}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-right flex items-start gap-2.5 transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">
                            موديلات موقع «{modelsInSelectedLocation.selectedLocationName}» (Excel)
                          </span>
                          <span className="block text-[11px] text-slate-600 dark:text-slate-400">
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
                        <span className="block text-xs font-bold text-slate-900 dark:text-white">
                          المواقع والموديلات والأنواع — شامل (Excel)
                        </span>
                        <span className="block text-[11px] text-slate-600 dark:text-slate-400">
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
                        <span className="block text-xs font-bold text-slate-900 dark:text-white">
                          التقرير الإحصائي الشامل للأسطول (Excel)
                        </span>
                        <span className="block text-[11px] text-slate-600 dark:text-slate-400">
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
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">
                            التقرير التشغيلي الشامل (Word .docx)
                          </span>
                          <span className="block text-[11px] text-slate-600 dark:text-slate-400">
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

      {/* 4-Tab Navigation Bar */}
      <div
        role="tablist"
        aria-label="أقسام الصفحة الرئيسية"
        className="flex items-center gap-1 border-b border-border overflow-x-auto scrollbar-none"
      >
        {dashboardTabs.map((tab) => {
          const isActive = activeDashboardTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveDashboardTab(tab.id)}
              className={`min-h-[42px] px-4 py-2 text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
                isActive
                  ? 'border-[#0A1A33] dark:border-sky-400 text-[#0A1A33] dark:text-white'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className={`font-mono tabular-nums text-xs ${isActive ? 'text-primary dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ============================================================== */}
      {/* Tab 1: نظرة عامة (مصممة لتظهر كاملة بدون تمرير على الكمبيوتر)   */}
      {/* ============================================================== */}
      {activeDashboardTab === 'overview' && (
        <div role="tabpanel" className="space-y-4">
          {/* Exit & Re-entry Visa Expiry Alert Banner (يظهر فقط عند وجود حالات) */}
          {expiringVisaCount > 0 && profile?.role === 'admin' && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-100">
                  تأشيرات خروج وعودة تنتهي خلال <span dir="ltr" className="font-mono tabular-nums">{effectiveReminderDays}</span> أيام
                  <span className="mx-2 text-amber-600 dark:text-amber-400" aria-hidden="true">·</span>
                  <span dir="ltr" className="font-mono tabular-nums font-black text-amber-900 dark:text-amber-200">
                    {expiringVisaCount} {expiringVisaCount === 1 ? 'حالة' : 'حالات'}
                  </span>
                </span>
              </div>

              {onNavigateToExpiringVisas && (
                <button
                  type="button"
                  onClick={onNavigateToExpiringVisas}
                  className="min-h-[36px] px-4 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  عرض
                </button>
              )}
            </motion.div>
          )}

          {/* 4 Main Clickable Overview KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Card 1: الأسطول */}
            <button
              type="button"
              onClick={() => setActiveDashboardTab('fleet')}
              className="bg-surface p-5 rounded-xl border border-border hover:border-primary/50 text-right flex flex-col justify-between gap-3 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">الأسطول</span>
                <Bus className="w-5 h-5 text-primary dark:text-sky-400 shrink-0" />
              </div>
              <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none">
                <AnimatedNumber value={totalBuses} />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60 w-full">
                <span className="truncate font-medium">
                  جاهزة <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{activeBusesCount}</span>
                  {' · '}
                  صيانة <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">{maintenanceBusesCount}</span>
                </span>
                <span className="text-primary dark:text-sky-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
              </div>
            </button>

            {/* Card 2: السائقون */}
            <button
              type="button"
              onClick={() => setActiveDashboardTab('drivers')}
              className="bg-surface p-5 rounded-xl border border-border hover:border-indigo-400 text-right flex flex-col justify-between gap-3 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/40"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">السائقون</span>
                <Users className="w-5 h-5 text-indigo-700 dark:text-indigo-400 shrink-0" />
              </div>
              <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none">
                <AnimatedNumber value={driverStats.total} />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60 w-full">
                <span className="truncate font-medium">
                  نشط <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{driverStats.active}</span>
                  {' · '}
                  عمال الرقابة <span className="font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-300">{workersCount || workers.length}</span>
                </span>
                <span className="text-indigo-700 dark:text-indigo-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
              </div>
            </button>

            {/* Card 3: حافلات في الصيانة */}
            <button
              type="button"
              onClick={() => {
                if (onNavigateToFleet) {
                  onNavigateToFleet();
                } else {
                  setActiveDashboardTab('fleet');
                }
              }}
              className="bg-surface p-5 rounded-xl border border-border hover:border-rose-400 text-right flex flex-col justify-between gap-3 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/40"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">حافلات في الصيانة</span>
                <Wrench className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              </div>
              <div className={`text-3xl font-black font-mono tabular-nums leading-none ${maintenanceBusesCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                <AnimatedNumber value={maintenanceBusesCount} />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60 w-full">
                <span className="truncate font-medium">
                  الجاهزية <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">{readinessScore}%</span>
                  {' · '}
                  {maintenanceBusesCount > 0 ? `من أصل ${totalBuses}` : 'جاهزية كاملة'}
                </span>
                <span className="text-rose-700 dark:text-rose-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
              </div>
            </button>

            {/* Card 4: المواقع */}
            <button
              type="button"
              onClick={() => setActiveDashboardTab('locations')}
              className="bg-surface p-5 rounded-xl border border-border hover:border-amber-400 text-right flex flex-col justify-between gap-3 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40"
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <span className="text-sm font-bold text-slate-700 dark:text-slate-300">المواقع</span>
                <MapPin className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              </div>
              <div className="text-3xl font-black font-mono tabular-nums text-slate-900 dark:text-white leading-none">
                <AnimatedNumber value={Object.keys(locationCounts).length} />
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60 w-full">
                <span className="truncate font-medium" title={topLocation}>
                  الأكثر: <span className="font-bold text-slate-900 dark:text-white">{topLocation}</span>
                </span>
                <span className="text-amber-700 dark:text-amber-400 font-bold whitespace-nowrap shrink-0 group-hover:underline">عرض ←</span>
              </div>
            </button>
          </div>

          {/* Primary Action Strip: Driver Response Form + Readiness Info */}
          <div className="bg-surface px-5 py-4 rounded-xl border border-border flex flex-wrap items-center justify-between gap-3">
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
                    className="min-h-[42px] px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Navigation className="w-4 h-4 shrink-0" />
                    <span>نموذج تسجيل رد وحركة السائق</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyResponseLink}
                    className="min-h-[42px] px-3.5 py-2.5 bg-background hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-border rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    title="نسخ رابط نموذج رد السائق"
                    aria-label="نسخ رابط نموذج رد السائق"
                  >
                    {copiedResponseLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedResponseLink ? 'تم النسخ' : 'نسخ الرابط'}</span>
                  </button>
                </>
              ) : (
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  اختر أي بطاقة أعلاه أو أحد التبويبات لاستعراض التفاصيل الكاملة.
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>
                مؤشر الجاهزية الفنية:{' '}
                <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{readinessScore}%</strong>
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setShowReadinessInfo(prev => !prev)}
                className="inline-flex items-center gap-1 text-primary dark:text-sky-400 font-bold hover:underline cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>كيف يُحسب؟</span>
              </button>
            </div>
          </div>

          {showReadinessInfo && (
            <div className="bg-surface border border-border rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-medium text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-primary shrink-0" />
                <span>
                  يُحسب مؤشر الجاهزية بقسمة الحافلات الجاهزة للعمل (<span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{totalBuses - maintenanceBusesCount}</span> حافلة) على إجمالي الأسطول (<span className="font-mono tabular-nums font-bold">{totalBuses}</span> حافلة)، بعد استثناء <span className="font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400">{maintenanceBusesCount}</span> حافلة تحت الصيانة أو متوقفة = <span className="font-mono tabular-nums font-black">{readinessScore}%</span>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowReadinessInfo(false)}
                className="px-3 py-1.5 rounded-lg border border-border hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* Tab 2: السائقون                                                 */}
      {/* ============================================================== */}
      {activeDashboardTab === 'drivers' && (
        <div role="tabpanel" className="space-y-4">
          {/* Sub-header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              إجمالي السائقين المحتسبين: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{driverStats.total}</strong>
              <span className="mx-2" aria-hidden="true">·</span>
              عمال الرقابة: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{workersCount || workers.length}</strong>
            </div>
            {onNavigateToDrivers && (
              <button
                type="button"
                onClick={onNavigateToDrivers}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-primary dark:text-sky-400 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-border rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                title="فتح سجل وإدارة سائقين الشركة بالكامل"
              >
                <span>فتح سجل السائقين</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 1. الحالة التشغيلية + 2. الصفة النظامية */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Card: الحالة التشغيلية والجاهزية */}
            <div className="bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">الحالة التشغيلية</h4>
                </div>
                <span className="text-xs text-slate-600 dark:text-slate-400">حالة القوى العاملة</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  onClick={onNavigateToDrivers}
                  className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-2 cursor-pointer hover:border-emerald-400 transition-colors"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">سائق نشط</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">متاح وجاهز للتشغيل</span>
                  </div>
                  <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    <AnimatedNumber value={driverStats.active} />
                  </span>
                </div>

                <div
                  onClick={onNavigateToDrivers}
                  className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-2 cursor-pointer hover:border-cyan-400 transition-colors"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">بالرقابة والمتابعة</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">مطابق لسجل نشط</span>
                  </div>
                  <span className="text-2xl font-black text-cyan-700 dark:text-cyan-400 font-mono tabular-nums">
                    <AnimatedNumber value={driverStats.activeInMonitoring} />
                  </span>
                </div>

                <div
                  onClick={onNavigateToDrivers}
                  className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-2 cursor-pointer hover:border-amber-400 transition-colors"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">في إجازة</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">إجازة دورية / سنوية</span>
                  </div>
                  <span className="text-2xl font-black text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                    <AnimatedNumber value={driverStats.onLeave} />
                  </span>
                </div>

                <div
                  onClick={onNavigateToDrivers}
                  className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-2 cursor-pointer hover:border-rose-400 transition-colors"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">خروج نهائي</span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">سجلات مؤرشفة ومقفلة</span>
                  </div>
                  <span className="text-2xl font-black text-rose-700 dark:text-rose-400 font-mono tabular-nums">
                    <AnimatedNumber value={companyDrivers.filter(d => !isCountedDriver(d, workers)).length} />
                  </span>
                </div>
              </div>
            </div>

            {/* Card: الصفة النظامية */}
            <div
              onClick={onNavigateToDrivers}
              className={`bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-4 ${onNavigateToDrivers ? 'cursor-pointer hover:border-primary/40 transition-colors' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">الصفة النظامية</h4>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {driverStats.total} سائق
                </span>
              </div>

              {(() => {
                const legalTotal = driverStats.resident + driverStats.seasonal;
                const residentPct = legalTotal > 0 ? (driverStats.resident / legalTotal) * 100 : 0;
                const seasonalPct = legalTotal > 0 ? (driverStats.seasonal / legalTotal) * 100 : 0;
                return (
                  <>
                    <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${residentPct}%` }}
                        title={`مقيم: ${driverStats.resident} (${residentPct.toFixed(1)}%)`}
                      />
                      <div
                        className="h-full bg-purple-600 transition-all duration-300"
                        style={{ width: `${seasonalPct}%` }}
                        title={`موسمي: ${driverStats.seasonal} (${seasonalPct.toFixed(1)}%)`}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-3">
                        <div>
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">مقيم (إقامة نظامية)</span>
                          <span className="block text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {residentPct.toFixed(1)}%
                          </span>
                        </div>
                        <span className="text-2xl font-black text-emerald-800 dark:text-emerald-300 font-mono tabular-nums">
                          <AnimatedNumber value={driverStats.resident} />
                        </span>
                      </div>

                      <div className="p-3.5 rounded-lg bg-background border border-border flex items-center justify-between gap-3">
                        <div>
                          <span className="block text-xs font-bold text-slate-900 dark:text-white">موسمي (رقم حدود)</span>
                          <span className="block text-xs font-mono tabular-nums text-purple-700 dark:text-purple-400">
                            {seasonalPct.toFixed(1)}%
                          </span>
                        </div>
                        <span className="text-2xl font-black text-purple-800 dark:text-purple-300 font-mono tabular-nums">
                          <AnimatedNumber value={driverStats.seasonal} />
                        </span>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* 3. مسارات العمل */}
          <div className="bg-surface p-5 rounded-xl border border-border space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">مسارات العمل</h4>
              </div>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                اضغط على أيقونة المعلومات لعرض وصف المسار
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                {
                  title: 'عمرة',
                  stats: driverStats.umrah,
                  accentText: 'text-orange-700 dark:text-orange-300',
                  icon: MapPin,
                  tooltip: 'رحلات ضيوف الرحمن، مسارات مكة والمدينة والمطارات والمزارات'
                },
                {
                  title: 'نقل عمال',
                  stats: driverStats.laborTransport,
                  accentText: 'text-sky-700 dark:text-sky-300',
                  icon: Bus,
                  tooltip: 'عقود تشغيل المصانع ونقل الكوادر والشركات (أمكور، رابغ، نيوم...)'
                },
                {
                  title: 'النقل الدولي سوريا',
                  stats: driverStats.intlSyria,
                  accentText: 'text-teal-700 dark:text-teal-300',
                  icon: Globe,
                  tooltip: 'خطوط الشام والنقل الدولي الخارجي المباشر لنقل الركاب والمعتمرين'
                },
                {
                  title: 'النقل المدرسي',
                  stats: driverStats.schoolTransport,
                  accentText: 'text-amber-700 dark:text-amber-300',
                  icon: GraduationCap,
                  tooltip: 'مسارات وعقود المدارس والتعليم (ينبع - محايل عسير - القصيم)'
                },
                {
                  title: 'النقل الدولي اليمن',
                  stats: driverStats.intlYemen,
                  accentText: 'text-purple-700 dark:text-purple-300',
                  icon: Globe,
                  tooltip: 'خطوط ومسارات منفذ الوديعة البري والمدن اليمنية لنقل الركاب والزوار'
                }
              ].map((path) => {
                const PathIcon = path.icon;
                const isTooltipOpen = activePathTooltip === path.title;
                return (
                  <div
                    key={path.title}
                    onClick={onNavigateToDrivers}
                    title={path.tooltip}
                    className={`p-4 rounded-lg bg-background border border-border flex flex-col justify-between gap-2.5 transition-colors ${onNavigateToDrivers ? 'cursor-pointer hover:border-primary/40' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">{path.title}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActivePathTooltip(prev => (prev === path.title ? null : path.title));
                        }}
                        title={path.tooltip}
                        aria-label={`عرض وصف مسار ${path.title}`}
                        aria-expanded={isTooltipOpen}
                        className="p-1.5 -m-1 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                      >
                        <PathIcon className={`w-3.5 h-3.5 ${path.accentText}`} />
                      </button>
                    </div>

                    <div className={`text-2xl font-black font-mono tabular-nums leading-none ${path.accentText}`}>
                      <AnimatedNumber value={path.stats.total} />
                    </div>

                    {isTooltipOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 rounded-lg bg-surface border border-border text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed"
                      >
                        {path.tooltip}
                      </div>
                    )}

                    <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60 font-mono tabular-nums">
                      مقيم {path.stats.resident} · موسمي {path.stats.seasonal}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. الجنسيات (رسم واحد بدون القائمة المكررة) */}
          <div className="bg-surface p-5 rounded-xl border border-border flex flex-col gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
              <div className="text-right">
                <h4 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Globe className="w-4 h-4 text-indigo-700 dark:text-indigo-400" />
                  <span>الجنسيات</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  عدد الجنسيات: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{currentNationalityList.length}</strong>
                  {' · '}
                  المسار: <strong className="text-slate-900 dark:text-white">{driverOpChartFilter === 'all' ? 'جميع المسارات' : driverOpChartFilter}</strong>
                  {currentNationalityList[0] && (
                    <>
                      {' · '}
                      الأكثر عدداً: <strong className="text-slate-900 dark:text-white">{currentNationalityList[0].flag} {currentNationalityList[0].nationality} ({currentNationalityList[0].count})</strong>
                    </>
                  )}
                </p>
              </div>

              <div className="flex bg-background p-1 rounded-lg border border-border self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setDriverNationalityChartMode('bar')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    driverNationalityChartMode === 'bar'
                      ? 'bg-surface text-primary shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>أعمدة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDriverNationalityChartMode('donut')}
                  className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    driverNationalityChartMode === 'donut'
                      ? 'bg-surface text-primary shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                  }`}
                >
                  <PieChartIcon className="w-3.5 h-3.5" />
                  <span>دائري</span>
                </button>
              </div>
            </div>

            {/* Operation Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none" dir="rtl">
              {(
                [
                  { id: 'all', label: 'جميع المسارات', count: driverNationalityData.totalAll },
                  { id: 'نقل عمال', label: 'نقل عمال', count: driverNationalityData.opMap['نقل عمال']?.total || 0 },
                  { id: 'عمرة', label: 'عمرة', count: driverNationalityData.opMap['عمرة']?.total || 0 },
                  { id: 'النقل المدرسي', label: 'النقل المدرسي', count: driverNationalityData.opMap['النقل المدرسي']?.total || 0 },
                  { id: 'النقل الدولي سوريا', label: 'دولي سوريا', count: driverNationalityData.opMap['النقل الدولي سوريا']?.total || 0 },
                  { id: 'النقل الدولي اليمن', label: 'دولي اليمن', count: driverNationalityData.opMap['النقل الدولي اليمن']?.total || 0 }
                ] as const
              ).map((op) => {
                const isActive = driverOpChartFilter === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => {
                      setDriverOpChartFilter(op.id);
                      setSelectedNationalityKey(null);
                      setShowAllNationalities(false);
                    }}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0A1A33] text-white'
                        : 'bg-background border border-border text-slate-700 dark:text-slate-300 hover:border-primary/40'
                    }`}
                  >
                    <span>{op.label}</span>
                    <span className={`font-mono tabular-nums text-[11px] ${isActive ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
                      {op.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Single Full-Width Chart (No Duplicate Side List) */}
            <div className="w-full" style={{ minHeight: driverNationalityChartMode === 'donut' ? 320 : nationalityChartHeight }}>
              {currentNationalityList.length === 0 ? (
                <div className="text-center p-10 text-slate-600 dark:text-slate-300">
                  <Users className="w-10 h-10 mx-auto mb-2 opacity-40 text-indigo-500" />
                  <p className="text-xs font-bold">لا يوجد سائقين مسجلين في هذا المسار حالياً</p>
                </div>
              ) : driverNationalityChartMode === 'donut' ? (
                <div className="relative w-full h-[340px] flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={currentNationalityList}
                        cx="50%"
                        cy="46%"
                        innerRadius={70}
                        outerRadius={105}
                        paddingAngle={2}
                        dataKey="count"
                        nameKey="nationality"
                      >
                        {currentNationalityList.map((entry, index) => (
                          <Cell
                            key={`nat-cell-${index}`}
                            fill={entry.color}
                            className="outline-none"
                            style={{
                              cursor: 'pointer',
                              filter: selectedNationalityKey === entry.nationality ? 'brightness(1.08)' : selectedNationalityKey ? 'opacity(0.35)' : 'none',
                              transition: 'opacity 0.2s ease-in-out'
                            }}
                            onClick={() => {
                              setSelectedNationalityKey(selectedNationalityKey === entry.nationality ? null : entry.nationality);
                            }}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: any, name: any, item: any) => {
                          const p = item.payload;
                          return [
                            `${value} سائق (${p.percentage.toFixed(1)}%) · مقيم: ${p.resident} · موسمي: ${p.seasonal}`,
                            `${p.flag} ${name}`
                          ];
                        }}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E2E8F0',
                          textAlign: 'right',
                          direction: 'rtl',
                          fontFamily: 'Tajawal, sans-serif'
                        }}
                        itemStyle={{ fontWeight: 700 }}
                      />
                      <Legend
                        verticalAlign="bottom"
                        formatter={(value: any) => {
                          const entry = currentNationalityList.find(n => n.nationality === value);
                          if (!entry) return value;
                          return `${entry.flag} ${entry.nationality} (${entry.count} · ${entry.percentage.toFixed(0)}%)`;
                        }}
                        wrapperStyle={{ fontSize: 12, fontWeight: 700, direction: 'rtl' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute pointer-events-none text-center" style={{ top: '39%' }}>
                    <span className="text-3xl font-extrabold text-slate-900 dark:text-white leading-none block font-mono tabular-nums">
                      {activeFilterTotal}
                    </span>
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-400 mt-1 block">
                      {driverOpChartFilter === 'all' ? 'إجمالي السائقين' : driverOpChartFilter}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="w-full" style={{ height: nationalityChartHeight }} dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={displayedNationalityList}
                      layout="vertical"
                      margin={{ top: 4, right: 110, left: 8, bottom: 4 }}
                      onClick={(state: any) => {
                        if (state && state.activePayload && state.activePayload.length > 0) {
                          const clickedName = state.activePayload[0].payload.nationality;
                          setSelectedNationalityKey(selectedNationalityKey === clickedName ? null : clickedName);
                        }
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" opacity={0.6} />
                      <XAxis
                        type="number"
                        domain={[0, 'dataMax']}
                        ticks={nationalityXAxisTicks}
                        allowDecimals={false}
                        fontSize={12}
                        fontWeight={700}
                        tickLine={false}
                        axisLine={false}
                        stroke="#475569"
                      />
                      <YAxis
                        dataKey="nationality"
                        type="category"
                        interval={0}
                        tickLine={false}
                        axisLine={false}
                        width={140}
                        tick={(tickProps: any) => {
                          const { x, y, payload } = tickProps;
                          const val = String(payload?.value || '');
                          const item = displayedNationalityList.find(n => n.nationality === val);
                          const flag = item?.flag || '🌐';
                          return (
                            <g transform={`translate(${x},${y})`}>
                              <text x={-8} y={4} textAnchor="end" fontSize={14}>
                                {flag}
                              </text>
                              <text x={-30} y={4} textAnchor="end" fontSize={12} fontWeight={700} fill="#334155">
                                {val}
                              </text>
                            </g>
                          );
                        }}
                      />
                      <Tooltip
                        formatter={(value: any, _name: any, item: any) => {
                          const p = item.payload;
                          return [
                            `${value} سائق (${p.percentage.toFixed(1)}%) · مقيم: ${p.resident} · موسمي: ${p.seasonal}`,
                            `${p.flag} ${p.nationality}`
                          ];
                        }}
                        contentStyle={{
                          borderRadius: '10px',
                          border: '1px solid #E2E8F0',
                          textAlign: 'right',
                          direction: 'rtl',
                          fontFamily: 'Tajawal, sans-serif'
                        }}
                        itemStyle={{ fontWeight: 700 }}
                      />
                      <Bar
                        dataKey="count"
                        radius={[0, 6, 6, 0]}
                        barSize={24}
                        className="cursor-pointer"
                      >
                        {displayedNationalityList.map((entry, index) => (
                          <Cell
                            key={`nat-bar-${index}`}
                            fill={entry.color}
                            style={{
                              opacity: selectedNationalityKey && selectedNationalityKey !== entry.nationality ? 0.35 : 1,
                              transition: 'opacity 0.2s ease-in-out'
                            }}
                          />
                        ))}
                        <LabelList
                          dataKey="count"
                          position="right"
                          offset={8}
                          formatter={(val: any) => {
                            const num = Number(val) || 0;
                            const pct = activeFilterTotal > 0 ? ((num / activeFilterTotal) * 100).toFixed(1) : '0.0';
                            return `${num} (${pct}%)`;
                          }}
                          style={{ fontSize: 12, fontWeight: 800, fill: '#0f172a' }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Selected Nationality Breakdown Strip (only on click) */}
            {selectedNationalityRecord && (
              <div className="pt-3 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-200">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selectedNationalityRecord.flag} {selectedNationalityRecord.nationality}:
                  </span>
                  <span className="font-mono tabular-nums">
                    {selectedNationalityRecord.count} ({selectedNationalityRecord.percentage.toFixed(1)}%)
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>مقيم <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{selectedNationalityRecord.resident}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>موسمي <strong className="font-mono tabular-nums text-purple-700 dark:text-purple-400">{selectedNationalityRecord.seasonal}</strong></span>
                  {selectedNationalityRecord.byOp && Object.entries(selectedNationalityRecord.byOp).map(([opName, opCount]) => (
                    <React.Fragment key={opName}>
                      <span aria-hidden="true">·</span>
                      <span>
                        {opName} <strong className="font-mono tabular-nums text-primary dark:text-sky-400">{opCount}</strong>
                      </span>
                    </React.Fragment>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNationalityKey(null)}
                  className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  إغلاق التحديد
                </button>
              </div>
            )}

            {driverNationalityChartMode === 'bar' && currentNationalityList.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllNationalities(prev => !prev)}
                className="min-h-[38px] self-start px-4 py-1.5 rounded-lg border border-border bg-background hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-primary transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {showAllNationalities ? (
                  <>
                    <ChevronUp className="w-4 h-4 shrink-0" />
                    <span>عرض أقل</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-4 h-4 shrink-0" />
                    <span>عرض كل الجنسيات ({currentNationalityList.length})</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* Tab 3: الأسطول                                                  */}
      {/* ============================================================== */}
      {activeDashboardTab === 'fleet' && (
        <div role="tabpanel" className="space-y-4">
          {/* Sub-header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              إجمالي الأسطول: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{totalBuses}</strong>
              <span className="mx-2" aria-hidden="true">·</span>
              جاهزة: <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{activeBusesCount}</strong>
              <span className="mx-2" aria-hidden="true">·</span>
              صيانة / متوقفة: <strong className="font-mono tabular-nums text-rose-700 dark:text-rose-400">{maintenanceBusesCount}</strong>
            </div>
            {onNavigateToFleet && (
              <button
                type="button"
                onClick={onNavigateToFleet}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-primary dark:text-sky-400 bg-surface hover:bg-slate-50 dark:hover:bg-slate-800 border border-border rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                title="فتح سجل وإدارة الأسطول بالكامل"
              >
                <span>فتح سجل الأسطول</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 1. متوسط العمر & Fleet Age Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400">متوسط عمر الأسطول</span>
              <div className="text-xl sm:text-2xl font-black text-primary font-mono tabular-nums">
                {fleetAgeStats.avgAge} سنوات{' '}
                <span className="text-xs text-slate-600 dark:text-slate-400 font-bold">({fleetAgeStats.avgYear || '—'})</span>
              </div>
            </div>

            <div className="bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400">الشركة الأكثر انتشاراً</span>
              <div className="text-xl sm:text-2xl font-black text-indigo-700 dark:text-indigo-300 truncate" title={fleetAgeStats.mostCommonBrand}>
                {fleetAgeStats.mostCommonBrand}
              </div>
            </div>

            <div className="bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400">أحدث موديل</span>
              <div className="text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                {fleetAgeStats.newest}
              </div>
            </div>

            <div className="bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-1.5">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400">أقدم موديل</span>
              <div className="text-xl sm:text-2xl font-black text-orange-600 dark:text-orange-400 font-mono tabular-nums">
                {fleetAgeStats.oldest}
              </div>
            </div>
          </div>

          {/* 2. سنوات الصنع + 3. الموديلات */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Card A: الأسطول حسب سنة الصنع / الماركة */}
            <div className="lg:col-span-7 bg-surface p-5 rounded-xl border border-border flex flex-col min-h-[430px]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 border-b border-border pb-3">
                <h4 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                  <Calendar className="w-4 h-4 text-primary shrink-0" />
                  <span>{chartTab === 'year' ? 'سنوات الصنع' : 'الشركة المصنعة'}</span>
                </h4>
                <div className="flex bg-background p-1 rounded-lg border border-border self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setChartTab('year')}
                    className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      chartTab === 'year'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                    }`}
                  >
                    سنة الصنع
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartTab('brand')}
                    className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      chartTab === 'brand'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                    }`}
                  >
                    الشركة المصنعة
                  </button>
                </div>
              </div>

              {chartTab === 'year' && (
                <div className="flex flex-wrap items-center gap-4 mb-3 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-3 rounded-sm bg-[#f97316] shrink-0" />
                    <span>2017 فأقدم</span>
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span className="w-3 h-3 rounded-sm bg-[#2563eb] shrink-0" />
                    <span>أحدث من 2017</span>
                  </span>
                </div>
              )}

              <div className="flex-1 min-h-[290px] relative" dir="ltr">
                {chartTab === 'year' ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={modelData} margin={{ top: 28, right: 16, left: 8, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.6} />
                      <XAxis dataKey="year" fontSize={12} fontWeight={700} tickLine={false} axisLine={false} dy={8} stroke="#475569" />
                      <YAxis fontSize={12} fontWeight={700} tickLine={false} axisLine={false} stroke="#475569" />
                      <Tooltip
                        cursor={{ fill: '#F8FAFC', radius: 6 }}
                        contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0', textAlign: 'right', direction: 'rtl' }}
                        itemStyle={{ fontWeight: 700, color: '#2563eb' }}
                        formatter={(val: any) => [`${val} حافلة`, 'العدد']}
                      />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={36}>
                        {modelData.map((entry, index) => {
                          const yearNum = Number(entry.year);
                          const fillColor = !isNaN(yearNum) && yearNum <= 2017 ? '#f97316' : '#2563eb';
                          return <Cell key={`cell-${index}`} fill={fillColor} />;
                        })}
                        <LabelList dataKey="count" position="top" offset={8} style={{ fontSize: 12, fontWeight: 800, fill: '#1e293b' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={manufacturerData} margin={{ top: 28, right: 16, left: 8, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.6} />
                      <XAxis dataKey="name" fontSize={12} fontWeight={700} tickLine={false} axisLine={false} dy={8} stroke="#475569" />
                      <YAxis fontSize={12} fontWeight={700} tickLine={false} axisLine={false} stroke="#475569" />
                      <Tooltip
                        cursor={{ fill: '#F8FAFC', radius: 6 }}
                        contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0', textAlign: 'right', direction: 'rtl' }}
                        itemStyle={{ fontWeight: 700, color: '#2563eb' }}
                        formatter={(val: any) => [`${val} حافلة`, 'العدد']}
                      />
                      <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} barSize={36}>
                        {manufacturerData.map((_, index) => (
                          <Cell key={`cell-brand-${index}`} fill={COLORS[(index + 1) % COLORS.length]} />
                        ))}
                        <LabelList dataKey="count" position="top" offset={8} style={{ fontSize: 12, fontWeight: 800, fill: '#1e293b' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Card B: الموديلات حسب الموقع */}
            <div className="lg:col-span-5 bg-surface p-5 rounded-xl border border-border flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-col gap-3 mb-4 border-b border-border pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                      <Calendar className="w-4 h-4 text-primary shrink-0" />
                      <span>الموديلات</span>
                    </h4>
                    <span className="text-xs font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">
                      {modelsInSelectedLocation.total} {modelsInSelectedLocation.total === 1 ? 'حافلة' : modelsInSelectedLocation.total === 2 ? 'حافلتان' : modelsInSelectedLocation.total <= 10 ? 'حافلات' : 'حافلة'}
                    </span>
                  </div>

                  <div className="relative">
                    <select
                      value={modelLocationFilter}
                      onChange={(e) => setModelLocationFilter(e.target.value)}
                      className="w-full min-h-[40px] bg-background border border-border rounded-lg px-3.5 py-2 text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors cursor-pointer appearance-none pl-9 pr-9"
                    >
                      <option value="all">جميع المواقع ({totalBuses} حافلة)</option>
                      {availableLocationsForModels.map(loc => (
                        <option key={loc.name} value={loc.name}>
                          {loc.name} ({loc.count} حافلة)
                        </option>
                      ))}
                    </select>
                    <MapPin className="w-4 h-4 text-primary absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <ChevronDown className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[300px] overflow-y-auto pl-1 custom-scrollbar">
                  {modelsInSelectedLocation.models.map((item, idx) => {
                    const colors = ['#059669', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4', '#64748b'];
                    const itemColor = colors[idx % colors.length];

                    return (
                      <div key={item.model} className="p-3 bg-background rounded-lg border border-border/70">
                        <div className="flex justify-between items-start mb-1.5 gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white block">
                              {item.isNumeric ? `موديل ${item.model}` : item.model}
                            </span>
                            {item.categories && item.categories.length > 0 && (
                              <span className="text-[11px] text-slate-600 dark:text-slate-400">
                                {item.categories.join(' · ')}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-xs">
                            <span className="font-bold text-slate-900 dark:text-white">{item.count}</span>
                            <span className="text-slate-500 dark:text-slate-400">({item.percentage.toFixed(0)}%)</span>
                          </div>
                        </div>

                        <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${item.percentage}%`, backgroundColor: itemColor }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {modelsInSelectedLocation.models.length === 0 && (
                    <div className="flex flex-col items-center justify-center p-8 text-slate-600 dark:text-slate-300 text-center">
                      <Calendar className="w-8 h-8 mb-2 opacity-40 text-primary" />
                      <p className="text-xs font-bold">لا توجد حافلات مسجلة في هذا الموقع</p>
                    </div>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-border/60">
                الموقع المعروض: <strong className="text-slate-900 dark:text-white">{modelsInSelectedLocation.selectedLocationName}</strong> · استخدم زر «تصدير» بالأعلى لتنزيل ملف Excel.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* Tab 4: المواقع                                                  */}
      {/* ============================================================== */}
      {activeDashboardTab === 'locations' && (
        <div role="tabpanel" className="space-y-4">
          <div className="bg-surface p-5 rounded-xl border border-border">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 mb-4">
              <div className="text-right">
                <h4 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-primary shrink-0" />
                  <span>توزيع الحافلات حسب الموقع</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  إجمالي المواقع: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{locationData.length}</strong>
                  {' · '}
                  إجمالي الحافلات: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{totalBuses}</strong>
                  {' · '}
                  الأكثر نشاطاً: <strong className="text-slate-900 dark:text-white">{topLocation}</strong>
                </p>
              </div>
            </div>

            {/* Search, Sort & View Mode Panel */}
            <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 mb-4 border-b border-border/60 pb-4">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-text-muted w-4 h-4" />
                <input
                  type="text"
                  placeholder="ابحث عن الموقع الميداني..."
                  value={locSearch}
                  onChange={(e) => setLocSearch(e.target.value)}
                  className="w-full min-h-[40px] pr-10 pl-14 py-2 bg-background border border-border rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary/20 transition-colors text-right"
                  dir="rtl"
                />
                {locSearch && (
                  <button
                    onClick={() => setLocSearch('')}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-xs bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 py-1 px-2 rounded-md font-bold transition-colors cursor-pointer"
                    type="button"
                  >
                    مسح
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5" dir="rtl">
                <div className="inline-flex bg-background border border-border p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setLocationViewMode('grid')}
                    className={`min-h-[36px] py-1.5 px-3 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      locationViewMode === 'grid'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>بطاقات</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationViewMode('barChart')}
                    className={`min-h-[36px] py-1.5 px-3 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      locationViewMode === 'barChart'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>مخطط بياني</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationViewMode('pieChart')}
                    className={`min-h-[36px] py-1.5 px-3 rounded-md text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      locationViewMode === 'pieChart'
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                    }`}
                  >
                    <PieChartIcon className="w-3.5 h-3.5" />
                    <span>مخطط دائري</span>
                  </button>
                </div>

                {locationViewMode === 'grid' && (
                  <div className="inline-flex bg-background border border-border p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLocSort('value')}
                      className={`min-h-[36px] py-1.5 px-3 rounded-md text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        locSort === 'value'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                      }`}
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>الأعلى</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocSort('name')}
                      className={`min-h-[36px] py-1.5 px-3 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        locSort === 'name'
                          ? 'bg-surface text-primary shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-text-main'
                      }`}
                    >
                      <span>أبجدياً</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* View Mode Content */}
            {locationViewMode === 'barChart' ? (
              <div className="h-[360px] w-full pt-2" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={filteredLocationData.slice(0, 15)}
                    margin={{ top: 24, right: 20, left: 10, bottom: 52 }}
                    onClick={(state: any) => {
                      if (state && state.activePayload && state.activePayload.length > 0) {
                        const locName = state.activePayload[0].payload.name;
                        setSelectedLocation(locName);
                        setModalSearch('');
                        setModalCategoryFilter('');
                        setModalStatusFilter('');
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.6} />
                    <XAxis dataKey="name" fontSize={12} fontWeight={700} tickLine={false} axisLine={false} stroke="#475569" angle={-25} textAnchor="end" interval={0} />
                    <YAxis fontSize={12} fontWeight={700} tickLine={false} axisLine={false} stroke="#475569" />
                    <Tooltip
                      cursor={{ fill: '#F8FAFC', radius: 6 }}
                      contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0', textAlign: 'right', direction: 'rtl' }}
                      itemStyle={{ fontWeight: 700, color: '#059669' }}
                      formatter={(val: any) => [`${val} حافلة`, 'العدد']}
                    />
                    <Bar dataKey="value" radius={[6, 6, 0, 0]} barSize={36} className="cursor-pointer">
                      {filteredLocationData.map((_, index) => (
                        <Cell key={`cell-loc-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                      <LabelList dataKey="value" position="top" offset={8} style={{ fontSize: 12, fontWeight: 800, fill: '#1e293b' }} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
                <p className="text-center text-xs text-slate-600 dark:text-slate-400 mt-2" dir="rtl">
                  انقر على أي عمود لعرض قائمة الحافلات والسائقين في الموقع.
                </p>
              </div>
            ) : locationViewMode === 'pieChart' ? (
              <div className="min-h-[340px] w-full flex flex-col lg:flex-row items-center justify-around gap-6 pt-2" dir="rtl">
                <div className="relative w-full lg:w-1/2 h-[300px] flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={filteredLocationData.slice(0, 8)}
                        cx="50%"
                        cy="50%"
                        innerRadius={70}
                        outerRadius={105}
                        paddingAngle={2}
                        dataKey="value"
                      >
                        {filteredLocationData.slice(0, 8).map((_, index) => (
                          <Cell
                            key={`cell-pie-loc-${index}`}
                            fill={COLORS[index % COLORS.length]}
                            className="outline-none cursor-pointer hover:opacity-80 transition-opacity"
                            onClick={() => {
                              const locName = filteredLocationData[index]?.name;
                              if (locName) {
                                setSelectedLocation(locName);
                                setModalSearch('');
                                setModalCategoryFilter('');
                                setModalStatusFilter('');
                              }
                            }}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ borderRadius: '10px', border: '1px solid #E2E8F0', textAlign: 'right', direction: 'rtl' }}
                        itemStyle={{ fontWeight: 700 }}
                        formatter={(val: any) => [`${val} حافلة`, 'العدد']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute pointer-events-none text-center">
                    <span className="text-3xl font-black text-slate-900 dark:text-white leading-none block font-mono tabular-nums">{totalBuses}</span>
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-400 mt-1 block">إجمالي الحافلات</span>
                  </div>
                </div>

                <div className="w-full lg:w-1/2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {filteredLocationData.slice(0, 8).map((loc, idx) => {
                    const percentage = totalBuses > 0 ? (loc.value / totalBuses) * 100 : 0;
                    return (
                      <button
                        type="button"
                        key={loc.name}
                        onClick={() => {
                          setSelectedLocation(loc.name);
                          setModalSearch('');
                          setModalCategoryFilter('');
                          setModalStatusFilter('');
                        }}
                        className="min-h-[42px] p-3 bg-background border border-border hover:border-primary/40 rounded-lg cursor-pointer transition-colors flex items-center justify-between group text-right"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                          <span className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors truncate max-w-[140px]" title={loc.name}>
                            {loc.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">{loc.value}</span>
                          <span className="text-slate-500 dark:text-slate-400">({percentage.toFixed(0)}%)</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div dir="rtl" className="space-y-3">
                {filteredLocationData.length === 0 ? (
                  <EmptyState
                    icon={MapPin}
                    title="لا توجد مواقع مطابقة"
                    description="جرّب تغيير الفلاتر أو كلمة البحث."
                    actionLabel={locSearch ? 'مسح الفلاتر' : undefined}
                    onAction={locSearch ? () => setLocSearch('') : undefined}
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-background rounded-lg border border-border/60 text-xs font-bold text-slate-600 dark:text-slate-400">
                      <span>الموقع الميداني</span>
                      <span>العدد · النسبة</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {filteredLocationData.map((loc, idx) => {
                        const displayName = normalizeBusLocation(loc.name);
                        const percentage = totalBuses > 0 ? (loc.value / totalBuses) * 100 : 0;
                        const barColor = COLORS[idx % COLORS.length];
                        return (
                          <button
                            type="button"
                            key={loc.name}
                            onClick={() => {
                              setSelectedLocation(loc.name);
                              setModalSearch('');
                              setModalCategoryFilter('');
                              setModalStatusFilter('');
                            }}
                            className="min-h-[44px] w-full px-4 py-2.5 bg-background border border-border hover:border-primary/50 rounded-lg transition-colors flex items-center justify-between gap-3 text-right cursor-pointer group"
                            title={`${displayName} — ${loc.value} حافلة (${percentage.toFixed(1)}%)`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: barColor }} />
                              <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors truncate">
                                {displayName}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="w-20 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden hidden sm:block">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{ width: `${Math.min(100, percentage)}%`, backgroundColor: barColor }}
                                />
                              </div>
                              <span className="text-xs font-bold text-slate-900 dark:text-white font-mono tabular-nums min-w-[2.25rem] text-left">
                                {loc.value}
                              </span>
                              <span className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums min-w-[3.25rem] text-left">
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
        </div>
      )}

      {/* Compact Official Supervision Footer */}
      <div className="px-4 py-3 bg-surface rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-600 dark:text-slate-400">إشراف ومتابعة إدارة التشغيل:</span>
          <span
            className="text-base sm:text-lg text-primary font-bold tracking-normal select-none inline-block"
            style={{ fontFamily: "'Aref Ruqaa', cursive" }}
            title="إشراف ومتابعة إدارة التشغيل: الاستاذ عبد الحميد سالمة"
          >
            الاستاذ عبد الحميد سالمة
          </span>
        </div>
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <span className="font-bold text-slate-600 dark:text-slate-400">إعداد وتدقيق:</span>
          <span
            className="text-base sm:text-lg text-primary font-bold tracking-normal select-none inline-block"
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
