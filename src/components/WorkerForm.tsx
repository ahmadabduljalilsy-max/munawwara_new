import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Save, 
  User, 
  IdCard, 
  Phone, 
  Building, 
  Briefcase, 
  Calendar, 
  FileText, 
  Bus as BusIcon, 
  AlertTriangle, 
  CircleDollarSign,
  History,
  Plus,
  Trash2,
  Edit2,
  Archive,
  CheckCircle2,
  Clock,
  Sparkles,
  Hash,
  Search,
  MapPin,
  ChevronDown,
  Globe,
  Loader2,
  Check
} from 'lucide-react';
import { Worker, Bus, WorkerPreviousWork, CompanyDriver, SalaryRecord } from '../types';
import { isSchoolTransportLocation } from '../lib/driverUtils';
import { normalizeBusLocation } from '../lib/locationUtils';
import {
  normalizeIsoDateString,
  subtractOneDayIso,
  toUtcDayNumber,
  hasWorkSiteOrClientChanged,
  prepareWorkerTransferSave,
  checkPaidSalaryConflictForDate
} from '../lib/salaryCalculator';
import { useAuth } from '../lib/AuthContext';

interface WorkerFormProps {
  worker: Worker | null;
  allWorkers: Worker[];
  buses: Bus[];
  companyDrivers?: CompanyDriver[];
  salaries?: SalaryRecord[];
  initialTab?: WorkerFormTab;
  initialEditHistoryId?: string | null;
  onSave: (
    workerData: Omit<Worker, 'id'>,
    targetWorkerId?: string,
    busReassignment?: { replacedBusLocation?: string; transferMode?: 'transfer' | 'correction' }
  ) => Promise<void> | void;
  onClose: () => void;
}

type WorkerFormTab = 'basic' | 'work' | 'bus' | 'archive';

const NATIONALITY_OPTIONS = [
  'غير سعودي',
  'السعودية',
  'مصر',
  'اليمن',
  'باكستان',
  'الهند',
  'بنغلاديش',
  'السودان',
  'الأردن',
  'سوريا',
  'الفلبين',
  'نيبال'
];

const isSaudiNationality = (nat?: string) => {
  const clean = (nat || '').trim();
  return clean === 'السعودية' || clean === 'سعودي' || clean === 'سعودية';
};

const toWesternDigits = (val: string) =>
  val.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 1632));

const normalizeDateToISO = (dateStr?: string) => {
  if (!dateStr) return '';
  const trimmed = toWesternDigits(String(dateStr)).trim();
  if (!trimmed) return '';
  const ymdMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return trimmed;
};

const isValidISODate = (val: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

const normalizeSaudiMobile = (raw: string) => {
  let digits = toWesternDigits(raw).replace(/[^0-9]/g, '');
  if (digits.startsWith('00966')) digits = digits.slice(5);
  else if (digits.startsWith('966') && digits.length >= 12) digits = digits.slice(3);
  if (digits.startsWith('5')) digits = `0${digits}`;
  return digits.slice(0, 10);
};

interface DateFieldProps {
  name?: string;
  value: string;
  onChange: (isoValue: string) => void;
  placeholder?: string;
  hasError?: boolean;
  isAutoFilled?: boolean;
}

const DateFieldYYYYMMDD: React.FC<DateFieldProps> = ({
  name,
  value,
  onChange,
  placeholder = 'YYYY-MM-DD',
  hasError = false,
  isAutoFilled = false
}) => {
  const pickerValue = isValidISODate(value) ? value : '';
  return (
    <div
      dir="ltr"
      className={`relative flex items-center w-full border rounded-xl overflow-hidden transition-all ${
        hasError
          ? 'border-red-400 bg-red-50/40 dark:bg-red-950/20 focus-within:ring-2 focus-within:ring-red-400/20'
          : isAutoFilled
          ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/60 dark:bg-indigo-950/30 focus-within:ring-2 focus-within:ring-indigo-500/20'
          : 'border-border bg-background focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20'
      }`}
    >
      <input
        type="text"
        name={name}
        dir="ltr"
        inputMode="numeric"
        maxLength={10}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          const clean = toWesternDigits(e.target.value).replace(/[^\d-]/g, '');
          onChange(clean);
        }}
        onBlur={() => {
          if (value) {
            const normalized = normalizeDateToISO(value);
            if (normalized !== value) onChange(normalized);
          }
        }}
        className="flex-1 bg-transparent px-3.5 py-2.5 text-sm font-mono font-bold text-text-main outline-none text-left min-w-0"
      />
      <label
        className="relative px-3 py-2.5 border-l border-border/70 text-text-muted hover:text-primary hover:bg-slate-100/70 dark:hover:bg-slate-800/70 cursor-pointer flex items-center justify-center shrink-0 transition-colors"
        title="اختيار التاريخ من التقويم"
      >
        <Calendar className="w-4 h-4" />
        <input
          type="date"
          lang="en-CA"
          dir="ltr"
          tabIndex={-1}
          value={pickerValue}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
        />
      </label>
    </div>
  );
};

