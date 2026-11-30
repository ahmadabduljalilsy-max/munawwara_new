import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  User, 
  Phone, 
  IdCard, 
  Globe, 
  FileText, 
  CheckCircle2, 
  ShieldCheck, 
  Sparkles, 
  MapPin, 
  Bus,
  AlertCircle,
  Briefcase,
  GraduationCap,
  Lock
} from 'lucide-react';
import type { CompanyDriver, DriverType, DriverStatus, DriverClassification, Bus as BusType, Worker } from '../types';
import { resolveDriverType, getDriverClassification, isDriverActiveInMonitoring, getMatchingActiveMonitoringWorker, isSchoolTransportLocation, getRiyadhTodayDateString } from '../lib/driverUtils';
import { normalizeBusLocation } from '../lib/locationUtils';
import { Activity, UserX, Clock, Calendar, AlertTriangle } from 'lucide-react';

interface CompanyDriverFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (driverData: Partial<CompanyDriver>, busReassignment?: { oldBusNumber?: string; replacedBusLocation?: string }) => Promise<void>;
  driver: CompanyDriver | null;
  existingDrivers?: CompanyDriver[];
  buses?: BusType[];
  workers?: Worker[];
  focusVisaField?: boolean;
}

const COMMON_NATIONALITIES = [
  'السعودية',
  'مصر',
  'اليمن',
  'باكستان',
  'الهند',
  'بنغلاديش',
  'السودان',
  'الأردن',
  'سوريا',
  'المغرب',
  'تونس',
  'الفلبين',
  'نيبال'
];

const COMMON_WORKPLACES = [
  'المدينة المنورة',
  'مكة المكرمة',
  'جدة',
  'الرياض',
  'ينبع',
  'الدمام',
  'القصيم',
  'الطائف',
  'حائل',
  'تبوك',
  'محطة القطار',
  'مطار الأمير محمد بن عبدالعزيز',
  'مطار الملك عبدالعزيز الدولي'
];