export const WorkerForm: React.FC<WorkerFormProps> = ({ 
  worker, 
  allWorkers, 
  buses, 
  companyDrivers = [], 
  salaries = [],
  initialTab,
  initialEditHistoryId,
  onSave, 
  onClose 
}) => {
  const { profile } = useAuth();
  const canAccessSalaries = profile?.role === 'admin';

  const [activeTab, setActiveTab] = useState<WorkerFormTab>(initialTab || 'basic');
  const [nationality, setNationality] = useState<string>('غير سعودي');
  const [formData, setFormData] = useState<Omit<Worker, 'id'>>({
    workerNumber: '',
    name: '',
    iqamaNumber: '',
    nationalId: '',
    mobileNumber: '',
    recruitmentCompany: '',
    workplace: '',
    basicSalary: undefined,
    startDate: new Date().toISOString().split('T')[0],
    endDate: '',
    clientName: '',
    assignedBusId: '',
    assignedBusOperationalNumber: '',
    assignedBusPlateNumber: '',
    previousBuses: '',
    fleetSerialNumber: '',
    workHistory: [],
    notes: ''
  });

  const initialSnapshotRef = useRef<string>('');
  const submitLockRef = useRef(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formSaveError, setFormSaveError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferPendingSaveData, setTransferPendingSaveData] = useState<Omit<Worker, 'id'> | null>(null);
  const [transferModalError, setTransferModalError] = useState<string | null>(null);
  const [pendingIsReassignment, setPendingIsReassignment] = useState(false);
  const [pendingTransferMode, setPendingTransferMode] = useState<'transfer' | 'correction' | undefined>(undefined);

  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [pendingSaveData, setPendingSaveData] = useState<Omit<Worker, 'id'> | null>(null);
  const [replacedBusLocationChoice, setReplacedBusLocationChoice] = useState('');
  const [customReplacedBusLocation, setCustomReplacedBusLocation] = useState('');
  const [reassignmentLocationError, setReassignmentLocationError] = useState<string | null>(null);

  // Track if this worker was linked to an existing worker in allWorkers
  const [activeWorkerToUpdate, setActiveWorkerToUpdate] = useState<Worker | null>(worker);

  useEffect(() => {
    setActiveWorkerToUpdate(worker);
  }, [worker]);

  // Bus searchable selector state
  const [busSearch, setBusSearch] = useState('');

  // Collapsible Work History section (collapsed by default)
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isAdvancedArchiveOpen, setIsAdvancedArchiveOpen] = useState(false);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [historyFormError, setHistoryFormError] = useState<string | null>(null);
  const [confirmDeleteHistoryId, setConfirmDeleteHistoryId] = useState<string | null>(null);

  // State for adding/editing a historical work record
  const [isAddingHistory, setIsAddingHistory] = useState(false);
  const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
  const [suggestedNewStartDate, setSuggestedNewStartDate] = useState<string>('');
  const [historyItem, setHistoryItem] = useState<Omit<WorkerPreviousWork, 'id'>>({
    clientOrProject: '',
    workplace: '',
    startDate: '',
    endDate: '',
    basicSalary: undefined,
    role: '',
    notes: ''
  });

  // States for importing fleet driver by serial number or selection
  const [selectedSerialInput, setSelectedSerialInput] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [importedDriver, setImportedDriver] = useState<CompanyDriver | null>(null);
  const [importMessage, setImportMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [autoFilledFields, setAutoFilledFields] = useState<Set<string>>(new Set());

  const handleFetchDriverData = (overrideDriver?: CompanyDriver) => {
    let target = overrideDriver;
    if (!target) {
      const cleanInput = selectedSerialInput.trim();
      const numOnly = cleanInput.replace(/[^0-9]/g, '');
      if (numOnly) {
        target = companyDrivers.find(d => String(d.serialNumber) === numOnly);
      }
      if (!target && selectedDriverId) {
        target = companyDrivers.find(d => d.id === selectedDriverId);
      }
      if (!target && cleanInput) {
        target = companyDrivers.find(d => 
          d.fullName.toLowerCase().includes(cleanInput.toLowerCase()) ||
          (d.iqamaNumber && d.iqamaNumber.trim() === cleanInput) ||
          (d.borderNumber && d.borderNumber.trim() === cleanInput)
        );
      }
    }

    if (!target) {
      setImportMessage({
        type: 'error',
        text: `لم يتم العثور على أي سائق بالرقم التسلسلي (${selectedSerialInput || 'فارغ'}). تأكد من الرقم أو اختر السائق من القائمة.`
      });
      setImportedDriver(null);
      return;
    }

    // Match bus if driver has busNumber
    const driverBusNum = (target.busNumber || '').trim();
    let assignedBusId = '';
    let assignedBusPlate = '';
    let assignedBusOp = driverBusNum;

    if (driverBusNum) {
      const matchedBus = buses.find(b => 
        b.operationalNumber === driverBusNum || 
        b.plateNumber === driverBusNum ||
        b.id === driverBusNum
      );
      if (matchedBus) {
        assignedBusId = matchedBus.id;
        assignedBusOp = matchedBus.operationalNumber;
        assignedBusPlate = matchedBus.plateNumber;
      }
    }

    // Determine School Transport location (ينبع - القصيم - محايل عسير)
    const isSchool = isSchoolTransportLocation(target.workplace) || 
                    isSchoolTransportLocation(target.notes) || 
                    target.driverClassification === 'النقل المدرسي';

    let defaultWorkplace = target.workplace || '';
    let defaultClient = '';
    if (isSchool) {
      if (target.workplace?.includes('ينبع')) defaultWorkplace = 'ينبع - النقل المدرسي';
      else if (target.workplace?.includes('القصيم')) defaultWorkplace = 'القصيم - النقل المدرسي';
      else if (target.workplace?.includes('محايل') || target.workplace?.includes('عسير')) defaultWorkplace = 'محايل عسير - النقل المدرسي';
      else defaultWorkplace = 'النقل المدرسي (ينبع / القصيم / محايل عسير)';
      defaultClient = 'النقل المدرسي';
    } else {
      defaultWorkplace = target.workplace || 'نقل عمال';
      defaultClient = target.workplace || 'نقل عمال';
    }

    const newIqama = target.iqamaNumber ? toWesternDigits(target.iqamaNumber.trim()) : '';
    const newBorder = target.borderNumber ? toWesternDigits(target.borderNumber.trim()) : '';
    const normalizedMobile = target.mobileNumber ? normalizeSaudiMobile(target.mobileNumber) : '';
    const driverNationality = (target.nationality || '').trim();

    // Check if this driver already has a record in allWorkers by Iqama or Border number
    const existingWorkerMatch = allWorkers.find(w => {
      const wIqama = (w.iqamaNumber || '').trim();
      const wNational = (w.nationalId || '').trim();
      return (
        (newIqama && (wIqama === newIqama || wNational === newIqama)) ||
        (newBorder && (wIqama === newBorder || wNational === newBorder))
      );
    });

    const filledKeys = new Set<string>();

    if (existingWorkerMatch) {
      setActiveWorkerToUpdate(existingWorkerMatch);
      const nextNationality = driverNationality || (existingWorkerMatch as any).nationality || (existingWorkerMatch.nationalId && !existingWorkerMatch.iqamaNumber ? 'السعودية' : 'غير سعودي');
      if (driverNationality) filledKeys.add('nationality');
      if (target.fullName) filledKeys.add('name');
      if (normalizedMobile) filledKeys.add('mobileNumber');
      if (newIqama) filledKeys.add('iqamaNumber');
      if (newBorder && isSaudiNationality(nextNationality)) filledKeys.add('nationalId');
      if (defaultWorkplace) filledKeys.add('workplace');
      if (defaultClient) filledKeys.add('clientName');
      if (assignedBusOp || assignedBusId) filledKeys.add('assignedBusId');
      if (!existingWorkerMatch.recruitmentCompany) filledKeys.add('recruitmentCompany');
      if (!existingWorkerMatch.notes) filledKeys.add('notes');

      setNationality(nextNationality);
      setFormData(prev => ({
        ...prev,
        workerNumber: existingWorkerMatch.workerNumber,
        name: target.fullName || existingWorkerMatch.name,
        mobileNumber: normalizedMobile || normalizeSaudiMobile(existingWorkerMatch.mobileNumber || prev.mobileNumber),
        iqamaNumber: newIqama || existingWorkerMatch.iqamaNumber,
        nationalId: newBorder || existingWorkerMatch.nationalId || prev.nationalId,
        workplace: defaultWorkplace || existingWorkerMatch.workplace || prev.workplace,
        clientName: defaultClient || existingWorkerMatch.clientName || prev.clientName,
        assignedBusId: assignedBusId || existingWorkerMatch.assignedBusId || prev.assignedBusId,
        assignedBusOperationalNumber: assignedBusOp || existingWorkerMatch.assignedBusOperationalNumber || prev.assignedBusOperationalNumber,
        assignedBusPlateNumber: assignedBusPlate || existingWorkerMatch.assignedBusPlateNumber || prev.assignedBusPlateNumber,
        recruitmentCompany: prev.recruitmentCompany || existingWorkerMatch.recruitmentCompany || (target.driverType === 'موسمي' ? 'موسم 1448 هـ' : 'سائقي أسطول الشركة المعتمدين'),
        previousBuses: existingWorkerMatch.previousBuses || prev.previousBuses || '',
        fleetSerialNumber: target.serialNumber ? String(target.serialNumber) : (existingWorkerMatch.fleetSerialNumber || prev.fleetSerialNumber || ''),
        workHistory: existingWorkerMatch.workHistory || prev.workHistory || [],
        notes: existingWorkerMatch.notes || prev.notes || `سائق معتمد بالأسطول رقم متسلسل #${target.serialNumber || ''}`
      }));

      setAutoFilledFields(filledKeys);
      setFieldErrors({});
      setSelectedSerialInput(String(target.serialNumber || ''));
      setSelectedDriverId(target.id);
      setImportedDriver(target);
      setImportMessage({
        type: 'success',
        text: `تمت تعبئة ${filledKeys.size} حقول — تم ربط السائق "${target.fullName}" بملفه الحالي (#${existingWorkerMatch.workerNumber}).`
      });
      return;
    }

    setActiveWorkerToUpdate(null);
    const nextNationality = driverNationality || (nationality !== 'غير سعودي' ? nationality : 'غير سعودي');
    if (driverNationality) {
      setNationality(driverNationality);
      filledKeys.add('nationality');
    }
    if (target.fullName) filledKeys.add('name');
    if (normalizedMobile) filledKeys.add('mobileNumber');
    if (newIqama) filledKeys.add('iqamaNumber');
    if (newBorder && isSaudiNationality(nextNationality)) filledKeys.add('nationalId');
    if (defaultWorkplace) filledKeys.add('workplace');
    if (defaultClient) filledKeys.add('clientName');
    if (assignedBusOp || assignedBusId) filledKeys.add('assignedBusId');
    filledKeys.add('recruitmentCompany');
    filledKeys.add('notes');

    setFormData(prev => ({
      ...prev,
      name: target.fullName,
      mobileNumber: normalizedMobile || prev.mobileNumber,
      iqamaNumber: newIqama,
      nationalId: newBorder || prev.nationalId,
      workplace: defaultWorkplace || prev.workplace,
      clientName: defaultClient || prev.clientName,
      assignedBusId: assignedBusId || prev.assignedBusId,
      assignedBusOperationalNumber: assignedBusOp || prev.assignedBusOperationalNumber,
      assignedBusPlateNumber: assignedBusPlate || prev.assignedBusPlateNumber,
      recruitmentCompany: prev.recruitmentCompany || (target.driverType === 'موسمي' ? 'موسم 1448 هـ' : 'سائقي أسطول الشركة المعتمدين'),
      fleetSerialNumber: target.serialNumber ? String(target.serialNumber) : (prev.fleetSerialNumber || ''),
      notes: prev.notes 
        ? `${prev.notes}\n[تم جلب البيانات من سائق الأسطول رقم متسلسل #${target.serialNumber || ''}]` 
        : `سائق معتمد بالأسطول رقم متسلسل #${target.serialNumber || ''}`
    }));

    setAutoFilledFields(filledKeys);
    setFieldErrors({});
    setSelectedSerialInput(String(target.serialNumber || ''));
    setSelectedDriverId(target.id);
    setImportedDriver(target);
    setImportMessage({
      type: 'success',
      text: `تمت تعبئة ${filledKeys.size} حقول من سجل السائق "${target.fullName}" (رقم متسلسل #${target.serialNumber || '—'}).`
    });
  };

  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const targetKey = worker ? `edit:${worker.id}` : 'new';
    if (!worker && initializedKeyRef.current === 'new') {
      return;
    }
    initializedKeyRef.current = targetKey;

    setFieldErrors({});
    setAutoFilledFields(new Set());
    if (worker) {
      const inferredNationality =
        (worker as any).nationality ||
        (worker.nationalId && !worker.iqamaNumber ? 'السعودية' : 'غير سعودي');
      const initialData: Omit<Worker, 'id'> = {
        workerNumber: worker.workerNumber,
        name: worker.name,
        iqamaNumber: toWesternDigits(worker.iqamaNumber || ''),
        nationalId: toWesternDigits(worker.nationalId || ''),
        mobileNumber: normalizeSaudiMobile(worker.mobileNumber || ''),
        recruitmentCompany: worker.recruitmentCompany || '',
        workplace: worker.workplace || '',
        basicSalary: worker.basicSalary,
        startDate: normalizeDateToISO(worker.startDate),
        endDate: normalizeDateToISO(worker.endDate || ''),
        clientName: worker.clientName || '',
        assignedBusId: worker.assignedBusId || '',
        assignedBusOperationalNumber: worker.assignedBusOperationalNumber || '',
        assignedBusPlateNumber: worker.assignedBusPlateNumber || '',
        previousBuses: worker.previousBuses || '',
        fleetSerialNumber: worker.fleetSerialNumber || '',
        workHistory: worker.workHistory || [],
        notes: worker.notes || ''
      };
      setNationality(inferredNationality);
      setFormData(initialData);
      initialSnapshotRef.current = JSON.stringify({ ...initialData, nationality: inferredNationality });

      if (initialTab) {
        setActiveTab(initialTab);
      }
      if (initialTab === 'archive' || initialEditHistoryId) {
        setActiveTab('archive');
        setIsArchiveOpen(true);
        if (initialEditHistoryId) {
          const targetHist = (worker.workHistory || []).find(h => h.id === initialEditHistoryId);
          if (targetHist) {
            setHistoryItem({
              clientOrProject: targetHist.clientOrProject,
              workplace: targetHist.workplace || '',
              startDate: normalizeDateToISO(targetHist.startDate || ''),
              endDate: normalizeDateToISO(targetHist.endDate || ''),
              basicSalary: targetHist.basicSalary,
              role: targetHist.role || '',
              notes: targetHist.notes || ''
            });
            setSuggestedNewStartDate('');
            setEditingHistoryId(targetHist.id);
            setIsAddingHistory(true);
          }
        }
      }
    } else {
      const numbers = allWorkers
        .map(w => parseInt(w.workerNumber, 10))
        .filter(num => !isNaN(num) && isFinite(num));
      const max = numbers.length > 0 ? Math.max(...numbers) : 0;
      const nextNum = (max + 1).toString();
      const todayIso = new Date().toISOString().split('T')[0];
      const initialData: Omit<Worker, 'id'> = {
        workerNumber: nextNum,
        name: '',
        iqamaNumber: '',
        nationalId: '',
        mobileNumber: '',
        recruitmentCompany: '',
        workplace: '',
        basicSalary: undefined,
        startDate: todayIso,
        endDate: '',
        clientName: '',
        assignedBusId: '',
        assignedBusOperationalNumber: '',
        assignedBusPlateNumber: '',
        previousBuses: '',
        fleetSerialNumber: '',
        workHistory: [],
        notes: ''
      };
      setNationality('غير سعودي');
      setFormData(initialData);
      initialSnapshotRef.current = JSON.stringify({ ...initialData, nationality: 'غير سعودي' });
    }
  }, [worker, allWorkers, initialTab, initialEditHistoryId]);

  const isDirty = useMemo(() => {
    if (!initialSnapshotRef.current) return false;
    return JSON.stringify({ ...formData, nationality }) !== initialSnapshotRef.current;
  }, [formData, nationality]);

  // Real-time check to prevent adding duplicate workers based on Iqama or National ID
  const duplicateWorker = React.useMemo(() => {
    const cleanIqama = formData.iqamaNumber ? formData.iqamaNumber.trim() : '';
    const cleanNationalId = formData.nationalId ? formData.nationalId.trim() : '';

    if (!cleanIqama && !cleanNationalId) return null;

    const activeId = activeWorkerToUpdate?.id || worker?.id;

    return allWorkers.find(w => {
      // Exclude current worker if editing or if linked to existing worker
      if (activeId && w.id === activeId) return false;

      const wIqama = w.iqamaNumber ? w.iqamaNumber.trim() : '';
      const wNational = w.nationalId ? w.nationalId.trim() : '';

      if (cleanIqama && ((wIqama && wIqama === cleanIqama) || (wNational && wNational === cleanIqama))) {
        return true;
      }
      if (cleanNationalId && ((wIqama && wIqama === cleanNationalId) || (wNational && wNational === cleanNationalId))) {
        return true;
      }
      return false;
    }) || null;
  }, [formData.iqamaNumber, formData.nationalId, allWorkers, worker, activeWorkerToUpdate]);


  // Soft non-blocking validation warnings for archived period form
  const historySoftWarnings = useMemo(() => {
    if (!isAddingHistory) return [] as string[];
    const warnings: string[] = [];
    const startIso = normalizeIsoDateString(historyItem.startDate);
    const endIso = normalizeIsoDateString(historyItem.endDate);

    if (startIso && endIso && endIso < startIso) {
      warnings.push(`تاريخ نهاية الفترة (${endIso}) يسبق تاريخ بدايتها (${startIso}).`);
    }

    const currStartNum = toUtcDayNumber(startIso);
    const currEndNum = toUtcDayNumber(endIso);

    if (currStartNum !== null) {
      const otherPeriods: Array<{ label: string; startIso: string; endIso: string }> = (formData.workHistory || [])
        .filter((item) => item.id !== editingHistoryId)
        .map((item) => ({
          label: item.workplace || item.clientOrProject || 'فترة مؤرشفة أخرى',
          startIso: normalizeIsoDateString(item.startDate),
          endIso: normalizeIsoDateString(item.endDate)
        }));

      const activeWorkStart = normalizeIsoDateString(formData.startDate);
      const activeWorkEnd = normalizeIsoDateString(formData.endDate);
      if (activeWorkStart) {
        otherPeriods.push({
          label: `العمل الحالي (${formData.workplace || formData.clientName || 'الحالي'})`,
          startIso: activeWorkStart,
          endIso: activeWorkEnd
        });
      }

      otherPeriods.forEach((other) => {
        if (!other.startIso) return;
        const otherStartNum = toUtcDayNumber(other.startIso);
        const otherEndNum = toUtcDayNumber(other.endIso);
        if (otherStartNum === null) return;

        // Overlap check (inclusive day ranges)
        const endsBeforeOther = currEndNum !== null && currEndNum < otherStartNum;
        const startsAfterOther = otherEndNum !== null && currStartNum > otherEndNum;
        if (!endsBeforeOther && !startsAfterOther) {
          warnings.push(`تداخل في التواريخ مع "${other.label}" (${other.startIso} ← ${other.endIso || 'مستمر'}).`);
          return;
        }

        // Gap check (only when directly adjacent chronologically)
        if (currEndNum !== null && currEndNum < otherStartNum) {
          const gap = otherStartNum - currEndNum - 1;
          if (gap > 0 && gap <= 60) {
            warnings.push(`يوجد فراغ ${gap} أيام بين نهاية هذه الفترة وبداية "${other.label}".`);
          }
        } else if (otherEndNum !== null && otherEndNum < currStartNum) {
          const gap = currStartNum - otherEndNum - 1;
          if (gap > 0 && gap <= 60) {
            warnings.push(`يوجد فراغ ${gap} أيام بين نهاية "${other.label}" وبداية هذه الفترة.`);
          }
        }
      });
    }

    return warnings;
  }, [isAddingHistory, historyItem.startDate, historyItem.endDate, formData.workHistory, formData.startDate, formData.endDate, formData.workplace, formData.clientName, editingHistoryId]);

  const suggestedArchiveEndDate = useMemo(() => {
    const newStartIso = normalizeIsoDateString(suggestedNewStartDate || formData.startDate);
    const histStartIso = normalizeIsoDateString(historyItem.startDate);
    if (!newStartIso || !histStartIso) return '';
    if (newStartIso <= histStartIso) return '';
    return subtractOneDayIso(newStartIso);
  }, [suggestedNewStartDate, formData.startDate, historyItem.startDate]);

  // Handle adding or updating a work history item
  const handleSaveHistoryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!historyItem.clientOrProject.trim()) {
      setHistoryFormError('يرجى كتابة اسم العميل أو المشروع السابق (مثل: أمكور)');
      return;
    }
    setHistoryFormError(null);

    const parsedBasicSalary =
      historyItem.basicSalary !== undefined &&
      historyItem.basicSalary !== null &&
      String(historyItem.basicSalary).trim() !== '' &&
      !isNaN(Number(historyItem.basicSalary))
        ? Math.max(0, Number(historyItem.basicSalary))
        : undefined;

    const cleanHistoryPayload: Omit<WorkerPreviousWork, 'id'> = {
      clientOrProject: historyItem.clientOrProject.trim(),
      workplace: (historyItem.workplace || '').trim(),
      startDate: normalizeDateToISO(historyItem.startDate || ''),
      endDate: normalizeDateToISO(historyItem.endDate || ''),
      role: (historyItem.role || '').trim(),
      notes: (historyItem.notes || '').trim(),
      ...(parsedBasicSalary !== undefined ? { basicSalary: parsedBasicSalary } : {})
    };

    if (editingHistoryId) {
      setFormData(prev => ({
        ...prev,
        workHistory: (prev.workHistory || []).map(item => 
          item.id === editingHistoryId 
            ? { ...cleanHistoryPayload, id: editingHistoryId } 
            : item
        )
      }));
    } else {
      const newItem: WorkerPreviousWork = {
        ...cleanHistoryPayload,
        id: 'hist_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4)
      };
      setFormData(prev => ({
        ...prev,
        workHistory: [...(prev.workHistory || []), newItem]
      }));
    }

    setHistoryItem({
      clientOrProject: '',
      workplace: '',
      startDate: '',
      endDate: '',
      basicSalary: undefined,
      role: '',
      notes: ''
    });
    setSuggestedNewStartDate('');
    setEditingHistoryId(null);
    setIsAddingHistory(false);
  };

  const handleEditHistoryItem = (item: WorkerPreviousWork) => {
    setHistoryItem({
      clientOrProject: item.clientOrProject,
      workplace: item.workplace || '',
      startDate: normalizeDateToISO(item.startDate || ''),
      endDate: normalizeDateToISO(item.endDate || ''),
      basicSalary: item.basicSalary,
      role: item.role || '',
      notes: item.notes || ''
    });
    setSuggestedNewStartDate('');
    setEditingHistoryId(item.id);
    setIsAddingHistory(true);
    setIsArchiveOpen(true);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setFormData(prev => ({
      ...prev,
      workHistory: (prev.workHistory || []).filter(item => item.id !== id)
    }));
    setConfirmDeleteHistoryId(null);
  };

  // Open archive sub-form pre-filled with current work & salary (editable before saving)
  const handleArchiveCurrentWork = () => {
    if (!formData.clientName && !formData.workplace) {
      setArchiveNotice('لا توجد بيانات حالية للعميل أو مكان العمل لأرشفتها.');
      return;
    }

    const originalStart = normalizeDateToISO(worker?.startDate || '');
    const currentStart = normalizeDateToISO(formData.startDate || '');
    const hasUpdatedStartDate = Boolean(originalStart && currentStart && currentStart > originalStart);
    const prefillStartDate = hasUpdatedStartDate ? originalStart : currentStart;
    const prefillEndDate = hasUpdatedStartDate
      ? subtractOneDayIso(currentStart)
      : normalizeDateToISO(formData.endDate || '');

    setHistoryItem({
      clientOrProject: formData.clientName || formData.workplace || 'مشروع سابق',
      workplace: formData.workplace || '',
      startDate: prefillStartDate,
      endDate: prefillEndDate,
      basicSalary: formData.basicSalary,
      role: 'سائق / عامل',
      notes: 'أرشفة العمل الحالي'
    });
    setSuggestedNewStartDate(hasUpdatedStartDate ? currentStart : '');
    setHistoryFormError(null);
    setEditingHistoryId(null);
    setIsAddingHistory(true);
    setIsArchiveOpen(true);
    setArchiveNotice('راجع التواريخ والراتب الأساسي للفترة المؤرشفة ثم اضغط "إضافة إلى الأرشيف".');
  };

  const validateForm = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    const saudi = isSaudiNationality(nationality);
    const cleanIqama = (formData.iqamaNumber || '').trim();
    const cleanNatId = (formData.nationalId || '').trim();
    const cleanMobile = (formData.mobileNumber || '').trim();

    if (!formData.name.trim()) {
      errors.name = 'اسم العامل الكامل مطلوب';
    }

    if (saudi) {
      if (!cleanNatId) {
        errors.nationalId = 'رقم الهوية الوطنية مطلوب للسعوديين';
      } else if (!/^\d{10}$/.test(cleanNatId)) {
        errors.nationalId = 'رقم الهوية الوطنية يجب أن يتكون من 10 أرقام';
      }
      if (cleanIqama && !/^\d{10}$/.test(cleanIqama)) {
        errors.iqamaNumber = 'رقم الإقامة يجب أن يتكون من 10 أرقام';
      }
    } else {
      if (!cleanIqama) {
        errors.iqamaNumber = 'رقم الإقامة مطلوب (10 أرقام)';
      } else if (!/^\d{10}$/.test(cleanIqama)) {
        errors.iqamaNumber = 'رقم الإقامة يجب أن يتكون من 10 أرقام';
      }
    }

    if (duplicateWorker) {
      const msg = `مسجل مسبقاً للعامل "${duplicateWorker.name}" (#${duplicateWorker.workerNumber})`;
      if (saudi && cleanNatId) errors.nationalId = msg;
      else errors.iqamaNumber = msg;
    }

    if (cleanMobile && !/^05\d{8}$/.test(cleanMobile)) {
      errors.mobileNumber = 'رقم الجوال يجب أن يبدأ بـ 05 ويتكون من 10 أرقام';
    }

    if (!formData.startDate.trim()) {
      errors.startDate = 'تاريخ بداية العمل مطلوب';
    } else if (!isValidISODate(formData.startDate.trim())) {
      errors.startDate = 'يرجى إدخال التاريخ بصيغة YYYY-MM-DD';
    }

    if (formData.endDate.trim() && !isValidISODate(formData.endDate.trim())) {
      errors.endDate = 'يرجى إدخال تاريخ الانتهاء بصيغة YYYY-MM-DD';
    }

    return errors;
  };

  const executeSaveWithLock = async (
    payload: Omit<Worker, 'id'>,
    targetId?: string,
    options?: { replacedBusLocation?: string; transferMode?: 'transfer' | 'correction' }
  ) => {
    if (submitLockRef.current || isSubmitting) return;
    submitLockRef.current = true;
    setIsSubmitting(true);
    setFormSaveError(null);
    try {
      await onSave(payload, targetId, options);
    } catch (err) {
      setFormSaveError(
        err instanceof Error && err.message
          ? 'تعذر إتمام عملية الحفظ في قاعدة البيانات. لم يتم تعديل بيانات العامل أو الأرشيف.'
          : 'حدث خطأ أثناء الحفظ. لم يتم تعديل البيانات.'
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      if (errors.name || errors.iqamaNumber || errors.nationalId || errors.mobileNumber) {
        setActiveTab('basic');
      } else if (errors.startDate || errors.endDate) {
        setActiveTab('work');
      }
      return;
    }

    setFieldErrors({});
    setFormSaveError(null);
    let finalNotes = formData.notes;
    let finalPreviousBuses = formData.previousBuses || '';
    const currentTarget = activeWorkerToUpdate || worker;
    const oldBusId = currentTarget?.assignedBusId || '';
    const oldBusOp = (currentTarget?.assignedBusOperationalNumber || '').trim();
    const isReassignment = Boolean(
      (oldBusId && oldBusId !== formData.assignedBusId) ||
      (oldBusOp && oldBusOp !== (formData.assignedBusOperationalNumber || '').trim())
    );
    
    if (isReassignment && currentTarget) {
      const today = new Date();
      const dateStr = today.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
      const historyHeader = "--- سجل الحافلات السابقة ---";
      let nextIndex = 1;

      if (finalNotes && finalNotes.includes(historyHeader)) {
        const historyPart = finalNotes.split(historyHeader)[1];
        const matches = historyPart.match(/\d+-\s/g);
        if (matches) {
          nextIndex = matches.length + 1;
        }
      }
      
      const logEntry = `${nextIndex}- تم فك الارتباط في ${dateStr} عن الحافلة رقم تشغيل: ${currentTarget.assignedBusOperationalNumber} / رقم اللوحة: ${currentTarget.assignedBusPlateNumber || '—'}`;
      
      if (!finalNotes || !finalNotes.includes(historyHeader)) {
        finalNotes = finalNotes ? `${finalNotes}\n\n${historyHeader}\n${logEntry}` : `${historyHeader}\n${logEntry}`;
      } else {
        finalNotes = `${finalNotes}\n${logEntry}`;
      }

      if (oldBusOp) {
        const existingList = finalPreviousBuses 
          ? finalPreviousBuses.split(/[\s,،\-]+/).map(item => item.trim()).filter(Boolean) 
          : [];
        if (!existingList.includes(oldBusOp)) {
          existingList.push(oldBusOp);
          finalPreviousBuses = existingList.join(' - ');
        }
      }
    }

    const saveData: Omit<Worker, 'id'> & { nationality?: string } = {
      ...formData,
      nationality: nationality === 'غير سعودي' ? '' : nationality,
      notes: finalNotes,
      previousBuses: finalPreviousBuses,
      workHistory: formData.workHistory || []
    };

    const activeTargetId = activeWorkerToUpdate?.id || worker?.id;

    // Only for existing workers (not new workers): ask whether workplace/client change is a transfer or correction
    if (currentTarget && activeTargetId && hasWorkSiteOrClientChanged(currentTarget, formData)) {
      setTransferPendingSaveData(saveData);
      setPendingIsReassignment(isReassignment);
      setPendingTransferMode(undefined);
      setTransferModalError(null);
      setShowTransferModal(true);
      return;
    }

    if (isReassignment) {
      setPendingSaveData(saveData);
      setPendingTransferMode(undefined);
      setReplacedBusLocationChoice('');
      setCustomReplacedBusLocation('');
      setReassignmentLocationError(null);
      setShowConfirmModal(true);
    } else {
      await executeSaveWithLock(saveData, activeTargetId);
    }
  };

  const handleConfirmTransferChoice = async (mode: 'transfer' | 'correction') => {
    if (submitLockRef.current || isSubmitting || !transferPendingSaveData) return;
    const currentTarget = activeWorkerToUpdate || worker;
    const activeTargetId = currentTarget?.id;

    if (!currentTarget || !activeTargetId) {
      setShowTransferModal(false);
      return;
    }

    let finalData: Omit<Worker, 'id'> = transferPendingSaveData;

    if (mode === 'transfer') {
      const prepared = prepareWorkerTransferSave(currentTarget, transferPendingSaveData);
      if (prepared.ok === false) {
        setTransferModalError(prepared.error);
        return;
      }
      finalData = prepared.data;
    }

    setTransferModalError(null);
    setShowTransferModal(false);

    if (pendingIsReassignment) {
      setPendingSaveData(finalData);
      setPendingTransferMode(mode);
      setReplacedBusLocationChoice('');
      setCustomReplacedBusLocation('');
      setReassignmentLocationError(null);
      setShowConfirmModal(true);
    } else {
      await executeSaveWithLock(finalData, activeTargetId, { transferMode: mode });
    }
  };

  const availableLocations = React.useMemo(() => {
    const locs = new Set<string>(['في الشركة', 'تحت الصيانة / الورشة']);
    buses.forEach(b => {
      const normalized = normalizeBusLocation(b.location);
      if (normalized) locs.add(normalized);
    });
    allWorkers.forEach(w => {
      const wp = (w.workplace || '').trim();
      if (wp && wp !== 'غير محدد') locs.add(wp);
    });
    return Array.from(locs);
  }, [buses, allWorkers]);

  const currentAssignedTarget = activeWorkerToUpdate || worker;
  const paidSalaryConflict = React.useMemo(() => {
    if (!showTransferModal || !currentAssignedTarget?.id) return null;
    return checkPaidSalaryConflictForDate(
      salaries,
      currentAssignedTarget.id,
      transferPendingSaveData?.startDate || formData.startDate
    );
  }, [showTransferModal, salaries, currentAssignedTarget, transferPendingSaveData, formData.startDate]);

  const replacedBusRecord = React.useMemo(() => {
    if (!currentAssignedTarget) return undefined;
    return (
      buses.find(b => b.id === currentAssignedTarget.assignedBusId) ||
      (currentAssignedTarget.assignedBusOperationalNumber
        ? buses.find(b => b.operationalNumber === currentAssignedTarget.assignedBusOperationalNumber)
        : undefined)
    );
  }, [buses, currentAssignedTarget]);

  const handleConfirmSave = async () => {
    if (submitLockRef.current || isSubmitting) return;
    const finalLocation = replacedBusLocationChoice === '__custom__'
      ? customReplacedBusLocation.trim()
      : replacedBusLocationChoice.trim();

    if (!finalLocation) {
      setReassignmentLocationError('يرجى اختيار أو كتابة الموقع الذي ستذهب إليه الحافلة المستبدلة');
      return;
    }

    const activeTargetId = activeWorkerToUpdate?.id || worker?.id;
    if (pendingSaveData) {
      await executeSaveWithLock(pendingSaveData, activeTargetId, {
        replacedBusLocation: finalLocation,
        ...(pendingTransferMode ? { transferMode: pendingTransferMode } : {})
      });
    }
    setShowConfirmModal(false);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    let nextValue = value;

    if (name === 'iqamaNumber' || name === 'nationalId') {
      nextValue = toWesternDigits(value).replace(/\D/g, '').slice(0, 10);
    } else if (name === 'mobileNumber') {
      nextValue = normalizeSaudiMobile(value);
    }

    setAutoFilledFields(prev => {
      if (!prev.has(name)) return prev;
      const next = new Set(prev);
      next.delete(name);
      return next;
    });

    setFieldErrors(prev => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });

    setFormData(prev => ({ ...prev, [name]: nextValue }));
  };

  const handleAttemptClose = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setShowDiscardModal(true);
    } else {
      onClose();
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const activeWorkerIdForExclusion = activeWorkerToUpdate?.id || worker?.id;

  const busAssigneeMap = useMemo(() => {
    const map = new Map<string, Worker>();
    allWorkers.forEach(w => {
      if (activeWorkerIdForExclusion && w.id === activeWorkerIdForExclusion) return;
      if (w.endDate && w.endDate < todayStr) return;
      if (w.assignedBusId) map.set(w.assignedBusId, w);
      if (w.assignedBusOperationalNumber) map.set(`op:${w.assignedBusOperationalNumber}`, w);
    });
    return map;
  }, [allWorkers, activeWorkerIdForExclusion, todayStr]);

  const filteredBuses = useMemo(() => {
    const q = busSearch.trim().toLowerCase();
    return buses.filter(b => {
      if (!q) return true;
      return (
        (b.operationalNumber || '').toLowerCase().includes(q) ||
        (b.plateNumber || '').toLowerCase().includes(q) ||
        (b.technicalStatus || '').toLowerCase().includes(q) ||
        (b.category || '').toLowerCase().includes(q)
      );
    });
  }, [buses, busSearch]);

  const previousBusesChips = useMemo(() => {
    if (!formData.previousBuses) return [];
    return formData.previousBuses
      .split(/[\s,،\-]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }, [formData.previousBuses]);

  const tabHasError = {
    basic: Boolean(fieldErrors.name || fieldErrors.iqamaNumber || fieldErrors.nationalId || fieldErrors.mobileNumber || duplicateWorker),
    work: Boolean(fieldErrors.startDate || fieldErrors.endDate),
    bus: false,
    archive: false
  };

  const getFieldHighlightClass = (fieldName: string, hasError?: boolean) => {
    if (hasError) {
      return 'border-red-400 bg-red-50/30 dark:bg-red-950/20 focus:ring-2 focus:ring-red-400/20';
    }
    if (autoFilledFields.has(fieldName)) {
      return 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/60 dark:bg-indigo-950/30 focus:ring-2 focus:ring-indigo-500/20';
    }
    return 'border-border bg-background focus:border-primary focus:ring-2 focus:ring-primary/20';
  };

  return (
    <div className="fixed inset-0 bg-[#00000080] backdrop-blur-sm z-[100] flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-surface w-full max-w-4xl max-h-[92vh] rounded-3xl overflow-hidden shadow-2xl border border-border flex flex-col"
        dir="rtl"
      >
        {/* Header with fixed Worker Number badge */}
        <div className="bg-primary/10 px-6 py-4 text-primary border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
             <div className="w-10 h-10 bg-primary/20 rounded-xl flex items-center justify-center text-primary shrink-0">
                <User className="w-5 h-5" />
             </div>
             <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black truncate">
                    {(worker || activeWorkerToUpdate) ? 'تعديل بيانات وملف العامل' : 'إضافة عامل جديد'}
                  </h2>
                  {formData.workerNumber && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-surface border border-primary/30 text-primary text-xs font-mono font-black tabular-nums">
                      #{activeWorkerToUpdate?.workerNumber || worker?.workerNumber || formData.workerNumber}
                    </span>
                  )}
                </div>
                <p className="text-text-muted text-[10px] uppercase font-bold tracking-wider">نظام الرقابة والأرشفة المهنية - درة المنورة</p>
             </div>
          </div>
          <button
            type="button"
            onClick={handleAttemptClose}
            className="p-2 hover:bg-surface rounded-lg transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5 text-text-muted" />
          </button>
        </div>

        {/* Fixed Top Tabs */}
        <div className="px-6 pt-2 bg-surface border-b border-border flex items-center gap-1 overflow-x-auto shrink-0">
          {(
            [
              { id: 'basic', label: 'أساسي' },
              { id: 'work', label: 'العمل' },
              { id: 'bus', label: 'الحافلة' },
              { id: 'archive', label: 'الأرشيف' }
            ] as const
          ).map(tab => {
            const active = activeTab === tab.id;
            const hasErr = tabHasError[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-2.5 text-xs font-black rounded-t-xl border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-primary text-primary bg-primary/5'
                    : 'border-transparent text-text-muted hover:text-text-main hover:bg-background/60'
                }`}
              >
                <span>{tab.label}</span>
                {hasErr && (
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="p-6 sm:p-7 overflow-y-auto flex-1">
          <form 
            id="worker-form" 
            noValidate
            onSubmit={handleSubmit} 
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
                e.preventDefault();
              }
            }}
            className="space-y-6"
          >
            {/* ======================================================= */}
            {/* TAB 1: أساسي (البيانات الشخصية + جلب سائق أسطول)        */}
            {/* ======================================================= */}
            {activeTab === 'basic' && (
              <div className="space-y-6">
                {/* Quick Driver Auto-Fill from Company Drivers Fleet */}
                {companyDrivers.length > 0 && (
                  <div className="bg-gradient-to-r from-blue-50/80 via-indigo-50/60 to-emerald-50/70 dark:from-slate-800/80 dark:via-indigo-950/30 dark:to-emerald-950/30 border border-indigo-200 dark:border-indigo-800/60 rounded-2xl p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                          <Sparkles className="w-4 h-4 text-amber-300" />
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span>إضافة أحد سائقي الأسطول بالرقم التسلسلي</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 font-bold">
                              {companyDrivers.length} سائق
                            </span>
                          </h3>
                          <p className="text-[11px] text-text-muted font-medium mt-0.5">
                            أدخل الرقم التسلسلي للسائق أو اختره من القائمة لجلب بياناته فورياً
                          </p>
                        </div>
                      </div>

                      {importedDriver && (
                        <button
                          type="button"
                          onClick={() => {
                            setImportedDriver(null);
                            setSelectedSerialInput('');
                            setSelectedDriverId('');
                            setImportMessage(null);
                            setAutoFilledFields(new Set());
                          }}
                          className="text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          إلغاء التحديد
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-1">
                      <div className="md:col-span-4 relative">
                        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 pointer-events-none text-indigo-600 dark:text-indigo-400 font-mono font-black text-xs">
                          <Hash className="w-3.5 h-3.5" />
                        </div>
                        <input
                          type="text"
                          placeholder="الرقم التسلسلي (مثال: 1, 15)..."
                          value={selectedSerialInput}
                          onChange={(e) => setSelectedSerialInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleFetchDriverData();
                            }
                          }}
                          className="w-full pr-8 pl-3 py-2.5 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-xl outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 text-xs font-bold text-slate-900 dark:text-white shadow-2xs"
                        />
                      </div>

                      <div className="md:col-span-5">
                        <select
                          value={selectedDriverId}
                          onChange={(e) => {
                            const drvId = e.target.value;
                            setSelectedDriverId(drvId);
                            if (drvId) {
                              const drv = companyDrivers.find(d => d.id === drvId);
                              if (drv) {
                                setSelectedSerialInput(String(drv.serialNumber || ''));
                                handleFetchDriverData(drv);
                              }
                            }
                          }}
                          className="w-full px-3 py-2.5 bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 rounded-xl outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 text-xs font-bold text-slate-900 dark:text-white shadow-2xs"
                        >
                          <option value="">-- أو اختر السائق من قائمة الأسطول --</option>
                          {companyDrivers
                            .slice()
                            .sort((a, b) => (Number(a.serialNumber) || 0) - (Number(b.serialNumber) || 0))
                            .map(d => (
                              <option key={d.id} value={d.id}>
                                #{d.serialNumber || '—'} - {d.fullName} ({d.iqamaNumber ? `إقامة: ${d.iqamaNumber}` : `حدود: ${d.borderNumber || '—'}`})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="md:col-span-3">
                        <button
                          type="button"
                          onClick={() => handleFetchDriverData()}
                          className="w-full py-2.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm shadow-indigo-600/30 cursor-pointer active:scale-95"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>جلب وتعبئة البيانات</span>
                        </button>
                      </div>
                    </div>

                    {importMessage && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`p-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2 border ${
                          importMessage.type === 'success'
                            ? 'bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800'
                            : 'bg-rose-100/80 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {importMessage.type === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          )}
                          <span>{importMessage.text}</span>
                        </div>
                      </motion.div>
                    )}
                  </div>
                )}

                {/* Section: البيانات الشخصية */}
                <section className="space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-border">
                    <User className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-black text-text-main">البيانات الشخصية</h3>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 1. الاسم أولاً */}
                    <div className="md:col-span-2">
                      <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-primary" />
                        <span>اسم العامل الكامل</span>
                        <span className="text-red-500 font-bold">*</span>
                      </label>
                      <input 
                        name="name"
                        placeholder="الاسم الثلاثي أو الرباعي..."
                        value={formData.name}
                        onChange={handleChange}
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-bold ${getFieldHighlightClass('name', Boolean(fieldErrors.name))}`}
                      />
                      {fieldErrors.name && (
                        <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.name}</p>
                      )}
                    </div>

                    {/* الجنسية */}
                    <div>
                      <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-blue-500" />
                        <span>الجنسية</span>
                      </label>
                      <select
                        value={nationality}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNationality(val);
                          setAutoFilledFields(prev => {
                            if (!prev.has('nationality')) return prev;
                            const next = new Set(prev);
                            next.delete('nationality');
                            return next;
                          });
                          setFieldErrors(prev => {
                            const next = { ...prev };
                            delete next.iqamaNumber;
                            delete next.nationalId;
                            return next;
                          });
                        }}
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-bold ${getFieldHighlightClass('nationality', false)}`}
                      >
                        {NATIONALITY_OPTIONS.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                        {nationality && !NATIONALITY_OPTIONS.includes(nationality) && (
                          <option value={nationality}>{nationality}</option>
                        )}
                      </select>
                    </div>

                    {/* رقم الإقامة */}
                    <div>
                      <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <IdCard className="w-3.5 h-3.5 text-emerald-600" />
                        <span>رقم الإقامة (10 أرقام)</span>
                        {!isSaudiNationality(nationality) && (
                          <span className="text-red-500 font-bold">*</span>
                        )}
                      </label>
                      <input 
                        name="iqamaNumber"
                        dir="ltr"
                        inputMode="numeric"
                        maxLength={10}
                        value={formData.iqamaNumber}
                        onChange={handleChange}
                        placeholder="2XXXXXXXXX"
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm font-mono font-bold outline-none transition-all text-right ${getFieldHighlightClass('iqamaNumber', Boolean(fieldErrors.iqamaNumber || (duplicateWorker && !isSaudiNationality(nationality))))}`}
                      />
                      {fieldErrors.iqamaNumber && (
                        <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.iqamaNumber}</p>
                      )}
                      {!fieldErrors.iqamaNumber && duplicateWorker && formData.iqamaNumber.trim() && (
                        <p className="text-[11px] font-bold text-red-600 mt-1">
                          تنبيه تكرار: رقم الإقامة مسجل للعامل &quot;{duplicateWorker.name}&quot; (#{duplicateWorker.workerNumber})
                        </p>
                      )}
                    </div>

                    {/* رقم الجوال */}
                    <div>
                      <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>رقم الجوال</span>
                      </label>
                      <input 
                        name="mobileNumber"
                        dir="ltr"
                        inputMode="numeric"
                        placeholder="05XXXXXXXX"
                        value={formData.mobileNumber}
                        onChange={handleChange}
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-mono font-bold text-right ${getFieldHighlightClass('mobileNumber', Boolean(fieldErrors.mobileNumber))}`}
                      />
                      {fieldErrors.mobileNumber && (
                        <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.mobileNumber}</p>
                      )}
                    </div>

                    {/* رقم الهوية الوطنية - يظهر فقط عند اختيار الجنسية السعودية */}
                    {isSaudiNationality(nationality) && (
                      <div>
                        <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                          <IdCard className="w-3.5 h-3.5 text-blue-600" />
                          <span>رقم الهوية الوطنية (10 أرقام)</span>
                          <span className="text-red-500 font-bold">*</span>
                        </label>
                        <input 
                          name="nationalId"
                          dir="ltr"
                          inputMode="numeric"
                          maxLength={10}
                          value={formData.nationalId}
                          onChange={handleChange}
                          placeholder="1XXXXXXXXX"
                          className={`w-full border rounded-xl px-4 py-2.5 text-sm font-mono font-bold outline-none transition-all text-right ${getFieldHighlightClass('nationalId', Boolean(fieldErrors.nationalId || (duplicateWorker && isSaudiNationality(nationality))))}`}
                        />
                        {fieldErrors.nationalId && (
                          <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.nationalId}</p>
                        )}
                        {!fieldErrors.nationalId && duplicateWorker && formData.nationalId?.trim() && (
                          <p className="text-[11px] font-bold text-red-600 mt-1">
                            تنبيه تكرار: رقم الهوية مسجل للعامل &quot;{duplicateWorker.name}&quot; (#{duplicateWorker.workerNumber})
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* ======================================================= */}
            {/* TAB 2: العمل (بيانات العمل)                            */}
            {/* ======================================================= */}
            {activeTab === 'work' && (
              <section className="space-y-4">
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <Briefcase className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-black text-text-main">بيانات العمل</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Building className="w-3.5 h-3.5 text-blue-600" />
                      <span>شركة الاستقدام</span>
                    </label>
                    <input 
                      name="recruitmentCompany"
                      placeholder="اسم شركة الاستقدام / الكفيل..."
                      value={formData.recruitmentCompany}
                      onChange={handleChange}
                      className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-bold ${getFieldHighlightClass('recruitmentCompany')}`}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Briefcase className="w-3.5 h-3.5 text-primary" />
                      <span>العميل / المشروع</span>
                    </label>
                    <input 
                      name="clientName"
                      placeholder="مثل: شركة أمكور، عقد الحرم، أرامكو..."
                      value={formData.clientName}
                      onChange={handleChange}
                      className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-bold ${getFieldHighlightClass('clientName')}`}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-600" />
                      <span>مكان العمل</span>
                    </label>
                    <input 
                      name="workplace"
                      placeholder="مثل: المدينة المنورة / الفرع الرئيسي..."
                      value={formData.workplace}
                      onChange={handleChange}
                      className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-bold ${getFieldHighlightClass('workplace')}`}
                    />
                  </div>

                  {canAccessSalaries && (
                    <div>
                      <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                        <CircleDollarSign className="w-3.5 h-3.5 text-emerald-600" />
                        <span>الراتب الأساسي (ريال)</span>
                      </label>
                      <input 
                        type="number"
                        name="basicSalary"
                        dir="ltr"
                        placeholder="الراتب الافتراضي..."
                        value={formData.basicSalary ?? ''}
                        onChange={(e) => {
                          const val = e.target.value === '' ? undefined : Number(e.target.value);
                          setFormData(prev => ({ ...prev, basicSalary: val }));
                        }}
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none transition-all font-mono font-bold text-right ${getFieldHighlightClass('basicSalary')}`}
                      />
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-blue-600" />
                      <span>البداية (YYYY-MM-DD)</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <DateFieldYYYYMMDD
                      name="startDate"
                      value={formData.startDate}
                      hasError={Boolean(fieldErrors.startDate)}
                      isAutoFilled={autoFilledFields.has('startDate')}
                      onChange={(iso) => {
                        setFieldErrors(prev => {
                          if (!prev.startDate) return prev;
                          const next = { ...prev };
                          delete next.startDate;
                          return next;
                        });
                        setFormData(prev => ({ ...prev, startDate: iso }));
                      }}
                    />
                    {fieldErrors.startDate && (
                      <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.startDate}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-red-600" />
                      <span>النهاية (اختياري)</span>
                    </label>
                    <DateFieldYYYYMMDD
                      name="endDate"
                      value={formData.endDate}
                      hasError={Boolean(fieldErrors.endDate)}
                      isAutoFilled={autoFilledFields.has('endDate')}
                      onChange={(iso) => {
                        setFieldErrors(prev => {
                          if (!prev.endDate) return prev;
                          const next = { ...prev };
                          delete next.endDate;
                          return next;
                        });
                        setFormData(prev => ({ ...prev, endDate: iso }));
                      }}
                    />
                    {fieldErrors.endDate && (
                      <p className="text-[11px] font-bold text-red-600 mt-1">{fieldErrors.endDate}</p>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* ======================================================= */}
            {/* TAB 3: الحافلة (الحافلة الحالية + الحافلات السابقة)      */}
            {/* ======================================================= */}
            {activeTab === 'bus' && (
              <section className="space-y-5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                  <div className="flex items-center gap-2">
                    <BusIcon className="w-4 h-4 text-primary" />
                    <h3 className="text-sm font-black text-text-main">الحافلة</h3>
                  </div>
                  {(formData.assignedBusId || formData.assignedBusOperationalNumber) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormData(prev => ({
                          ...prev,
                          assignedBusId: '',
                          assignedBusOperationalNumber: '',
                          assignedBusPlateNumber: ''
                        }));
                      }}
                      className="text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                    >
                      فك الارتباط (بدون حافلة)
                    </button>
                  )}
                </div>

                {/* Selected Bus Summary */}
                <div
                  className={`rounded-2xl border p-4 transition-all ${
                    autoFilledFields.has('assignedBusId')
                      ? 'border-indigo-300 bg-indigo-50/50 dark:bg-indigo-950/20'
                      : 'border-border bg-background/60'
                  }`}
                >
                  {formData.assignedBusId || formData.assignedBusOperationalNumber ? (
                    (() => {
                      const selectedBusRecord =
                        buses.find(b => b.id === formData.assignedBusId) ||
                        buses.find(b => b.operationalNumber === formData.assignedBusOperationalNumber);
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                              <BusIcon className="w-4 h-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-black text-text-main">
                                  الحافلة المختارة: رقم تشغيل {formData.assignedBusOperationalNumber || '—'}
                                </span>
                                {selectedBusRecord?.technicalStatus && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-text-muted border border-border">
                                    {selectedBusRecord.technicalStatus}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] font-mono font-bold text-text-muted mt-0.5">
                                اللوحة: {formData.assignedBusPlateNumber || selectedBusRecord?.plateNumber || 'غير متوفرة'}
                              </p>
                            </div>
                          </div>
                          {!selectedBusRecord && (
                            <span className="text-[11px] font-bold text-amber-600">
                              * غير مطابقة لسجل حافلة نشط بالنظام، اختر من القائمة أدناه
                            </span>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <p className="text-xs font-bold text-text-muted">
                      لا توجد حافلة مرتبطة حالياً — اختر حافلة من القائمة القابلة للبحث أدناه.
                    </p>
                  )}
                </div>

                {/* Searchable Bus List */}
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-text-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={busSearch}
                      onChange={(e) => setBusSearch(e.target.value)}
                      placeholder="ابحث برقم التشغيل أو رقم اللوحة أو الحالة الفنية..."
                      className="w-full bg-background border border-border rounded-xl pr-10 pl-4 py-2.5 text-sm font-bold outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
                    />
                  </div>

                  <div className="max-h-60 overflow-y-auto rounded-2xl border border-border divide-y divide-border bg-background/40">
                    {filteredBuses.length === 0 ? (
                      <div className="p-6 text-center text-xs font-bold text-text-muted">
                        لا توجد حافلات مطابقة للبحث
                      </div>
                    ) : (
                      filteredBuses.map((bus) => {
                        const assignee =
                          busAssigneeMap.get(bus.id) ||
                          (bus.operationalNumber ? busAssigneeMap.get(`op:${bus.operationalNumber}`) : undefined);
                        const isSelected =
                          formData.assignedBusId === bus.id ||
                          (!formData.assignedBusId && formData.assignedBusOperationalNumber === bus.operationalNumber);
                        const isDisabled = Boolean(assignee) && !isSelected;

                        return (
                          <button
                            key={bus.id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => {
                              setAutoFilledFields(prev => {
                                if (!prev.has('assignedBusId')) return prev;
                                const next = new Set(prev);
                                next.delete('assignedBusId');
                                return next;
                              });
                              setFormData(prev => ({
                                ...prev,
                                assignedBusId: bus.id,
                                assignedBusOperationalNumber: bus.operationalNumber,
                                assignedBusPlateNumber: bus.plateNumber
                              }));
                            }}
                            className={`w-full px-4 py-3 text-right flex items-center justify-between gap-3 transition-colors ${
                              isDisabled
                                ? 'opacity-55 cursor-not-allowed bg-slate-50/70 dark:bg-slate-900/40'
                                : isSelected
                                ? 'bg-primary/10 text-primary cursor-pointer'
                                : 'hover:bg-surface cursor-pointer'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-black font-mono text-text-main">
                                  #{bus.operationalNumber}
                                </span>
                                <span className="text-xs font-mono font-bold text-text-muted">
                                  • {bus.plateNumber || 'بدون لوحة'}
                                </span>
                                {bus.technicalStatus && (
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                      bus.technicalStatus.includes('جاهزة') || bus.technicalStatus.includes('سليمة') || bus.technicalStatus.includes('تعمل')
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'
                                        : 'bg-slate-100 text-slate-700 border-border dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {bus.technicalStatus}
                                  </span>
                                )}
                              </div>
                              {assignee && (
                                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mt-1">
                                  مرتبطة حالياً بالعامل: {assignee.name} (#{assignee.workerNumber})
                                </p>
                              )}
                            </div>
                            <div className="shrink-0">
                              {isSelected ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-bold">
                                  <Check className="w-3.5 h-3.5" />
                                  مختارة
                                </span>
                              ) : isDisabled ? (
                                <span className="text-[11px] font-bold text-text-muted">مشغولة</span>
                              ) : (
                                <span className="text-[11px] font-bold text-primary">اختيار</span>
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Read-only Previous Buses Chips */}
                <div className="pt-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-text-muted flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-primary" />
                      <span>الحافلات السابقة المستلمة (للقراءة فقط)</span>
                    </label>
                    <span className="text-[11px] font-bold text-text-muted">
                      تُضاف تلقائياً عند تغيير الحافلة
                    </span>
                  </div>
                  {previousBusesChips.length > 0 ? (
                    <div className="flex flex-wrap gap-2 p-3 rounded-xl bg-background/60 border border-border">
                      {previousBusesChips.map((busNum, idx) => (
                        <span
                          key={`${busNum}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface border border-border text-xs font-mono font-bold text-text-main"
                        >
                          <BusIcon className="w-3 h-3 text-text-muted" />
                          {busNum}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="px-3.5 py-2.5 rounded-xl bg-background/50 border border-border text-xs font-bold text-text-muted">
                      لا توجد حافلات سابقة مسجلة لهذا العامل.
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* ======================================================= */}
            {/* TAB 4: الأرشيف (الأرشيف والملاحظات)                     */}
            {/* ======================================================= */}
            {activeTab === 'archive' && (
              <section className="space-y-5">
                <div className="flex items-center gap-2 pb-2 border-b border-border">
                  <Archive className="w-4 h-4 text-primary" />
                  <h3 className="text-sm font-black text-text-main">الأرشيف والملاحظات</h3>
                </div>

                {/* Collapsible Previous Work History Section (Collapsed by default) */}
                <div className="rounded-2xl border border-border bg-background/50 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsArchiveOpen(prev => !prev)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-surface/80 transition-colors cursor-pointer text-right"
                  >
                    <div className="flex items-center gap-2.5">
                      <History className="w-4 h-4 text-primary shrink-0" />
                      <span className="text-sm font-black text-text-main">
                        سجل الأعمال والمشاريع السابقة
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-surface border border-border text-[11px] font-bold text-text-muted tabular-nums">
                        {formData.workHistory?.length || 0}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-text-muted transition-transform ${
                        isArchiveOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isArchiveOpen && (
                    <div className="p-4 pt-3 border-t border-border space-y-4 bg-surface/50">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-text-muted font-bold leading-relaxed">
                          عند نقل العامل من تبويب <span className="text-text-main">العمل</span> يُؤرشف العمل القديم تلقائياً عند الحفظ.{' '}
                          <span className="text-text-main">إضافة مشروع سابق:</span> لتسجيل أعمال قديمة مع راتبها يدوياً.
                        </p>
                        <div className="flex items-center gap-2 shrink-0 flex-wrap">
                          {!isAddingHistory && (
                            <button
                              type="button"
                              onClick={() => {
                                setHistoryItem({
                                  clientOrProject: '',
                                  workplace: '',
                                  startDate: '',
                                  endDate: '',
                                  basicSalary: formData.basicSalary,
                                  role: 'سائق حافلة',
                                  notes: ''
                                });
                                setSuggestedNewStartDate('');
                                setHistoryFormError(null);
                                setEditingHistoryId(null);
                                setIsAddingHistory(true);
                              }}
                              className="px-3 py-1.5 bg-primary text-white hover:bg-secondary rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              إضافة مشروع سابق
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Collapsed Advanced Options containing manual Archive Current Work */}
                      {(formData.clientName || formData.workplace) && (
                        <div className="rounded-xl border border-border bg-background/60 overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setIsAdvancedArchiveOpen(prev => !prev)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface/60 transition-colors cursor-pointer"
                          >
                            <span>خيارات متقدمة (أرشفة يدوية)</span>
                            <ChevronDown
                              className={`w-4 h-4 transition-transform ${
                                isAdvancedArchiveOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                          {isAdvancedArchiveOpen && (
                            <div className="px-3.5 py-3 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface/40">
                              <p className="text-xs text-text-muted font-bold">
                                نسخ بيانات العمل الحالي إلى نموذج الأرشيف يدوياً دون انتظار تغيير الموقع.
                              </p>
                              <button
                                type="button"
                                onClick={handleArchiveCurrentWork}
                                className="px-3 py-1.5 bg-surface text-text-main border border-border rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-background transition-colors cursor-pointer shrink-0"
                              >
                                <Archive className="w-3.5 h-3.5 text-primary" />
                                أرشفة العمل الحالي
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {archiveNotice && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                          <span>{archiveNotice}</span>
                          <button
                            type="button"
                            onClick={() => setArchiveNotice(null)}
                            className="text-emerald-700 hover:opacity-75 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Add / Edit History Sub-form */}
                      {isAddingHistory && (
                        <div className="p-4 bg-surface rounded-2xl border border-border shadow-xs space-y-4">
                          <div className="flex items-center justify-between pb-2 border-b border-border">
                            <h4 className="text-xs font-black text-text-main flex items-center gap-2">
                              <Clock className="w-4 h-4 text-primary" />
                              {editingHistoryId ? 'تعديل بيانات العمل السابق' : 'تسجيل عمل / مشروع سابق جديد'}
                            </h4>
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingHistory(false);
                                setEditingHistoryId(null);
                                setHistoryFormError(null);
                                setSuggestedNewStartDate('');
                              }}
                              className="p-1 hover:bg-background rounded-lg text-text-muted cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                اسم العميل / المشروع / الشركة <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                placeholder="مثال: أمكور (Amcor)"
                                value={historyItem.clientOrProject}
                                onChange={(e) => {
                                  setHistoryFormError(null);
                                  setHistoryItem(prev => ({ ...prev, clientOrProject: e.target.value }));
                                }}
                                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
                              />
                              {historyFormError && (
                                <p className="text-xs font-bold text-red-600 mt-1">{historyFormError}</p>
                              )}
                            </div>

                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                مكان العمل / المدينة
                              </label>
                              <input
                                type="text"
                                placeholder="مثال: المدينة المنورة / جدة"
                                value={historyItem.workplace}
                                onChange={(e) => setHistoryItem(prev => ({ ...prev, workplace: e.target.value }))}
                                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
                              />
                            </div>

                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                المسمى الوظيفي / الدور
                              </label>
                              <input
                                type="text"
                                placeholder="مثال: سائق حافلة / مشرف نقل"
                                value={historyItem.role}
                                onChange={(e) => setHistoryItem(prev => ({ ...prev, role: e.target.value }))}
                                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
                              />
                            </div>

                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                من تاريخ (YYYY-MM-DD)
                              </label>
                              <DateFieldYYYYMMDD
                                value={historyItem.startDate}
                                onChange={(iso) => setHistoryItem(prev => ({ ...prev, startDate: iso }))}
                              />
                            </div>

                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                حتى تاريخ (YYYY-MM-DD)
                              </label>
                              <DateFieldYYYYMMDD
                                value={historyItem.endDate}
                                onChange={(iso) => setHistoryItem(prev => ({ ...prev, endDate: iso }))}
                              />
                              {suggestedArchiveEndDate && suggestedArchiveEndDate !== normalizeIsoDateString(historyItem.endDate) && (
                                <button
                                  type="button"
                                  onClick={() => setHistoryItem(prev => ({ ...prev, endDate: suggestedArchiveEndDate }))}
                                  className="mt-1.5 text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                  <span>اقتراح نهاية الفترة: <span dir="ltr" className="font-mono">{suggestedArchiveEndDate}</span> (بداية الجديد - 1)</span>
                                </button>
                              )}
                            </div>

                            {canAccessSalaries && (
                              <div>
                                <label className="text-xs font-bold text-text-muted mb-1 block">
                                  الراتب الأساسي للفترة (ر.س)
                                </label>
                                <input
                                  type="number"
                                  dir="ltr"
                                  min="0"
                                  step="any"
                                  placeholder={formData.basicSalary ? String(formData.basicSalary) : 'مثال: 2000'}
                                  value={historyItem.basicSalary ?? ''}
                                  onChange={(e) => {
                                    const raw = toWesternDigits(e.target.value);
                                    setHistoryItem(prev => ({
                                      ...prev,
                                      basicSalary: raw.trim() === '' ? undefined : Number(raw)
                                    }));
                                  }}
                                  className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-mono font-bold focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none text-left"
                                />
                              </div>
                            )}

                            <div>
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                بداية العمل الجديد (اختياري لاقتراح النهاية)
                              </label>
                              <DateFieldYYYYMMDD
                                value={suggestedNewStartDate}
                                onChange={(iso) => setSuggestedNewStartDate(iso)}
                                placeholder="YYYY-MM-DD"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="text-xs font-bold text-text-muted mb-1 block">
                                ملاحظات أو سبب الانتقال
                              </label>
                              <input
                                type="text"
                                placeholder="ملاحظات توثيقية..."
                                value={historyItem.notes}
                                onChange={(e) => setHistoryItem(prev => ({ ...prev, notes: e.target.value }))}
                                className="w-full bg-background border border-border rounded-xl px-3 py-2 text-xs font-bold focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none"
                              />
                            </div>
                          </div>

                          {historySoftWarnings.length > 0 && (
                            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-black text-amber-800 dark:text-amber-200">
                                <AlertTriangle className="w-4 h-4 shrink-0" />
                                <span>تنبيهات للمراجعة (غير مانعة للحفظ):</span>
                              </div>
                              <ul className="list-disc pr-5 space-y-0.5 text-xs font-bold text-amber-800/90 dark:text-amber-200/90">
                                {historySoftWarnings.map((warn, i) => (
                                  <li key={i}>{warn}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingHistory(false);
                                setEditingHistoryId(null);
                                setHistoryFormError(null);
                                setSuggestedNewStartDate('');
                              }}
                              className="px-3.5 py-2 bg-background text-text-muted border border-border rounded-xl text-xs font-bold hover:bg-surface cursor-pointer"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveHistoryItem}
                              className="px-4 py-2 bg-primary hover:bg-secondary text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {editingHistoryId ? 'حفظ التعديلات' : 'إضافة إلى الأرشيف'}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* List of Archived Works */}
                      {formData.workHistory && formData.workHistory.length > 0 ? (
                        <div className="space-y-2.5">
                          {formData.workHistory.map((item, idx) => (
                            <div 
                              key={item.id || idx} 
                              className="p-3.5 bg-surface rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1 flex-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-black text-sm text-text-main">
                                    {item.clientOrProject}
                                  </span>
                                  {item.workplace && (
                                    <span className="text-xs font-bold px-2 py-0.5 bg-background border border-border text-text-muted rounded-lg">
                                      {item.workplace}
                                    </span>
                                  )}
                                  {item.role && (
                                    <span className="text-xs font-bold px-2 py-0.5 bg-primary/10 text-primary rounded-lg">
                                      {item.role}
                                    </span>
                                  )}
                                  {canAccessSalaries && item.basicSalary !== undefined && (
                                    <span className="text-xs font-mono font-bold px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-lg">
                                      {Number(item.basicSalary).toLocaleString('en-US')} ر.س
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted font-bold font-mono">
                                  <span className="flex items-center gap-1" dir="ltr">
                                    <span>{item.startDate || 'غير محدد'}</span>
                                    <span>→</span>
                                    <span>{item.endDate || 'مستمر'}</span>
                                  </span>
                                  {item.notes && (
                                    <span className="text-xs text-text-muted font-sans font-normal">
                                      ({item.notes})
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                                {confirmDeleteHistoryId === item.id ? (
                                  <div className="flex items-center gap-1.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 px-2.5 py-1 rounded-xl">
                                    <span className="text-[11px] font-bold text-red-700 dark:text-red-300">حذف السجل؟</span>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteHistoryItem(item.id)}
                                      className="text-[11px] font-black text-red-600 hover:underline cursor-pointer"
                                    >
                                      نعم
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteHistoryId(null)}
                                      className="text-[11px] font-bold text-text-muted hover:underline cursor-pointer"
                                    >
                                      لا
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleEditHistoryItem(item)}
                                      className="p-2 text-text-muted hover:text-primary hover:bg-background rounded-xl transition-all cursor-pointer"
                                      title="تعديل هذا المشروع"
                                    >
                                      <Edit2 className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteHistoryId(item.id)}
                                      className="p-2 text-text-muted hover:text-red-600 hover:bg-red-50 rounded-xl transition-all cursor-pointer"
                                      title="حذف من الأرشيف"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-4 bg-surface/60 rounded-xl border border-dashed border-border text-center text-xs text-text-muted font-bold">
                          لا توجد أعمال أو مشاريع سابقة مضافة بعد لهذا العامل.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Additional Notes */}
                <div>
                  <label className="text-xs font-bold text-text-muted mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>ملاحظات إضافية</span>
                  </label>
                  <textarea 
                    name="notes"
                    rows={4}
                    value={formData.notes}
                    onChange={handleChange}
                    placeholder="أي تفاصيل أو ملاحظات إدارية أخرى..."
                    className={`w-full border rounded-xl px-4 py-3 text-sm outline-none transition-all resize-none ${getFieldHighlightClass('notes')}`}
                  ></textarea>
                </div>
              </section>
            )}
          </form>
        </div>

        {formSaveError && (
          <div className="px-6 py-2.5 bg-red-50 dark:bg-red-950/30 border-t border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2 shrink-0">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{formSaveError}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-surface border-t border-border flex items-center gap-3 shrink-0">
          <button 
            type="submit"
            form="worker-form"
            disabled={!isDirty || Boolean(duplicateWorker) || isSubmitting}
            title={
              duplicateWorker
                ? 'رقم الإقامة/الهوية مكرر مسجل لعامل آخر'
                : !isDirty
                ? 'لم يتم إجراء أي تعديلات بعد'
                : 'حفظ البيانات'
            }
            className={`flex-1 py-3 rounded-xl font-black text-sm flex items-center justify-center gap-2 transition-all ${
              duplicateWorker
                ? 'bg-red-300 text-white cursor-not-allowed opacity-80'
                : !isDirty || isSubmitting
                ? 'bg-slate-200 dark:bg-slate-800 text-text-muted cursor-not-allowed'
                : 'bg-primary text-white hover:bg-secondary shadow-lg shadow-primary/20 cursor-pointer active:scale-98'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جارٍ الحفظ...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>
                  {duplicateWorker
                    ? 'لا يمكن الحفظ (عامل مكرر)'
                    : (activeWorkerToUpdate || worker)
                    ? `حفظ وتحديث بيانات العامل (#${activeWorkerToUpdate?.workerNumber || worker?.workerNumber || formData.workerNumber})`
                    : 'حفظ بيانات وملف العامل الجديد'}
                </span>
              </>
            )}
          </button>
          <button 
            type="button" 
            onClick={handleAttemptClose}
            disabled={isSubmitting}
            className="px-6 py-3 bg-surface text-text-muted border border-border rounded-xl font-bold hover:bg-background transition-all text-sm cursor-pointer disabled:opacity-50"
          >
            إلغاء
          </button>
        </div>
      </motion.div>

      {/* Transfer vs Correction Confirmation Modal */}
      <AnimatePresence>
        {showTransferModal && currentAssignedTarget && transferPendingSaveData && (
          <div className="fixed inset-0 bg-[#00000090] backdrop-blur-md z-[210] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface max-w-lg w-full rounded-3xl overflow-hidden shadow-2xl border border-border p-6 space-y-4"
              dir="rtl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-text-main">
                      تحديد نوع التغيير على بيانات العمل
                    </h3>
                    <p className="text-xs font-bold text-text-muted mt-0.5">
                      تغيّر مكان العمل أو المشروع عن القيمة المحفوظة للعامل.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setShowTransferModal(false);
                    setTransferModalError(null);
                  }}
                  className="p-1.5 rounded-lg text-text-muted hover:bg-background cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Preview of Old vs New work */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-2xl bg-background border border-border space-y-1">
                  <div className="font-black text-text-muted">العمل الحالي (المحفوظ)</div>
                  <div className="font-black text-text-main">
                    {currentAssignedTarget.workplace || '—'} / {currentAssignedTarget.clientName || '—'}
                  </div>
                  <div className="font-mono font-bold text-text-muted" dir="ltr">
                    {normalizeIsoDateString(currentAssignedTarget.startDate) || '—'}
                  </div>
                  {canAccessSalaries && (
                    <div className="font-mono font-bold text-text-main">
                      الراتب: {currentAssignedTarget.basicSalary !== undefined ? `${Number(currentAssignedTarget.basicSalary).toLocaleString('en-US')} ر.س` : 'غير محدد'}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-primary/5 border border-primary/20 space-y-1">
                  <div className="font-black text-primary">العمل الجديد (المدخل)</div>
                  <div className="font-black text-text-main">
                    {transferPendingSaveData.workplace || '—'} / {transferPendingSaveData.clientName || '—'}
                  </div>
                  <div className="font-mono font-bold text-text-main" dir="ltr">
                    {normalizeIsoDateString(transferPendingSaveData.startDate) || '—'}
                  </div>
                  {canAccessSalaries && (
                    <div className="font-mono font-bold text-primary">
                      الراتب: {transferPendingSaveData.basicSalary !== undefined ? `${Number(transferPendingSaveData.basicSalary).toLocaleString('en-US')} ر.س` : 'غير محدد'}
                    </div>
                  )}
                </div>
              </div>

              {paidSalaryConflict && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-2 text-xs font-bold text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    هذا الشهر (<span dir="ltr" className="font-mono">{paidSalaryConflict.month}</span>) تم صرفه ولن يُعاد حسابه، ولن يتم تعديل سجل الراتب المحفوظ.
                  </span>
                </div>
              )}

              {transferModalError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 space-y-2 text-xs font-bold text-red-700 dark:text-red-300">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{transferModalError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTransferModal(false);
                      setFieldErrors(prev => ({ ...prev, startDate: transferModalError }));
                      setActiveTab('work');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-red-300 text-red-700 font-black hover:bg-red-100 transition-colors cursor-pointer"
                  >
                    العودة لتعديل تاريخ بداية العمل الجديد
                  </button>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleConfirmTransferChoice('transfer')}
                  className="w-full py-3 px-4 rounded-xl bg-primary hover:bg-secondary text-white text-xs font-black flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
                  <span>انتقال لعمل جديد (أرشفة تلقائية للعمل الحالي)</span>
                </button>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleConfirmTransferChoice('correction')}
                  className="w-full py-3 px-4 rounded-xl bg-surface hover:bg-background text-text-main border border-border text-xs font-black flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
                >
                  <Edit2 className="w-4 h-4" />
                  <span>تصحيح بيانات فقط (بدون أرشفة)</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Discard Changes Confirmation Modal */}
      <AnimatePresence>
        {showDiscardModal && (
          <div className="fixed inset-0 bg-[#00000080] backdrop-blur-sm z-[220] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface max-w-sm w-full rounded-2xl overflow-hidden shadow-2xl border border-border p-6 text-center"
              dir="rtl"
            >
              <div className="w-12 h-12 bg-amber-100 dark:bg-amber-950/40 rounded-full flex items-center justify-center mx-auto mb-3 text-amber-600">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h3 className="text-base font-black text-text-main mb-1.5">تجاهل التغييرات؟</h3>
              <p className="text-xs font-bold text-text-muted leading-relaxed mb-5">
                لديك تعديلات غير محفوظة. هل تريد الخروج وتجاهل التغييرات؟
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowDiscardModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-background border border-border text-text-main text-xs font-bold hover:bg-surface transition-colors cursor-pointer"
                >
                  متابعة التعديل
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDiscardModal(false);
                    onClose();
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition-colors cursor-pointer"
                >
                  تجاهل التغييرات
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Reassignment Confirmation Modal */}
      <AnimatePresence>
        {showConfirmModal && (
          <div className="fixed inset-0 bg-[#00000090] backdrop-blur-md z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-surface max-w-md w-full rounded-3xl overflow-hidden shadow-2xl border border-border"
              dir="rtl"
            >
              <div className="p-8 text-center">
                <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-5 text-amber-600">
                  <AlertTriangle className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-black text-text-main mb-2">تأكيد تغيير الارتباط</h3>
                <p className="text-text-muted text-sm font-bold leading-relaxed mb-5">
                  هذا العامل مرتبط حالياً بالحافلة رقم 
                  <span className="text-amber-600 px-1">({currentAssignedTarget?.assignedBusOperationalNumber})</span>. 
                  هل أنت متأكد من رغبتك في فك هذا الارتباط وتغييره للحافلة الجديدة؟ سيتم حفظ بيانات الحافلة السابقة في سجل الملاحظات تلقائياً.
                </p>

                {/* Replaced Bus Destination Location Selector */}
                <div className="text-right bg-slate-50 dark:bg-slate-800/50 border border-border rounded-2xl p-4 mb-6 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-primary shrink-0" />
                      <span>أين ستذهب الحافلة المستبدلة ({currentAssignedTarget?.assignedBusOperationalNumber})؟</span>
                      <span className="text-red-500">*</span>
                    </label>
                  </div>
                  {replacedBusRecord && (
                    <p className="text-[11px] font-bold text-text-muted">
                      الموقع الحالي: <span className="text-slate-800 dark:text-slate-200">{normalizeBusLocation(replacedBusRecord.location)}</span>
                    </p>
                  )}
                  <select
                    value={replacedBusLocationChoice}
                    onChange={(e) => {
                      setReplacedBusLocationChoice(e.target.value);
                      if (reassignmentLocationError) setReassignmentLocationError(null);
                    }}
                    className="w-full bg-surface border border-border focus:border-primary rounded-xl px-3.5 py-2.5 text-xs font-bold text-text-main outline-none transition-all"
                  >
                    <option value="">-- اختر الموقع الذي ستنتقل إليه الحافلة --</option>
                    {availableLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                    <option value="__custom__">موقع آخر (كتابة يدوية)...</option>
                  </select>

                  {replacedBusLocationChoice === '__custom__' && (
                    <input
                      type="text"
                      value={customReplacedBusLocation}
                      onChange={(e) => {
                        setCustomReplacedBusLocation(e.target.value);
                        if (reassignmentLocationError) setReassignmentLocationError(null);
                      }}
                      placeholder="اكتب اسم الموقع الجديد للحافلة..."
                      className="w-full bg-surface border border-border focus:border-primary rounded-xl px-3.5 py-2.5 text-xs font-bold text-text-main outline-none transition-all"
                      autoFocus
                    />
                  )}

                  {reassignmentLocationError && (
                    <p className="text-[11px] font-bold text-rose-600">
                      {reassignmentLocationError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleConfirmSave}
                    className="w-full bg-primary text-white py-3.5 rounded-xl font-black hover:bg-secondary transition-all shadow-lg cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جارٍ الحفظ...</span>
                      </>
                    ) : (
                      'نعم، تأكيد تغيير الارتباط'
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowConfirmModal(false)}
                    className="w-full bg-surface text-text-muted py-3.5 rounded-xl font-black border border-border hover:bg-background transition-all cursor-pointer disabled:opacity-50"
                  >
                    تراجع، البقاء على الارتباط الحالي
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