export const CompanyDriverFormModal: React.FC<CompanyDriverFormModalProps> = ({
  isOpen,
  onClose,
  onSave,
  driver,
  existingDrivers = [],
  buses = [],
  workers = [],
  focusVisaField = false
}) => {
  const [formData, setFormData] = useState<{
    fullName: string;
    driverType: DriverType;
    driverClassification: DriverClassification;
    finalExitReason: string;
    status: DriverStatus;
    statusReason: string;
    nationality: string;
    iqamaNumber: string;
    borderNumber: string;
    mobileNumber: string;
    workplace: string;
    busNumber: string;
    notes: string;
    exitReentryVisa: boolean;
    exitReentryVisaExpiry: string;
    exitReentryVisaNotes: string;
  }>({
    fullName: '',
    driverType: 'مقيم',
    driverClassification: 'نقل عمال',
    finalExitReason: '',
    status: 'نشط',
    statusReason: '',
    nationality: '',
    iqamaNumber: '',
    borderNumber: '',
    mobileNumber: '',
    workplace: 'نقل عمال',
    busNumber: '',
    notes: '',
    exitReentryVisa: false,
    exitReentryVisaExpiry: '',
    exitReentryVisaNotes: ''
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDisableVisaConfirm, setShowDisableVisaConfirm] = useState(false);
  const [showBusConfirmModal, setShowBusConfirmModal] = useState(false);
  const [pendingDriverSavePayload, setPendingDriverSavePayload] = useState<Partial<CompanyDriver> | null>(null);
  const [replacedBusLocationChoice, setReplacedBusLocationChoice] = useState('');
  const [customReplacedBusLocation, setCustomReplacedBusLocation] = useState('');
  const [busLocationError, setBusLocationError] = useState<string | null>(null);
  const visaSectionRef = useRef<HTMLDivElement>(null);
  const visaExpiryInputRef = useRef<HTMLInputElement>(null);
  const riyadhToday = getRiyadhTodayDateString();

  const availableLocations = React.useMemo(() => {
    const locs = new Set<string>(['في الشركة', 'تحت الصيانة / الورشة']);
    buses.forEach(b => {
      const normalized = normalizeBusLocation(b.location);
      if (normalized) locs.add(normalized);
    });
    workers.forEach(w => {
      const wp = (w.workplace || '').trim();
      if (wp && wp !== 'غير محدد') locs.add(wp);
    });
    return Array.from(locs);
  }, [buses, workers]);

  const oldBusNumber = (driver?.busNumber || '').trim();
  const replacedBusRecord = React.useMemo(() => {
    if (!oldBusNumber) return undefined;
    return buses.find(b => b.operationalNumber.trim() === oldBusNumber);
  }, [buses, oldBusNumber]);

  useEffect(() => {
    if (driver) {
      const computedType = resolveDriverType(driver);
      const computedClass = getDriverClassification(driver, workers);
      setFormData({
        fullName: driver.fullName || '',
        driverType: computedType,
        driverClassification: computedClass,
        finalExitReason: driver.finalExitReason || (computedClass === 'خروج نهائي' ? (driver.statusReason || '') : ''),
        status: (driver.status === 'مستبعد' || computedClass === 'خروج نهائي') ? 'خروج نهائي' : (driver.status || 'نشط'),
        statusReason: driver.statusReason || '',
        nationality: driver.nationality || '',
        iqamaNumber: driver.iqamaNumber || '',
        borderNumber: driver.borderNumber || '',
        mobileNumber: driver.mobileNumber || '',
        workplace: computedClass,
        busNumber: driver.busNumber || '',
        notes: driver.notes || '',
        exitReentryVisa: Boolean(driver.exitReentryVisa),
        exitReentryVisaExpiry: driver.exitReentryVisaExpiry || '',
        exitReentryVisaNotes: driver.exitReentryVisaNotes || ''
      });
    } else {
      setFormData({
        fullName: '',
        driverType: 'مقيم',
        driverClassification: 'نقل عمال',
        finalExitReason: '',
        status: 'نشط',
        statusReason: '',
        nationality: '',
        iqamaNumber: '',
        borderNumber: '',
        mobileNumber: '',
        workplace: 'نقل عمال',
        busNumber: '',
        notes: '',
        exitReentryVisa: false,
        exitReentryVisaExpiry: '',
        exitReentryVisaNotes: ''
      });
    }
    setError(null);
    setShowDisableVisaConfirm(false);
    setShowBusConfirmModal(false);
    setPendingDriverSavePayload(null);
    setReplacedBusLocationChoice('');
    setCustomReplacedBusLocation('');
    setBusLocationError(null);
  }, [driver, isOpen]);

  useEffect(() => {
    if (!isOpen || !focusVisaField) return;
    if (!formData.exitReentryVisa) {
      setFormData(prev => ({ ...prev, exitReentryVisa: true }));
    }
    const timer = window.setTimeout(() => {
      visaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      visaExpiryInputRef.current?.focus();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isOpen, focusVisaField]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName.trim()) {
      setError('يرجى إدخال اسم السائق الثلاثي');
      return;
    }

    const cleanIqama = formData.iqamaNumber.trim();
    const cleanBorder = formData.borderNumber.trim();

    // 1. Validation: Iqama Number Uniqueness Check
    if (cleanIqama) {
      const dupIqama = existingDrivers.find(d => 
        d.id !== driver?.id && 
        d.iqamaNumber && 
        d.iqamaNumber.trim() === cleanIqama
      );
      if (dupIqama) {
        setError(`رقم الإقامة (${cleanIqama}) مسجل مسبقاً للسائق: "${dupIqama.fullName}" ولا يمكن تكراره.`);
        return;
      }

      const crossDupBorder = existingDrivers.find(d => 
        d.id !== driver?.id && 
        d.borderNumber && 
        d.borderNumber.trim() === cleanIqama
      );
      if (crossDupBorder) {
        setError(`الرقم (${cleanIqama}) مسجل مسبقاً كرقم حدود للسائق: "${crossDupBorder.fullName}".`);
        return;
      }
    }

    // 2. Validation: Border Number Uniqueness Check
    if (cleanBorder) {
      const dupBorder = existingDrivers.find(d => 
        d.id !== driver?.id && 
        d.borderNumber && 
        d.borderNumber.trim() === cleanBorder
      );
      if (dupBorder) {
        setError(`رقم الحدود (${cleanBorder}) مسجل مسبقاً للسائق: "${dupBorder.fullName}" ولا يمكن تكراره.`);
        return;
      }

      const crossDupIqama = existingDrivers.find(d => 
        d.id !== driver?.id && 
        d.iqamaNumber && 
        d.iqamaNumber.trim() === cleanBorder
      );
      if (crossDupIqama) {
        setError(`الرقم (${cleanBorder}) مسجل مسبقاً كرقم إقامة للسائق: "${crossDupIqama.fullName}".`);
        return;
      }
    }

      if (formData.driverClassification === 'خروج نهائي' && !formData.finalExitReason.trim()) {
        setError('يرجى تحديد وكتابة سبب الخروج النهائي للسائق (إجباري).');
        return;
      }

      if (formData.exitReentryVisa) {
        const cleanExpiry = formData.exitReentryVisaExpiry.trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanExpiry)) {
          setError('يرجى تحديد تاريخ انتهاء تأشيرة الخروج والعودة');
          visaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          visaExpiryInputRef.current?.focus();
          return;
        }
        if (!driver && cleanExpiry < riyadhToday) {
          setError('لا يمكن إدخال تاريخ انتهاء تأشيرة في الماضي عند إضافة سائق جديد');
          visaSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          visaExpiryInputRef.current?.focus();
          return;
        }
      }

      setLoading(true);
      setError(null);
      try {
        const nowIso = new Date().toISOString();
        // If status changed or not set yet, update statusUpdatedAt
        const statusChanged = !driver || driver.status !== formData.status;
        const statusUpdatedAt = statusChanged 
          ? nowIso 
          : (driver?.statusUpdatedAt || nowIso);

        // Auto resolve driverType: if iqama exists -> 'مقيم', if border exists and no iqama -> 'موسمي'
        const computedDriverType: DriverType = cleanIqama ? 'مقيم' : (cleanBorder ? 'موسمي' : formData.driverType);

        // Auto resolve classification: if active in monitoring (الرقابة والمتابعة) -> 'نقل عمال'
        const isMonitoringActive = isDriverActiveInMonitoring({ iqamaNumber: cleanIqama }, workers);
        const isFinalExit = formData.driverClassification === 'خروج نهائي' || formData.status === 'خروج نهائي' || formData.status === 'مستبعد';
        const finalClassification = isFinalExit
          ? 'خروج نهائي'
          : (isMonitoringActive ? 'نقل عمال' : formData.driverClassification);

        const finalReason = (formData.finalExitReason || formData.statusReason || '').trim();
        if (isFinalExit && !finalReason) {
          setError('يرجى ذكر سبب الخروج النهائي للسائق (إجباري)');
          setLoading(false);
          return;
        }

        const payload: Partial<CompanyDriver> = {
          fullName: formData.fullName.trim(),
          driverType: computedDriverType,
          driverClassification: finalClassification,
          finalExitReason: isFinalExit ? finalReason : undefined,
          finalExitDate: isFinalExit ? (driver?.finalExitDate || nowIso) : undefined,
          status: isFinalExit ? 'خروج نهائي' : formData.status,
          statusUpdatedAt: statusUpdatedAt,
          statusReason: isFinalExit ? finalReason : formData.statusReason.trim(),
          nationality: formData.nationality.trim(),
          iqamaNumber: cleanIqama,
          borderNumber: cleanBorder,
          mobileNumber: formData.mobileNumber.trim(),
          workplace: isFinalExit ? 'خروج نهائي' : finalClassification,
          busNumber: isFinalExit ? '' : formData.busNumber.trim(),
          notes: formData.notes.trim(),
          exitReentryVisa: Boolean(formData.exitReentryVisa),
          exitReentryVisaExpiry: formData.exitReentryVisa ? formData.exitReentryVisaExpiry.trim() : '',
          exitReentryVisaNotes: formData.exitReentryVisa ? formData.exitReentryVisaNotes.trim() : ''
        };

        const nextBusNumber = (payload.busNumber || '').trim();
        const isBusChanged = Boolean(driver && oldBusNumber && oldBusNumber !== nextBusNumber && replacedBusRecord);
        if (isBusChanged) {
          setPendingDriverSavePayload(payload);
          setReplacedBusLocationChoice('');
          setCustomReplacedBusLocation('');
          setBusLocationError(null);
          setShowBusConfirmModal(true);
          setLoading(false);
          return;
        }

        await onSave(payload);
        onClose();
      } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء حفظ بيانات السائق');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmBusReassignmentSave = async () => {
    if (!pendingDriverSavePayload) return;
    const finalLocation = replacedBusLocationChoice === '__custom__'
      ? customReplacedBusLocation.trim()
      : replacedBusLocationChoice.trim();

    if (!finalLocation) {
      setBusLocationError('يرجى اختيار أو كتابة الموقع الذي ستذهب إليه الحافلة المستبدلة');
      return;
    }

    try {
      setLoading(true);
      await onSave(pendingDriverSavePayload, {
        oldBusNumber,
        replacedBusLocation: finalLocation
      });
      setShowBusConfirmModal(false);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'حدث خطأ أثناء حفظ بيانات السائق');
      setShowBusConfirmModal(false);
    } finally {
      setLoading(false);
    }
  };

  const driverTypes: { type: DriverType; title: string; subtitle: string; color: string }[] = [
    { type: 'مقيم', title: 'مقيم', subtitle: 'إقامة نظامية سارية', color: 'emerald' },
    { type: 'مؤقت', title: 'مؤقت', subtitle: 'عقد لفترة محددة', color: 'amber' },
    { type: 'موسمي', title: 'موسمي', subtitle: 'مواسم الحج والعمرة', color: 'purple' },
  ];

  const driverStatuses: { status: DriverStatus; title: string; subtitle: string; color: string; badgeClass: string }[] = [
    { 
      status: 'نشط', 
      title: 'نشط', 
      subtitle: 'متاح للعمل وجاهز للرحلات والتشغيل', 
      color: 'emerald',
      badgeClass: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
    },
    { 
      status: 'في إجازة', 
      title: 'في إجازة', 
      subtitle: 'إجازة دورية أو سنوية أو مرضية مؤقتة', 
      color: 'amber',
      badgeClass: 'text-amber-700 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
    },
    { 
      status: 'خروج نهائي', 
      title: 'خروج نهائي', 
      subtitle: 'خروج نهائي من العمل وأرشفة السجل وإلغاء الربط', 
      color: 'rose',
      badgeClass: 'text-rose-700 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
    },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            className="relative w-full max-w-2xl bg-surface border border-border rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            dir="rtl"
          >
            {/* Header */}
            <div className="p-6 border-b border-border flex items-center justify-between bg-gradient-to-r from-blue-50/50 to-transparent dark:from-slate-800/40">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-2xs">
                  <User className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-black text-text-main leading-tight">
                      {driver ? `تعديل بيانات السائق ${driver.serialNumber ? `(#${driver.serialNumber})` : ''}` : 'إضافة سائق جديد لسائقي الشركة'}
                    </h3>
                    <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
                      {driver?.serialNumber ? `رقم متسلسل: #${driver.serialNumber}` : 'رقم متسلسل تلقائي (يبدأ من 1)'}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted font-bold mt-0.5">
                    سجل سائقي الشركة المعتمدين (مقيم - مؤقت - موسمي) مع ربط الحافلة والموقع
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="w-9 h-9 rounded-xl border border-border hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-text-muted hover:text-text-main transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 custom-scrollbar flex-1">
              {driver?.driverClassification === 'خروج نهائي' && (
                <div className="p-4 bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-300 dark:border-rose-800 rounded-2xl flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-rose-900 dark:text-rose-200">
                      هذا السائق مصنف كـ «خروج نهائي» (سجل مقفل)
                    </h4>
                    <p className="text-xs text-rose-800 dark:text-rose-300 font-bold">
                      سبب الخروج المسجل: <span className="font-semibold underline">{driver.finalExitReason || driver.statusReason || 'غير محدد'}</span>
                    </p>
                    <p className="text-[11px] text-rose-700 dark:text-rose-400 font-medium">
                      لا يمكن إجراء أي تعديل على بيانات السائق أو تبديله أو تسجيل ردود بعد تصنيفه كـ «خروج نهائي».
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Driver Type / Legal Classification Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-primary" />
                    <span>الصفة النظامية للسائق</span>
                    <span className="text-red-500 font-bold">*</span>
                  </label>
                  <span className="text-[10px] text-text-muted font-bold">
                    (تحدد آلياً: مقيم للإقامة / موسمي للحدود)
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {driverTypes.map((item) => {
                    const isSelected = formData.driverType === item.type;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, driverType: item.type }))}
                        className={`p-3 rounded-2xl border text-right transition-all cursor-pointer relative overflow-hidden ${
                          isSelected
                            ? 'bg-primary/5 border-primary ring-2 ring-primary/20 shadow-xs'
                            : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        {isSelected && (
                          <div className="absolute top-2 left-2 text-primary">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                        )}
                        <span className={`text-xs font-black block mb-0.5 ${
                          isSelected ? 'text-primary' : 'text-text-main'
                        }`}>
                          {item.title}
                        </span>
                        <span className="text-[10px] text-text-muted block font-medium">
                          {item.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Status Selector (نشط / في إجازة / خروج نهائي) with Last Update Tracking */}
              <div className="space-y-2 p-3.5 bg-slate-50/70 dark:bg-slate-800/40 border border-border/80 rounded-2xl">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-emerald-600" />
                    <span>حالة السائق التشغيلية</span>
                    <span className="text-red-500 font-bold">*</span>
                  </label>
                  {driver?.statusUpdatedAt && (
                    <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-lg border border-border/60">
                      <Calendar className="w-3 h-3 text-primary" />
                      <span>آخر تحديث:</span>
                      <span className="font-mono text-slate-800 dark:text-slate-200">
                        {new Date(driver.statusUpdatedAt).toLocaleDateString('ar-SA', {
                          year: 'numeric',
                          month: 'numeric',
                          day: 'numeric'
                        })}
                      </span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  {driverStatuses.map((item) => {
                    const isSelected = formData.status === item.status;
                    return (
                      <button
                        key={item.status}
                        type="button"
                        onClick={() => {
                          if (item.status === 'خروج نهائي') {
                            setFormData(prev => ({ 
                              ...prev, 
                              status: 'خروج نهائي',
                              driverClassification: 'خروج نهائي',
                              workplace: 'خروج نهائي'
                            }));
                          } else {
                            setFormData(prev => ({ 
                              ...prev, 
                              status: item.status,
                              driverClassification: prev.driverClassification === 'خروج نهائي' ? 'نقل عمال' : prev.driverClassification
                            }));
                          }
                        }}
                        className={`p-3 rounded-2xl border text-right transition-all cursor-pointer relative overflow-hidden ${
                          isSelected
                            ? `${item.badgeClass} ring-2 ring-primary/20 shadow-xs font-bold`
                            : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        {isSelected && (
                          <div className="absolute top-2 left-2 text-primary">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                        )}
                        <span className="text-xs font-black block mb-0.5">
                          {item.title}
                        </span>
                        <span className="text-[10px] text-text-muted block font-medium leading-tight line-clamp-1">
                          {item.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {formData.status !== 'نشط' && (
                  <div className="pt-2 mt-2 border-t border-border/60">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mb-1">
                      {formData.status === 'في إجازة' ? 'سبب الإجازة أو مدتها (اختياري)' : 'سبب الخروج النهائي (إجباري)'}
                    </label>
                    <input
                      type="text"
                      placeholder={formData.status === 'في إجازة' ? 'مثال: إجازة سنوية لمدة 30 يوماً' : 'اكتب سبب الخروج النهائي بالتفصيل (انتهاء العقد / رغبة العامل...)'}
                      value={formData.status === 'خروج نهائي' ? (formData.finalExitReason || formData.statusReason) : formData.statusReason}
                      onChange={(e) => setFormData(prev => ({ 
                        ...prev, 
                        statusReason: e.target.value,
                        finalExitReason: prev.status === 'خروج نهائي' ? e.target.value : prev.finalExitReason
                      }))}
                      className="w-full px-3 py-2 bg-background border border-border focus:border-primary rounded-xl outline-none text-xs font-medium text-text-main transition-all"
                    />
                  </div>
                )}
              </div>

              {/* Driver Full Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                  <User className="w-4 h-4 text-primary" />
                  <span>اسم السائق الثلاثي</span>
                  <span className="text-red-500 font-bold">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثال: محمد أحمد السعيد"
                  value={formData.fullName}
                  onChange={(e) => setFormData(prev => ({ ...prev, fullName: e.target.value }))}
                  className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all"
                />
              </div>

              {/* Nationality & Mobile */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-primary" />
                    <span>الجنسية</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      list="nationalities-list"
                      placeholder="اختر أو اكتب الجنسية..."
                      value={formData.nationality}
                      onChange={(e) => setFormData(prev => ({ ...prev, nationality: e.target.value }))}
                      className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all"
                    />
                    <datalist id="nationalities-list">
                      {COMMON_NATIONALITIES.map(nat => (
                        <option key={nat} value={nat} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-primary" />
                    <span>رقم الموبايل</span>
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="05XXXXXXXX"
                    value={formData.mobileNumber}
                    onChange={(e) => setFormData(prev => ({ ...prev, mobileNumber: e.target.value }))}
                    className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all text-right font-mono"
                  />
                </div>
              </div>

              {/* Iqama Number & Border Number (Strict Non-duplicate check) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                      <IdCard className="w-4 h-4 text-primary" />
                      <span>رقم الإقامة</span>
                    </label>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded">
                      يصنف "مقيم" تلقائياً
                    </span>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="2XXXXXXXXX"
                    value={formData.iqamaNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      const matchedWorker = getMatchingActiveMonitoringWorker({ iqamaNumber: val }, workers);
                      const inMonitoring = Boolean(matchedWorker);
                      const autoClass = matchedWorker
                        ? (isSchoolTransportLocation(matchedWorker.workplace) || isSchoolTransportLocation(matchedWorker.clientName) ? 'النقل المدرسي' : 'نقل عمال')
                        : undefined;
                      setFormData(prev => ({
                        ...prev,
                        iqamaNumber: val,
                        driverType: val.trim() ? 'مقيم' : (prev.borderNumber.trim() ? 'موسمي' : prev.driverType),
                        driverClassification: inMonitoring && autoClass ? autoClass : prev.driverClassification,
                        workplace: inMonitoring ? (matchedWorker?.workplace || autoClass || '') : prev.workplace
                      }));
                    }}
                    className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all text-right font-mono"
                  />
                  <span className="text-[10px] text-text-muted font-bold mr-1 block">عند تسجيل رقم الإقامة يصبح السائق "مقيم"</span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-primary" />
                      <span>رقم الحدود</span>
                    </label>
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded">
                      يصنف "موسمي" تلقائياً
                    </span>
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    placeholder="3XXXXXXXXX"
                    value={formData.borderNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData(prev => ({
                        ...prev,
                        borderNumber: val,
                        driverType: prev.iqamaNumber.trim() ? 'مقيم' : (val.trim() ? 'موسمي' : prev.driverType)
                      }));
                    }}
                    className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all text-right font-mono"
                  />
                  <span className="text-[10px] text-text-muted font-bold mr-1 block">عند تسجيل رقم الحدود بدون إقامة يصبح السائق "موسمي"</span>
                </div>
              </div>

              {/* Driver Classification (نقل عمال / النقل المدرسي / عمرة / دولي) & Bus Number */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                      <Briefcase className="w-4 h-4 text-primary" />
                      <span>تصنيف السائق</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <span className="text-[10px] text-text-muted font-bold">
                      (نقل عمال / مدرسي / عمرة / دولي)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, driverClassification: 'نقل عمال', workplace: 'نقل عمال' }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs ${
                        formData.driverClassification === 'نقل عمال'
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 text-sky-800 dark:text-sky-200 ring-2 ring-sky-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700 text-text-muted'
                      }`}
                    >
                      <Bus className="w-4 h-4 text-sky-600" />
                      <span>نقل عمال</span>
                      {formData.driverClassification === 'نقل عمال' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, driverClassification: 'النقل المدرسي', workplace: prev.workplace && isSchoolTransportLocation(prev.workplace) ? prev.workplace : 'النقل المدرسي (ينبع / محايل عسير / القصيم)' }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 font-bold text-xs ${
                        formData.driverClassification === 'النقل المدرسي'
                          ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-500 text-amber-900 dark:text-amber-200 ring-2 ring-amber-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700 text-text-muted'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <GraduationCap className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                        <span>النقل المدرسي</span>
                        {formData.driverClassification === 'النقل المدرسي' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" />
                        )}
                      </div>
                      <span className="text-[9px] text-amber-800/80 dark:text-amber-300/80 font-medium">ينبع • محايل عسير • القصيم</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, driverClassification: 'عمرة', workplace: 'عمرة' }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs ${
                        formData.driverClassification === 'عمرة'
                          ? 'bg-orange-50 dark:bg-orange-950/50 border-orange-500 text-orange-800 dark:text-orange-200 ring-2 ring-orange-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700 text-text-muted'
                      }`}
                    >
                      <span className="text-base leading-none">🕌</span>
                      <span>عمرة</span>
                      {formData.driverClassification === 'عمرة' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-orange-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, driverClassification: 'النقل الدولي سوريا', workplace: 'النقل الدولي سوريا' }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs ${
                        formData.driverClassification === 'النقل الدولي سوريا'
                          ? 'bg-teal-50 dark:bg-teal-950/50 border-teal-500 text-teal-800 dark:text-teal-200 ring-2 ring-teal-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700 text-text-muted'
                      }`}
                    >
                      <Globe className="w-4 h-4 text-teal-600" />
                      <span>دولي سوريا</span>
                      {formData.driverClassification === 'النقل الدولي سوريا' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ ...prev, driverClassification: 'النقل الدولي اليمن', workplace: 'النقل الدولي اليمن' }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs ${
                        formData.driverClassification === 'النقل الدولي اليمن'
                          ? 'bg-purple-50 dark:bg-purple-950/50 border-purple-500 text-purple-800 dark:text-purple-200 ring-2 ring-purple-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-slate-300 dark:hover:border-slate-700 text-text-muted'
                      }`}
                    >
                      <Globe className="w-4 h-4 text-purple-600" />
                      <span>دولي اليمن</span>
                      {formData.driverClassification === 'النقل الدولي اليمن' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-purple-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData(prev => ({ 
                        ...prev, 
                        driverClassification: 'خروج نهائي', 
                        workplace: 'خروج نهائي',
                        status: 'خروج نهائي'
                      }))}
                      className={`p-2.5 rounded-2xl border text-center transition-all cursor-pointer flex items-center justify-center gap-1.5 font-bold text-xs ${
                        formData.driverClassification === 'خروج نهائي'
                          ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-800 dark:text-rose-200 ring-2 ring-rose-500/20 shadow-xs'
                          : 'bg-background border-border hover:border-rose-300 text-text-muted'
                      }`}
                    >
                      <Lock className="w-4 h-4 text-rose-600" />
                      <span>خروج نهائي</span>
                      {formData.driverClassification === 'خروج نهائي' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-rose-600" />
                      )}
                    </button>
                  </div>

                  {/* Input for final exit reason when selected */}
                  {formData.driverClassification === 'خروج نهائي' && (
                    <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-2xl space-y-2 mt-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                          <AlertCircle className="w-4 h-4 text-rose-600" />
                          <span>سبب الخروج النهائي (إجباري)</span>
                          <span className="text-red-500 font-bold">*</span>
                        </label>
                        <span className="text-[10px] bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-200 px-2 py-0.5 rounded-md font-black">
                          أرشفة وقفل السائق
                        </span>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="اكتب سبب الخروج النهائي بالتفصيل (انتهاء العقد / رغبة العامل / عدم تجديد...)"
                        value={formData.finalExitReason}
                        onChange={(e) => setFormData(prev => ({ ...prev, finalExitReason: e.target.value, statusReason: e.target.value }))}
                        className="w-full px-3.5 py-2.5 bg-background border border-rose-300 dark:border-rose-700 focus:border-rose-500 rounded-xl outline-none text-xs font-bold text-text-main shadow-2xs"
                      />
                      <p className="text-[10px] text-rose-800 dark:text-rose-300 font-medium">
                        تنبيه: بعد حفظ السائق بتصنيف "خروج نهائي" سيتم استبعاده من كافة إحصائيات وأعداد المنظومة، ولن يمكن إجراء أي تعديل عليه أو تسجيل رد أو تبديله.
                      </p>
                    </div>
                  )}

                  {/* Active monitoring notice if applicable */}
                  {(() => {
                    const matchedWorker = getMatchingActiveMonitoringWorker({ iqamaNumber: formData.iqamaNumber }, workers);
                    if (!matchedWorker) return null;
                    const isSchool = isSchoolTransportLocation(matchedWorker.workplace) || isSchoolTransportLocation(matchedWorker.clientName);
                    return (
                      <div className="p-2.5 rounded-xl bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-800 text-[11px] text-cyan-800 dark:text-cyan-200 flex items-center gap-2 font-bold mt-2">
                        <ShieldCheck className="w-4 h-4 text-cyan-600 shrink-0" />
                        <span>
                          {isSchool
                            ? `تم التصنيف تلقائياً «النقل المدرسي» لمطابقة السائق مع موقع مدرسي بالرقابة والمتابعة (${matchedWorker.workplace || matchedWorker.clientName})`
                            : `تم التصنيف تلقائياً «نقل عمال» لتطابق السائق مع سجل نشط بالرقابة والمتابعة (${matchedWorker.name} - ${matchedWorker.clientName || matchedWorker.workplace || 'نشط'})`}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Bus className="w-4 h-4 text-primary" />
                    <span>رقم الحافلة</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      list="buses-list"
                      placeholder="مثال: 101 أو اختر من أسطول الحافلات..."
                      value={formData.busNumber}
                      onChange={(e) => setFormData(prev => ({ ...prev, busNumber: e.target.value }))}
                      className="w-full px-4 py-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all font-mono"
                    />
                    <datalist id="buses-list">
                      {buses.map(b => (
                        <option 
                          key={b.id} 
                          value={b.operationalNumber} 
                          label={`لوحة: ${b.plateNumber} | ${b.model || ''}`} 
                        />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Exit & Re-entry Visa Section */}
              <div
                ref={visaSectionRef}
                className={`p-4 rounded-2xl border transition-all space-y-3 ${
                  formData.exitReentryVisa
                    ? 'bg-amber-50/60 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
                    : 'bg-slate-50/70 dark:bg-slate-800/40 border-border/80'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      formData.exitReentryVisa
                        ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
                        : 'bg-slate-200/70 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}>
                      <Calendar className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-sm font-black text-text-main block">
                        تأشيرة خروج وعودة
                      </span>
                      <span className="text-xs font-medium text-text-muted block">
                        فعّل هذا الخيار فقط عند صدور تأشيرة خروج وعودة للسائق
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={formData.exitReentryVisa}
                    aria-label="تأشيرة خروج وعودة"
                    onClick={() => {
                      if (formData.exitReentryVisa) {
                        const hasData = Boolean(
                          formData.exitReentryVisaExpiry.trim() ||
                          formData.exitReentryVisaNotes.trim() ||
                          driver?.exitReentryVisa
                        );
                        if (hasData) {
                          setShowDisableVisaConfirm(true);
                        } else {
                          setFormData(prev => ({
                            ...prev,
                            exitReentryVisa: false,
                            exitReentryVisaExpiry: '',
                            exitReentryVisaNotes: ''
                          }));
                        }
                      } else {
                        setShowDisableVisaConfirm(false);
                        setFormData(prev => ({ ...prev, exitReentryVisa: true }));
                      }
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      formData.exitReentryVisa ? 'bg-amber-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition duration-200 ${
                        formData.exitReentryVisa ? '-translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {showDisableVisaConfirm && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <span className="text-xs font-black text-rose-900 dark:text-rose-200">
                      حذف بيانات التأشيرة؟ سيتم مسح تاريخ الانتهاء والملاحظات.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDisableVisaConfirm(false);
                          setFormData(prev => ({
                            ...prev,
                            exitReentryVisa: false,
                            exitReentryVisaExpiry: '',
                            exitReentryVisaNotes: ''
                          }));
                        }}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black cursor-pointer"
                      >
                        تأكيد الحذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDisableVisaConfirm(false)}
                        className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-border text-text-main rounded-lg text-xs font-bold cursor-pointer"
                      >
                        إبقاء
                      </button>
                    </div>
                  </div>
                )}

                {formData.exitReentryVisa && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-2 border-t border-amber-200/70 dark:border-amber-800/60">
                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-amber-600" />
                        <span>تاريخ انتهاء التأشيرة</span>
                        <span className="text-red-500 font-bold">*</span>
                      </label>
                      <input
                        ref={visaExpiryInputRef}
                        type="date"
                        dir="ltr"
                        required
                        min={!driver ? riyadhToday : undefined}
                        value={formData.exitReentryVisaExpiry}
                        onChange={(e) => setFormData(prev => ({ ...prev, exitReentryVisaExpiry: e.target.value }))}
                        className="w-full px-4 py-2.5 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-mono font-bold text-text-main shadow-2xs transition-all text-right"
                      />
                      <span className="text-xs text-text-muted font-medium block">
                        صيغة التاريخ المعتمدة: YYYY-MM-DD (بتوقيت الرياض)
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-amber-600" />
                        <span>ملاحظات التأشيرة (اختياري)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="رقم التأشيرة أو ملاحظة إضافية..."
                        value={formData.exitReentryVisaNotes}
                        onChange={(e) => setFormData(prev => ({ ...prev, exitReentryVisaNotes: e.target.value }))}
                        className="w-full px-4 py-2.5 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-bold text-text-main shadow-2xs transition-all"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span>ملاحظات إضافية</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="أي ملاحظات حول السائق أو الخبرة..."
                  value={formData.notes}
                  onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full p-3 bg-background border border-border focus:border-primary rounded-2xl outline-none text-sm font-medium text-text-main shadow-2xs transition-all resize-none"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-border flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-2xl border border-border text-xs font-black text-text-muted hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={loading || driver?.driverClassification === 'خروج نهائي'}
                  className={`px-7 py-2.5 text-xs font-black flex items-center gap-2 rounded-2xl transition-all ${
                    driver?.driverClassification === 'خروج نهائي'
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300 dark:border-slate-700'
                      : 'soft-btn-primary cursor-pointer disabled:opacity-60'
                  }`}
                >
                  {driver?.driverClassification === 'خروج نهائي' ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>السجل مقفل (خروج نهائي)</span>
                    </>
                  ) : loading ? (
                    <span>جاري الحفظ...</span>
                  ) : (
                    <span>{driver ? 'حفظ التعديلات' : 'إضافة السائق'}</span>
                  )}
                </button>
              </div>
            </form>
          </motion.div>

          {/* Replaced Bus Destination Confirmation Modal */}
          <AnimatePresence>
            {showBusConfirmModal && (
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
                    <h3 className="text-xl font-black text-text-main mb-2">تأكيد تغيير الحافلة</h3>
                    <p className="text-text-muted text-sm font-bold leading-relaxed mb-5">
                      هذا السائق مرتبط حالياً بالحافلة رقم 
                      <span className="text-amber-600 px-1">({oldBusNumber})</span>.
                      اختر الموقع الذي ستنتقل إليه الحافلة المستبدلة قبل تأكيد التغيير.
                    </p>

                    <div className="text-right bg-slate-50 dark:bg-slate-800/50 border border-border rounded-2xl p-4 mb-6 space-y-2.5">
                      <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-primary shrink-0" />
                        <span>أين ستذهب الحافلة المستبدلة ({oldBusNumber})؟</span>
                        <span className="text-red-500">*</span>
                      </label>
                      {replacedBusRecord && (
                        <p className="text-[11px] font-bold text-text-muted">
                          الموقع الحالي: <span className="text-slate-800 dark:text-slate-200">{normalizeBusLocation(replacedBusRecord.location)}</span>
                        </p>
                      )}
                      <select
                        value={replacedBusLocationChoice}
                        onChange={(e) => {
                          setReplacedBusLocationChoice(e.target.value);
                          if (busLocationError) setBusLocationError(null);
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
                            if (busLocationError) setBusLocationError(null);
                          }}
                          placeholder="اكتب اسم الموقع الجديد للحافلة..."
                          className="w-full bg-surface border border-border focus:border-primary rounded-xl px-3.5 py-2.5 text-xs font-bold text-text-main outline-none transition-all"
                          autoFocus
                        />
                      )}

                      {busLocationError && (
                        <p className="text-[11px] font-bold text-rose-600">
                          {busLocationError}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-3">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={handleConfirmBusReassignmentSave}
                        className="w-full bg-primary text-white py-3.5 rounded-xl font-black hover:bg-secondary transition-all shadow-lg cursor-pointer disabled:opacity-60"
                      >
                        {loading ? 'جارٍ الحفظ...' : 'نعم، تأكيد تغيير الحافلة'}
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setShowBusConfirmModal(false)}
                        className="w-full bg-surface text-text-muted py-3.5 rounded-xl font-black border border-border hover:bg-background transition-all cursor-pointer"
                      >
                        تراجع، البقاء على الحافلة الحالية
                      </button>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );
};
