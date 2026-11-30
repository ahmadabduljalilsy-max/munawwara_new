import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  CheckCircle, 
  XCircle, 
  Shield, 
  Mail,
  UserCheck,
  UserPlus,
  Trash2,
  Image as ImageIcon,
  Settings,
  UploadCloud,
  ChevronRight,
  Clock,
  ArrowUpDown,
  SortAsc,
  SortDesc,
  Search,
  Filter,
  RefreshCw,
  FileSpreadsheet,
  Download,
  Upload,
  Database,
  AlertTriangle,
  UserCog,
  ShieldCheck,
  ShieldAlert,
  Check,
  Copy,
  RotateCcw
} from 'lucide-react';
import { collection, doc, updateDoc, deleteDoc, setDoc, getDoc, getDocs, writeBatch, arrayUnion } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { useLogo } from '../lib/LogoContext';
import { handleFirestoreError, OperationType } from '../lib/firestoreUtils';
import { fetchUsersList, queryClient } from '../lib/firestoreQueries';
import { DEFAULT_EXIT_REENTRY_REMINDER_DAYS, normalizeReminderDays } from '../lib/driverUtils';
import type { AppUser, UserRole } from '../types';

type SortField = 'displayName' | 'email' | 'role';
type SortOrder = 'asc' | 'desc';

const APPROVED_CLEANUP_SERIALS: Record<string, string> = {
  '168': '121',
  '169': '122',
  '170': '123',
  '171': '124',
  '172': '125',
  '173': '126',
  '174': '127',
  '175': '128',
  '176': '130',
  '177': '134',
  '178': '118'
};

interface UserCardProps {
  user: AppUser;
  isPending: boolean;
  onApprove: (uid: string, initialRole?: UserRole) => void;
  onChangeRole: (uid: string, newRole: UserRole) => void;
  onToggleResponsePermission: (uid: string, currentVal?: boolean) => void;
  onDeactivate: (uid: string) => void;
  onDelete: (user: { uid: string; name: string }) => void;
  adminEmails: string[];
}

const getRoleBadgeInfo = (role: UserRole) => {
  switch (role) {
    case 'admin':
      return { label: 'مدير النظام', bg: 'bg-indigo-600 text-white' };
    case 'bus_supervisor':
    case 'supervisor':
    case 'operator':
    case 'inspector':
      return { label: 'مشرف نقل الحافلات', bg: 'bg-purple-600 text-white' };
    case 'readonly':
      return { label: 'وضع قراءة فقط', bg: 'bg-amber-500 text-white' };
    case 'user':
      return { label: 'سائق / عامل', bg: 'bg-slate-500 text-white' };
    default:
      return { label: 'قيد المراجعة', bg: 'bg-slate-400 text-white' };
  }
};

const isUserAuthorizedForDriverResponse = (user: AppUser, adminEmails: string[]) => {
  // Readonly users are strictly forbidden from submitting driver responses
  if (user.role === 'readonly') return false;
  if (adminEmails.includes(user.email)) return true;
  if (['admin', 'bus_supervisor', 'supervisor', 'operator', 'inspector'].includes(user.role)) return true;
  return Boolean(user.canSubmitDriverResponses);
};

const UserCard: React.FC<UserCardProps> = React.memo(({ 
  user, 
  isPending, 
  onApprove, 
  onChangeRole,
  onToggleResponsePermission,
  onDeactivate, 
  onDelete,
  adminEmails
}) => {
  const isSuperAdminEmail = adminEmails.includes(user.email);
  const roleInfo = getRoleBadgeInfo(user.role);
  const canRespond = isUserAuthorizedForDriverResponse(user, adminEmails);

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-surface p-5 rounded-[28px] border border-border shadow-xs flex flex-col hover:shadow-md transition-all group relative overflow-hidden h-full"
    >
      {/* Role/Status Badge */}
      <div className="flex items-center justify-between w-full mb-3">
        {isPending ? (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-700 shadow-2xs border border-amber-200">
            قيد المراجعة
          </span>
        ) : (
          <span className={`inline-flex items-center px-3 py-1 rounded-full text-[10px] font-black tracking-wide shadow-2xs ${roleInfo.bg}`}>
            {roleInfo.label}
          </span>
        )}

        {/* Driver response permission badge */}
        {!isPending && (
          <span 
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-black border transition-all ${
              canRespond 
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
            title={canRespond ? 'مصرح له بالدخول وتسجيل ردود وحركة السائقين' : 'غير مخول بتسجيل ردود وحركة السائقين'}
          >
            <ShieldCheck className="w-3 h-3" />
            <span>{canRespond ? 'مخول للردود' : 'غير مخول'}</span>
          </span>
        )}
      </div>

      <div className="flex flex-col items-center text-center gap-3 mb-4">
        <div className="relative group/avatar">
          <div className="w-16 h-16 rounded-[22px] overflow-hidden p-1 bg-white border border-border shadow-xs group-hover:scale-105 transition-transform duration-500">
            <img 
              src={user.photoURL || ''} 
              alt="" 
              className={`w-full h-full object-cover rounded-[18px] ${isPending ? 'grayscale' : ''}`} 
            />
          </div>
          {!isPending && user.role === 'admin' && (
            <div className="absolute -bottom-1 -right-1 bg-amber-400 p-1.5 rounded-xl border-2 border-white shadow-md">
              <Shield className="w-3 h-3 text-white" />
            </div>
          )}
          {isPending && (
            <div className="absolute -bottom-1 -right-1 bg-amber-500 w-4 h-4 rounded-full border-2 border-white animate-pulse" />
          )}
        </div>
        
        <div className="space-y-0.5 w-full overflow-hidden">
          <h4 className="font-black text-base text-text-main leading-tight truncate">{user.displayName || 'مستخدم بدون اسم'}</h4>
          <p className="text-[11px] text-text-muted font-bold flex items-center justify-center gap-1.5 truncate">
            <Mail className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">{user.email}</span>
          </p>
        </div>
      </div>

      {/* Role Selection & Permission Controls */}
      <div className="mt-auto space-y-3 pt-2 border-t border-border/60">
        {isSuperAdminEmail ? (
          <div className="w-full py-2 bg-slate-50 rounded-xl text-[11px] font-black text-slate-500 text-center border border-slate-200/80">
            مدير نظام محمي (كامل الصلاحيات)
          </div>
        ) : isPending ? (
          <div className="space-y-2">
            <div className="flex items-stretch gap-2">
              <button 
                onClick={() => onApprove(user.uid, 'bus_supervisor')}
                className="flex-1 bg-purple-600 text-white py-2.5 rounded-xl font-black text-xs hover:bg-purple-700 transition-all flex items-center justify-center gap-1.5 shadow-xs active:scale-95 cursor-pointer"
                title="تفعيل كمشرف نقل الحافلات"
              >
                <CheckCircle className="w-4 h-4" /> تفعيل كمشرف نقل الحافلات
              </button>
              <button 
                onClick={() => onDelete({ uid: user.uid, name: user.displayName || 'مستخدم' })}
                className="p-2.5 bg-red-50 text-red-600 rounded-xl font-black text-xs hover:bg-red-100 transition-all flex items-center justify-center border border-red-200 active:scale-95 cursor-pointer"
                title="رفض وحذف الحساب"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <button 
                onClick={() => onApprove(user.uid, 'admin')}
                className="flex-1 py-1.5 bg-indigo-50 text-indigo-700 rounded-lg text-[10px] font-black border border-indigo-200 hover:bg-indigo-100 transition-all cursor-pointer"
              >
                مدير النظام
              </button>
              <button 
                onClick={() => onApprove(user.uid, 'readonly')}
                className="flex-1 py-1.5 bg-amber-50 text-amber-700 rounded-lg text-[10px] font-black border border-amber-200 hover:bg-amber-100 transition-all cursor-pointer"
              >
                وضع قراءة فقط
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Role Dropdown Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-black text-text-muted flex items-center justify-between">
                <span>تحديد الصفة والمسؤولية:</span>
                <UserCog className="w-3 h-3 text-primary" />
              </label>
              <select
                value={user.role === 'supervisor' || user.role === 'operator' || user.role === 'inspector' ? 'bus_supervisor' : user.role}
                onChange={(e) => onChangeRole(user.uid, e.target.value as UserRole)}
                className="w-full p-2 bg-slate-50 border border-border focus:border-primary rounded-xl text-xs font-black text-slate-800 outline-hidden transition-all cursor-pointer"
              >
                <option value="bus_supervisor">مشرف نقل الحافلات</option>
                <option value="admin">مدير النظام (إدارة شاملة)</option>
                <option value="readonly">وضع قراءة فقط</option>
              </select>
            </div>

            {/* Toggle Driver Response Permission */}
            {user.role === 'readonly' ? (
              <div className="w-full py-2 px-3 rounded-xl text-[10px] font-bold bg-amber-50/80 border border-amber-200 text-amber-800 flex items-center justify-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>ممنوع من تسجيل الردود والتعديل (قراءة فقط)</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onToggleResponsePermission(user.uid, user.canSubmitDriverResponses)}
                className={`w-full py-2 px-3 rounded-xl text-[11px] font-black border transition-all flex items-center justify-between cursor-pointer ${
                  canRespond
                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className={`w-3.5 h-3.5 ${canRespond ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span>صلاحية تسجيل رد وحركة السائقين</span>
                </span>
                <span className={`text-[10px] px-2 py-0.5 rounded-md font-black ${
                  canRespond ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
                }`}>
                  {canRespond ? 'مفعل ✓' : 'معطل'}
                </span>
              </button>
            )}

            {/* Account Actions */}
            <div className="flex items-center gap-2 pt-1">
              <button 
                onClick={() => onDeactivate(user.uid)}
                className="flex-1 px-3 py-2 bg-amber-50 text-amber-700 rounded-xl text-[11px] font-black hover:bg-amber-100 transition-all flex items-center justify-center gap-1 border border-amber-200 active:scale-95 cursor-pointer"
                title="تعطيل الحساب وتحويله إلى قيد المراجعة"
              >
                <XCircle className="w-3.5 h-3.5" /> تعطيل
              </button>
              <button 
                onClick={() => onDelete({ uid: user.uid, name: user.displayName || 'مستخدم' })}
                className="p-2 bg-red-50 text-red-500 rounded-xl hover:bg-red-500 hover:text-white transition-all border border-red-200 active:scale-95 cursor-pointer"
                title="حذف الحساب نهائياً"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>
      <div className="absolute inset-0 pointer-events-none opacity-[0.02] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:12px_12px] -z-10" />
    </motion.div>
  );
});

export const AdminPanel: React.FC = () => {
  const { logoURL: currentLogo, refreshLogo } = useLogo();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'all' | 'active' | 'pending'>('all');
  const [userToDelete, setUserToDelete] = useState<{ uid: string; name: string } | null>(null);
  const [appLogo, setAppLogo] = useState<string>(currentLogo);
  const [isUpdatingLogo, setIsUpdatingLogo] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SortField>('displayName');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPreviewingSync, setIsPreviewingSync] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [showSyncConfirm, setShowSyncConfirm] = useState(false);
  const [syncPreviewTotalScanned, setSyncPreviewTotalScanned] = useState(0);
  const [syncPreviewItems, setSyncPreviewItems] = useState<Array<{
    workerId: string;
    workerNumber: string;
    name: string;
    currentPreviousBuses: string;
    extractedBuses: string[];
    newPreviousBuses: string;
  }>>([]);
  const [showCleanupModal, setShowCleanupModal] = useState(false);
  const [isLoadingCleanup, setIsLoadingCleanup] = useState(false);
  const [cleanupBackupDownloaded, setCleanupBackupDownloaded] = useState(false);
  const [cleanupBackupFilename, setCleanupBackupFilename] = useState<string | null>(null);
  const [cleanupFilter, setCleanupFilter] = useState<'all' | 'serial_only' | 'real_bus' | 'unknown'>('all');
  const [cleanupAllWorkers, setCleanupAllWorkers] = useState<Array<{
    id: string;
    workerNumber: string;
    name: string;
    previousBuses: string;
    notes: string;
  }>>([]);
  const [cleanupRows, setCleanupRows] = useState<Array<{
    workerId: string;
    workerNumber: string;
    name: string;
    currentPreviousBuses: string;
    noteNumbers: string[];
    serialMatchesInNotes: string[];
    hasRealBus: boolean;
    category: 'serial_only' | 'real_bus' | 'unknown';
    isApprovedTarget: boolean;
    approvedExpectedSerial?: string;
    reason: string;
  }>>([]);
  const [cleanupSelectedIds, setCleanupSelectedIds] = useState<Set<string>>(new Set());
  const [cleanupCopiedReport, setCleanupCopiedReport] = useState(false);
  const [isExecutingCleanup, setIsExecutingCleanup] = useState(false);
  const [isUndoingCleanup, setIsUndoingCleanup] = useState(false);
  const [cleanupResult, setCleanupResult] = useState<{
    wipedCount: number;
    remainingCount: number;
    skipped: Array<{
      workerNumber: string;
      name: string;
      currentPreviousBuses: string;
      expectedSerial: string;
      reason: string;
    }>;
  } | null>(null);
  const [cleanupUndoState, setCleanupUndoState] = useState<{
    items: Array<{
      workerId: string;
      workerNumber: string;
      name: string;
      previousBuses: string;
      previousFleetSerialNumber: string;
    }>;
    expiresAt: number;
  } | null>(null);
  const [cleanupUndoSecondsLeft, setCleanupUndoSecondsLeft] = useState(0);
  const [cleanupUndoMessage, setCleanupUndoMessage] = useState<string | null>(null);

  const [showResultModal, setShowResultModal] = useState<{
    type: 'success' | 'info' | 'error';
    title: string;
    message: string;
  } | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [visaReminderDays, setVisaReminderDays] = useState<string>(String(DEFAULT_EXIT_REENTRY_REMINDER_DAYS));
  const [isSavingReminderDays, setIsSavingReminderDays] = useState(false);
  const [reminderDaysNotice, setReminderDaysNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      // 1. Fetch all collections from Firestore in parallel on-demand
      const [busesSnap, workersSnap, salariesSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'buses')),
        getDocs(collection(db, 'workers')),
        getDocs(collection(db, 'salaries')),
        getDocs(collection(db, 'users'))
      ]);

      const busesData = busesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const workersData = workersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const salariesData = salariesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const usersData = usersSnap.docs.map(doc => ({ uid: doc.id, ...doc.data() }));

      // 2. Format data with Arabic friendly columns for the Excel sheets
      const formattedBuses = busesData.map((b: any) => ({
        'معرف فريد (ID)': b.id || '',
        'الرقم التشغيلي': b.operationalNumber || '',
        'رقم اللوحة': b.plateNumber || '',
        'الفئة': b.category || '',
        'الموديل': b.model || '',
        'الشركة المصنعة': b.manufacturer || '',
        'اللون': b.color || '',
        'الحالة الفنية': b.technicalStatus || '',
        'الموقع الحالي': b.location || '',
        'ملاحظات': b.notes || '',
        'تاريخ الإنشاء': b.createdAt || ''
      }));

      const formattedWorkers = workersData.map((w: any) => ({
        'معرف فريد (ID)': w.id || '',
        'رقم العامل': w.workerNumber || '',
        'اسم العامل': w.name || '',
        'رقم الإقامة/الهوية': w.iqamaNumber || w.nationalId || '',
        'رقم الجوال': w.mobileNumber || '',
        'شركة الاستقدام': w.recruitmentCompany || '',
        'مكان العمل': w.workplace || '',
        'العميل': w.clientName || '',
        'تاريخ بداية العمل': w.startDate || '',
        'تاريخ نهاية العمل': w.endDate || '',
        'معرف الحافلة المرتبطة': w.assignedBusId || '',
        'الرقم التشغيلي للحافلة': w.assignedBusOperationalNumber || '',
        'لوحة الحافلة': w.assignedBusPlateNumber || '',
        'الحافلات السابقة': w.previousBuses || '',
        'ملاحظات': w.notes || '',
        'تاريخ الإضافة': w.createdAt || ''
      }));

      const formattedSalaries = salariesData.map((s: any) => ({
        'معرف فريد (ID)': s.id || '',
        'معرف العامل': s.workerId || '',
        'رقم العامل': s.workerNumber || '',
        'اسم العامل': s.workerName || '',
        'الشهر': s.month || '',
        'الراتب الأساسي': s.baseSalary || 0,
        'ساعات العمل الإضافية': s.extraHours || 0,
        'قيمة العمل الإضافي': s.extraHoursValue || 0,
        'المرابطة': s.morabata || 0,
        'إجمالي المستحق': s.totalSalary || 0,
        'الحالة': s.status === 'paid' ? 'مدفوع' : 'معلق',
        'موقع العمل': s.workLocation || '',
        'ملاحظات': s.notes || '',
        'تاريخ العمل الإجرائي': s.createdAt || ''
      }));

      const formattedUsers = usersData.map((u: any) => ({
        'معرف المستخدم (UID)': u.uid || '',
        'الاسم الكامل': u.displayName || '',
        'البريد الإلكتروني': u.email || '',
        'الصلاحية في النظام': u.role === 'admin' ? 'مدير' : u.role === 'supervisor' ? 'مشرف' : u.role === 'user' ? 'سائق/عامل' : 'قيد المراجعة',
        'حالة التفعيل': u.approved ? 'نشط' : 'معلق',
        'تاريخ الإنشاء': u.createdAt || ''
      }));

      // 3. Create Excel workbook and worksheets (dynamic import)
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const wsBuses = XLSX.utils.json_to_sheet(formattedBuses);
      const wsWorkers = XLSX.utils.json_to_sheet(formattedWorkers);
      const wsSalaries = XLSX.utils.json_to_sheet(formattedSalaries);
      const wsUsers = XLSX.utils.json_to_sheet(formattedUsers);

      // Add to workbook
      XLSX.utils.book_append_sheet(wb, wsBuses, "أسطول الحافلات");
      XLSX.utils.book_append_sheet(wb, wsWorkers, "سجل الكوادر والعمال");
      XLSX.utils.book_append_sheet(wb, wsSalaries, "مسيرات الرواتب");
      XLSX.utils.book_append_sheet(wb, wsUsers, "مستخدمي وصلاحيات النظام");

      // Generate filename with timestamp
      const dateStr = new Date().toISOString().split('T')[0];
      const filename = `النسخة_الاحتياطية_الشاملة_${dateStr}.xlsx`;

      // Trigger download
      XLSX.writeFile(wb, filename);

      setShowResultModal({
        type: 'success',
        title: 'تم تصدير النسخة الاحتياطية بنجاح',
        message: `تم بنجاح إنشاء ملف إكسل شامل يحتوي على 4 صفحات بيانات: أسطول الحافلات (${formattedBuses.length})، سجل الكوادر (${formattedWorkers.length})، مسيرات الرواتب (${formattedSalaries.length})، والمستخدمين (${formattedUsers.length}).`
      });
    } catch (error: any) {
      console.error(error);
      setShowResultModal({
        type: 'error',
        title: 'فشل تصدير النسخة الاحتياطية',
        message: `حدث خطأ أثناء الاتصال بقاعدة البيانات وتصدير الملف: ${error?.message || 'خطأ غير معروف'}`
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!window.confirm('تنبيه هام جداً: هل أنت متأكد من رغبتك في استعادة واستيراد البيانات من ملف الإكسل؟ قد يؤدي هذا الإجراء إلى تحديث البيانات الحالية أو إضافة بيانات جديدة وفقاً للمحتوى المرفق.')) {
      e.target.value = '';
      return;
    }

    setIsImporting(true);
    setImportProgress('جاري قراءة وتحليل ملف النسخة الاحتياطية...');

    try {
      const [data, XLSX] = await Promise.all([
        file.arrayBuffer(),
        import('xlsx')
      ]);
      const workbook = XLSX.read(data, { type: 'array' });

      let importedBusesCount = 0;
      let importedWorkersCount = 0;
      let importedSalariesCount = 0;
      let importedUsersCount = 0;

      // 1. IMPORT BUSES
      const sheetBuses = workbook.Sheets["أسطول الحافلات"];
      if (sheetBuses) {
        setImportProgress('جاري استيراد وتحديث بيانات أسطول الحافلات...');
        const rows: any[] = XLSX.utils.sheet_to_json(sheetBuses);
        let batch = writeBatch(db);
        let count = 0;

        for (const row of rows) {
          const id = row['معرف فريد (ID)'] || doc(collection(db, 'buses')).id;
          const busData = {
            operationalNumber: (row['الرقم التشغيلي'] || '').toString().trim(),
            plateNumber: (row['رقم اللوحة'] || '').toString().trim(),
            category: (row['الفئة'] || '').toString().trim(),
            model: (row['الموديل'] || '').toString().trim(),
            manufacturer: (row['الشركة المصنعة'] || '').toString().trim(),
            color: (row['اللون'] || '').toString().trim(),
            technicalStatus: (row['الحالة الفنية'] || '').toString().trim(),
            location: (row['الموقع الحالي'] || '').toString().trim(),
            notes: (row['ملاحظات'] || '').toString().trim(),
            updatedAt: new Date().toISOString()
          };

          // Only keep valid operational number
          if (busData.operationalNumber) {
            batch.set(doc(db, 'buses', id), busData, { merge: true });
            count++;
            importedBusesCount++;

            if (count >= 400) {
              await batch.commit();
              batch = writeBatch(db);
              count = 0;
            }
          }
        }
        if (count > 0) {
          await batch.commit();
        }
      }

      // 2. IMPORT WORKERS
      const sheetWorkers = workbook.Sheets["سجل الكوادر والعمال"];
      if (sheetWorkers) {
        setImportProgress('جاري استيراد وتحديث بيانات الكوادر والعمال...');
        const rows: any[] = XLSX.utils.sheet_to_json(sheetWorkers);
        let batch = writeBatch(db);
        let count = 0;

        for (const row of rows) {
          const id = row['معرف فريد (ID)'] || doc(collection(db, 'workers')).id;
          const workerData: any = {
            workerNumber: (row['رقم العامل'] || '').toString().trim(),
            name: (row['اسم العامل'] || '').toString().trim(),
            iqamaNumber: (row['رقم الإقامة/الهوية'] || '').toString().trim(),
            mobileNumber: (row['رقم الجوال'] || '').toString().trim(),
            recruitmentCompany: (row['شركة الاستقدام'] || '').toString().trim(),
            workplace: (row['مكان العمل'] || '').toString().trim(),
            clientName: (row['العميل'] || '').toString().trim(),
            startDate: (row['تاريخ بداية العمل'] || '').toString().trim(),
            endDate: (row['تاريخ نهاية العمل'] || '').toString().trim(),
            notes: (row['ملاحظات'] || '').toString().trim(),
            updatedAt: new Date().toISOString()
          };

          if (row['معرف الحافلة المرتبطة']) {
            workerData.assignedBusId = row['معرف الحافلة المرتبطة'].toString().trim();
          }
          if (row['الرقم التشغيلي للحافلة']) {
            workerData.assignedBusOperationalNumber = row['الرقم التشغيلي للحافلة'].toString().trim();
          }
          if (row['لوحة الحافلة']) {
            workerData.assignedBusPlateNumber = row['لوحة الحافلة'].toString().trim();
          }
          if (row['الحافلات السابقة']) {
            workerData.previousBuses = row['الحافلات السابقة'].toString().trim();
          }

          if (workerData.name && workerData.workerNumber) {
            batch.set(doc(db, 'workers', id), workerData, { merge: true });
            count++;
            importedWorkersCount++;

            if (count >= 400) {
              await batch.commit();
              batch = writeBatch(db);
              count = 0;
            }
          }
        }
        if (count > 0) {
          await batch.commit();
        }
      }

      // 3. IMPORT SALARIES
      const sheetSalaries = workbook.Sheets["مسيرات الرواتب"];
      if (sheetSalaries) {
        setImportProgress('جاري استيراد وتحديث مسيرات الرواتب...');
        const rows: any[] = XLSX.utils.sheet_to_json(sheetSalaries);
        let batch = writeBatch(db);
        let count = 0;

        for (const row of rows) {
          const id = row['معرف فريد (ID)'] || doc(collection(db, 'salaries')).id;
          const salaryData = {
            workerId: (row['معرف العامل'] || '').toString().trim(),
            workerNumber: (row['رقم العامل'] || '').toString().trim(),
            workerName: (row['اسم العامل'] || '').toString().trim(),
            month: (row['الشهر'] || '').toString().trim(),
            baseSalary: Number(row['الراتب الأساسي'] || 0),
            extraHours: Number(row['ساعات العمل الإضافية'] || 0),
            extraHoursValue: Number(row['قيمة العمل الإضافي'] || 0),
            morabata: Number(row['المرابطة'] || 0),
            totalSalary: Number(row['إجمالي المستحق'] || 0),
            status: row['الحالة'] === 'مدفوع' ? 'paid' : 'pending',
            workLocation: (row['موقع العمل'] || '').toString().trim(),
            notes: (row['ملاحظات'] || '').toString().trim(),
            updatedAt: new Date().toISOString()
          };

          if (salaryData.workerName && salaryData.month) {
            batch.set(doc(db, 'salaries', id), salaryData, { merge: true });
            count++;
            importedSalariesCount++;

            if (count >= 400) {
              await batch.commit();
              batch = writeBatch(db);
              count = 0;
            }
          }
        }
        if (count > 0) {
          await batch.commit();
        }
      }

      // 4. IMPORT USERS
      const sheetUsers = workbook.Sheets["مستخدمي وصلاحيات النظام"];
      if (sheetUsers) {
        setImportProgress('جاري استيراد وتحديث صلاحيات مستخدمي النظام...');
        const rows: any[] = XLSX.utils.sheet_to_json(sheetUsers);
        let batch = writeBatch(db);
        let count = 0;

        for (const row of rows) {
          const uid = row['معرف المستخدم (UID)'];
          if (uid) {
            const roleStr = row['الصلاحية في النظام'];
            const role = roleStr === 'مدير' ? 'admin' : roleStr === 'مشرف' ? 'supervisor' : roleStr === 'سائق/عامل' ? 'user' : 'pending';
            const approved = row['حالة التفعيل'] === 'نشط';

            batch.set(doc(db, 'users', uid), {
              role,
              approved,
              updatedAt: new Date().toISOString()
            }, { merge: true });

            count++;
            importedUsersCount++;

            if (count >= 400) {
              await batch.commit();
              batch = writeBatch(db);
              count = 0;
            }
          }
        }
        if (count > 0) {
          await batch.commit();
        }
      }

      setImportProgress(null);
      setShowResultModal({
        type: 'success',
        title: 'تم استيراد واستعادة النسخة الاحتياطية بنجاح',
        message: `اكتملت عملية المعالجة وتحديث قاعدة البيانات بنجاح:
        - تم تحديث ${importedBusesCount} حافلة في أسطول الشركة.
        - تم تحديث ${importedWorkersCount} عامل في سجل الكوادر والمتابعة.
        - تم تحديث ${importedSalariesCount} سجل رواتب في مسيرات الرواتب.
        - تم تحديث صلاحيات وحالة ${importedUsersCount} مستخدم في النظام.`
      });

    } catch (error: any) {
      console.error(error);
      setImportProgress(null);
      setShowResultModal({
        type: 'error',
        title: 'فشل استيراد النسخة الاحتياطية',
        message: `حدث خطأ أثناء تحليل الملف واستيراد البيانات: ${error?.message || 'تأكد من اختيار ملف إكسل متوافق ومولد من النظام سابقاً.'}`
      });
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  const normalizeArabicDigits = (input: string) =>
    input
      .replace(/[\u0660-\u0669]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
      .replace(/[\u06F0-\u06F9]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1728));

  const extractValidatedPreviousBusesFromNotes = (
    notes: string,
    validBusOpNumbers: Set<string>
  ): string[] => {
    if (!notes || validBusOpNumbers.size === 0) return [];

    let cleanNotes = normalizeArabicDigits(notes);

    // 1. Exclude fleet auto-fill tags and serial numbers (رقم متسلسل / # / [تم جلب البيانات من سائق الأسطول...])
    cleanNotes = cleanNotes.replace(/\[تم جلب البيانات من سائق الأسطول[^\]]*\]/g, ' ');
    cleanNotes = cleanNotes.replace(/(?:ال?رقم\s*المتسلسل|الرقم\s*التسلسلي|رقم\s*متسلسل|متسلسل)\s*[:：#\-]*\s*\d+/g, ' ');
    cleanNotes = cleanNotes.replace(/#\s*\d+/g, ' ');

    // 2. Remove list item prefixes (e.g. "1- ", "2- ") at start of lines
    cleanNotes = cleanNotes.replace(/(?:^|\n)\s*\d+\s*-\s*/g, '\n');

    // 3. Remove standard dates and Arabic written dates
    cleanNotes = cleanNotes.replace(/\d{4}[/\-.]\d{1,2}[/\-.]\d{1,2}/g, ' ');
    cleanNotes = cleanNotes.replace(/\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}/g, ' ');
    cleanNotes = cleanNotes.replace(/\d{1,2}\s+[\u0600-\u06FFa-zA-Z]+\s+\d{4}/g, ' ');

    // 4. Remove vehicle plate strings
    cleanNotes = cleanNotes.replace(/(?:رقم\s*)?(?:اللوحة|لوحة|اللوحه|لوحه)\s*[:：\-]*\s*[a-zA-Z\u0600-\u06FF\s\-]*?\d+/gi, ' ');

    // 5. Remove labeled longer IDs (iqama, national ID, border, mobile, worker number)
    cleanNotes = cleanNotes.replace(/(?:رقم\s*العامل|رقم\s*الإقامة|رقم\s*الاقامة|إقامة|اقامة|الإقامة|الاقامة|هوية|الهوية|حدود|الحدود|جوال|الجوال|هاتف|تلفون|موبايل)\s*[:：\-]*\s*\d[\d\s\-]{4,}/gi, ' ');

    // 6. Remove Saudi mobile numbers (including spaced/dashed variants) and any standalone 5+ digit numbers
    cleanNotes = cleanNotes.replace(/(?:\+?966|00966|0)?5\d(?:[\s\-]?\d){8}/g, ' ');
    cleanNotes = cleanNotes.replace(/\d[\d\-]{4,}\d/g, ' ');

    // 7. Match remaining standalone numbers and accept ONLY if they match an existing bus in the fleet
    const extracted: string[] = [];
    const digitMatches = cleanNotes.match(/(?<![\d.])\d+(?![\d.])/g);
    if (digitMatches) {
      digitMatches.forEach((raw) => {
        const val = raw.trim();
        if (!val) return;
        if (validBusOpNumbers.has(val) && !extracted.includes(val)) {
          extracted.push(val);
        }
      });
    }

    return extracted;
  };

  const previewSyncPreviousBuses = async () => {
    setShowSyncConfirm(true);
    setIsPreviewingSync(true);
    setSyncPreviewItems([]);
    setSyncPreviewTotalScanned(0);

    try {
      const [workersSnap, busesSnap] = await Promise.all([
        getDocs(collection(db, 'workers')),
        getDocs(collection(db, 'buses'))
      ]);

      const validBusOpNumbers = new Set<string>();
      busesSnap.docs.forEach((bDoc) => {
        const op = normalizeArabicDigits((bDoc.data().operationalNumber || '').toString()).trim();
        if (op) validBusOpNumbers.add(op);
      });

      const previewList: Array<{
        workerId: string;
        workerNumber: string;
        name: string;
        currentPreviousBuses: string;
        extractedBuses: string[];
        newPreviousBuses: string;
      }> = [];

      let totalCount = 0;

      for (const workerDoc of workersSnap.docs) {
        totalCount++;
        const workerId = workerDoc.id;
        const workerData = workerDoc.data();
        const notes = (workerData.notes || '').toString().trim();
        const existingPreviousStr = (workerData.previousBuses || '').toString().trim();

        if (!notes) continue;

        const extracted = extractValidatedPreviousBusesFromNotes(notes, validBusOpNumbers);
        if (extracted.length === 0) continue;

        const existingList = existingPreviousStr
          ? existingPreviousStr.split(/[\s,،\-]+/).map((item: string) => item.trim()).filter(Boolean)
          : [];

        const mergedList = Array.from(new Set([...existingList, ...extracted]));
        mergedList.sort((a, b) => {
          const numA = parseInt(a, 10);
          const numB = parseInt(b, 10);
          if (isNaN(numA) || isNaN(numB)) return a.localeCompare(b);
          return numA - numB;
        });

        const newPreviousBuses = mergedList.join(' - ');
        if (newPreviousBuses !== existingPreviousStr) {
          previewList.push({
            workerId,
            workerNumber: (workerData.workerNumber || '').toString(),
            name: (workerData.name || 'بدون اسم').toString(),
            currentPreviousBuses: existingPreviousStr,
            extractedBuses: extracted,
            newPreviousBuses
          });
        }
      }

      setSyncPreviewTotalScanned(totalCount);
      setSyncPreviewItems(previewList);
    } catch (error) {
      console.error('Error previewing previous buses sync:', error);
      setShowSyncConfirm(false);
      setShowResultModal({
        type: 'error',
        title: 'فشل فحص المعاينة',
        message: 'حدث خطأ أثناء قراءة البيانات من قاعدة البيانات لعرض المعاينة.'
      });
    } finally {
      setIsPreviewingSync(false);
    }
  };

  const executeSyncPreviousBuses = async () => {
    if (syncPreviewItems.length === 0) {
      setShowSyncConfirm(false);
      return;
    }

    setShowSyncConfirm(false);
    setIsSyncing(true);
    setSyncStatus('جاري حفظ تحديثات الحافلات السابقة المعتمدة في المعاينة...');
    
    try {
      let batch = writeBatch(db);
      let batchSize = 0;
      let updatedCount = 0;

      for (const item of syncPreviewItems) {
        batch.update(doc(db, 'workers', item.workerId), {
          previousBuses: item.newPreviousBuses,
          updatedAt: new Date().toISOString()
        });
        updatedCount++;
        batchSize++;

        if (batchSize >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          batchSize = 0;
        }
      }

      if (batchSize > 0) {
        await batch.commit();
      }

      setSyncStatus(`تم بنجاح! تم تحديث بيانات الحافلات السابقة لـ ${updatedCount} عامل من أصل ${syncPreviewTotalScanned} بعد المعاينة.`);
      setShowResultModal({
        type: 'success',
        title: 'اكتمل التحديث بنجاح',
        message: `تم حفظ التحديثات المعتمدة لـ ${updatedCount} عامل بنجاح بناءً على أرقام الحافلات الفعلية الموجودة في جدول الحافلات.`
      });
      setSyncPreviewItems([]);
    } catch (error) {
      console.error('Error syncing previous buses from notes:', error);
      setSyncStatus('حدث خطأ أثناء حفظ التحديثات في السحابة.');
      setShowResultModal({
        type: 'error',
        title: 'فشل التحديث',
        message: 'حدث خطأ غير متوقع أثناء الاتصال بقاعدة البيانات السحابية. يرجى المحاولة مجدداً.'
      });
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!cleanupUndoState) {
      setCleanupUndoSecondsLeft(0);
      return;
    }
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((cleanupUndoState.expiresAt - Date.now()) / 1000));
      setCleanupUndoSecondsLeft(remaining);
      if (remaining <= 0) {
        setCleanupUndoState(null);
      }
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [cleanupUndoState]);

  const formatCountdownMMSS = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const extractSerialsFromWorkerNotes = (notes: string, fleetSerial?: string) => {
    const normalizedNotes = normalizeArabicDigits(notes || '');
    const serialMatchesSet = new Set<string>();
    const cleanFleetSerial = normalizeArabicDigits((fleetSerial || '').toString()).trim();
    if (cleanFleetSerial) serialMatchesSet.add(cleanFleetSerial);

    const serialPatterns = [
      /(?:ال?رقم\s*المتسلسل|الرقم\s*التسلسلي|رقم\s*متسلسل|متسلسل)\s*[:：#\-]*\s*(\d+)/g,
      /#\s*(\d+)/g,
      /\[تم جلب البيانات من سائق الأسطول[^\]]*?(\d+)\]/g
    ];
    serialPatterns.forEach((regex) => {
      let m: RegExpExecArray | null;
      while ((m = regex.exec(normalizedNotes)) !== null) {
        if (m[1]) serialMatchesSet.add(m[1].trim());
      }
    });
    return serialMatchesSet;
  };

  const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const detectActualBusRecordOnWorker = (
    workerData: Record<string, any>,
    expectedSerial: string,
    busIdToOpNumber: Map<string, string>
  ): string | null => {
    const cleanTarget = normalizeArabicDigits(expectedSerial).trim();
    if (!cleanTarget) return null;

    const currentBusOp = normalizeArabicDigits((workerData.assignedBusOperationalNumber || '').toString()).trim();
    if (currentBusOp && currentBusOp === cleanTarget) {
      return `العامل مرتبط حالياً بالحافلة رقم (${cleanTarget})`;
    }

    const currentBusId = (workerData.assignedBusId || '').toString().trim();
    if (currentBusId) {
      const mappedOp = busIdToOpNumber.get(currentBusId);
      if (mappedOp && mappedOp === cleanTarget) {
        return `معرف الحافلة المرتبط حالياً بالعامل يعود للحافلة رقم (${cleanTarget})`;
      }
    }

    const rawNotes = normalizeArabicDigits((workerData.notes || '').toString());
    if (rawNotes) {
      const targetRegex = new RegExp(`(?<!\\d)${escapeRegExp(cleanTarget)}(?!\\d)`);
      const lines = rawNotes.split(/\r?\n/);
      let inBusHistorySection = false;

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (!trimmedLine) continue;

        if (trimmedLine.includes('سجل الحافلات السابقة')) {
          inBusHistorySection = true;
          continue;
        }
        if (trimmedLine.startsWith('---') && !trimmedLine.includes('الحافلات السابقة')) {
          inBusHistorySection = false;
        }

        // Remove fleet-driver serial phrases so they are never mistaken for a bus assignment line
        const lineWithoutSerialTags = trimmedLine
          .replace(/\[تم جلب البيانات من سائق الأسطول[^\]]*\]/g, ' ')
          .replace(/(?:ال?رقم\s*المتسلسل|الرقم\s*التسلسلي|رقم\s*متسلسل|متسلسل)\s*[:：#\-]*\s*\d+/g, ' ')
          .replace(/#\s*\d+/g, ' ');

        const hasAssignmentKeyword =
          inBusHistorySection ||
          /(?:فك\s*ال?ارتباط|تم\s*ربط|ربط\s*ب?ال?حافل|تعيين\s*ال?حافل|عن\s*الحافلة|رقم\s*تشغيل|حافلة\s*(?:رقم)?)/i.test(
            lineWithoutSerialTags
          );

        if (hasAssignmentKeyword && targetRegex.test(lineWithoutSerialTags)) {
          return `وُجد سجل ارتباط/فك ارتباط فعلي بالحافلة (${cleanTarget}) في الملاحظات`;
        }
      }
    }

    if (Array.isArray(workerData.workHistory)) {
      const targetRegex = new RegExp(`(?<!\\d)${escapeRegExp(cleanTarget)}(?!\\d)`);
      for (const item of workerData.workHistory) {
        const combined = normalizeArabicDigits(
          `${item?.clientOrProject || ''} ${item?.workplace || ''} ${item?.role || ''} ${item?.notes || ''}`
        );
        if (
          /(?:حافل|تشغيل|ارتباط|باص)/i.test(combined) &&
          targetRegex.test(combined)
        ) {
          return `وُجد سجل ارتباط بالحافلة (${cleanTarget}) في سجل الأعمال السابقة`;
        }
      }
    }

    return null;
  };

  const openCleanupModal = async (preserveFeedback = false) => {
    setShowCleanupModal(true);
    setIsLoadingCleanup(true);
    setCleanupFilter('all');
    if (!preserveFeedback) {
      setCleanupBackupDownloaded(false);
      setCleanupBackupFilename(null);
      setCleanupResult(null);
      setCleanupUndoMessage(null);
    }
    setCleanupCopiedReport(false);
    setCleanupRows([]);
    setCleanupAllWorkers([]);
    setCleanupSelectedIds(new Set());

    try {
      const [workersSnap, busesSnap] = await Promise.all([
        getDocs(collection(db, 'workers')),
        getDocs(collection(db, 'buses'))
      ]);

      const validBusOpNumbers = new Set<string>();
      const busIdToOpNumber = new Map<string, string>();
      busesSnap.docs.forEach((bDoc) => {
        const op = normalizeArabicDigits((bDoc.data().operationalNumber || '').toString()).trim();
        if (op) {
          validBusOpNumbers.add(op);
          busIdToOpNumber.set(bDoc.id, op);
        }
      });

      const allWorkersList: Array<{
        id: string;
        workerNumber: string;
        name: string;
        previousBuses: string;
        notes: string;
      }> = [];

      const rows: Array<{
        workerId: string;
        workerNumber: string;
        name: string;
        currentPreviousBuses: string;
        noteNumbers: string[];
        serialMatchesInNotes: string[];
        hasRealBus: boolean;
        category: 'serial_only' | 'real_bus' | 'unknown';
        isApprovedTarget: boolean;
        approvedExpectedSerial?: string;
        reason: string;
      }> = [];

      const defaultSelected = new Set<string>();

      const sortedWorkerDocs = [...workersSnap.docs].sort((a, b) => {
        const numA = parseInt(normalizeArabicDigits((a.data().workerNumber || '').toString()), 10);
        const numB = parseInt(normalizeArabicDigits((b.data().workerNumber || '').toString()), 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return (a.data().workerNumber || '').toString().localeCompare((b.data().workerNumber || '').toString());
      });

      for (const workerDoc of sortedWorkerDocs) {
        const data = workerDoc.data();
        const workerNumber = normalizeArabicDigits((data.workerNumber || '').toString()).trim();
        const name = (data.name || 'بدون اسم').toString().trim();
        const notes = (data.notes || '').toString();
        const existingPreviousRaw = (data.previousBuses || '').toString().trim();
        const existingPreviousNormalized = normalizeArabicDigits(existingPreviousRaw).trim();
        const fleetSerial = normalizeArabicDigits((data.fleetSerialNumber || '').toString()).trim();

        allWorkersList.push({
          id: workerDoc.id,
          workerNumber,
          name,
          previousBuses: existingPreviousNormalized,
          notes
        });

        if (!existingPreviousNormalized) continue;

        const tokens = existingPreviousNormalized
          .split(/[\s,،\-]+/)
          .map((t) => t.trim())
          .filter(Boolean);

        if (tokens.length === 0) continue;

        const normalizedNotes = normalizeArabicDigits(notes);
        const noteNumbers = Array.from(new Set(normalizedNotes.match(/\d+/g) || []));
        const serialMatchesSet = extractSerialsFromWorkerNotes(notes, fleetSerial);

        const allAreRealBuses = tokens.every((t) => validBusOpNumbers.has(t));
        const anyIsRealBus = tokens.some((t) => validBusOpNumbers.has(t));
        const matchesSerialOnly = tokens.every((t) => serialMatchesSet.has(t)) && !anyIsRealBus;

        const expectedApprovedSerial = APPROVED_CLEANUP_SERIALS[workerNumber];
        const serialMatchesFromNotesOnly = extractSerialsFromWorkerNotes(notes);
        const actualBusRecordReason = expectedApprovedSerial
          ? detectActualBusRecordOnWorker(data, expectedApprovedSerial, busIdToOpNumber)
          : null;

        const isApprovedTarget = Boolean(
          expectedApprovedSerial &&
          existingPreviousNormalized === expectedApprovedSerial &&
          serialMatchesFromNotesOnly.has(expectedApprovedSerial) &&
          !actualBusRecordReason
        );

        let category: 'serial_only' | 'real_bus' | 'unknown';
        let reason: string;

        if (allAreRealBuses) {
          category = 'real_bus';
          if (expectedApprovedSerial) {
            if (isApprovedTarget) {
              reason = `معتمد يدوياً للمسح (استثناء تصادم الأرقام): القيمة (${expectedApprovedSerial}) تطابق الرقم المتسلسل في الملاحظات دون أي سجل ارتباط/فك ارتباط فعلي بالحافلة`;
              defaultSelected.add(workerDoc.id);
            } else {
              const failParts: string[] = [];
              if (existingPreviousNormalized !== expectedApprovedSerial) {
                failParts.push(`القيمة الحالية (${existingPreviousNormalized}) لا تساوي (${expectedApprovedSerial})`);
              }
              if (!serialMatchesFromNotesOnly.has(expectedApprovedSerial)) {
                failParts.push(`الرقم (${expectedApprovedSerial}) غير مطابق للرقم المتسلسل في الملاحظات`);
              }
              if (actualBusRecordReason) {
                failParts.push(actualBusRecordReason);
              }
              reason = `مستثنى من القائمة المعتمدة: ${failParts.join(' · ')}`;
            }
          } else {
            reason = 'القيمة موجودة كحافلة فعلية في جدول الحافلات';
          }
        } else if (matchesSerialOnly) {
          category = 'serial_only';
          if (isApprovedTarget) {
            reason = `معتمد للمسح: القيمة (${expectedApprovedSerial}) تطابق الرقم المتسلسل في الملاحظات فقط دون أي سجل ارتباط/فك ارتباط فعلي بالحافلة`;
            defaultSelected.add(workerDoc.id);
          } else if (expectedApprovedSerial) {
            const failParts: string[] = [];
            if (existingPreviousNormalized !== expectedApprovedSerial) {
              failParts.push(`القيمة الحالية (${existingPreviousNormalized}) لا تساوي (${expectedApprovedSerial})`);
            }
            if (!serialMatchesFromNotesOnly.has(expectedApprovedSerial)) {
              failParts.push(`الرقم (${expectedApprovedSerial}) غير مطابق للرقم المتسلسل في الملاحظات`);
            }
            if (actualBusRecordReason) {
              failParts.push(actualBusRecordReason);
            }
            reason = `مستثنى من القائمة المعتمدة: ${failParts.join(' · ')}`;
          } else {
            reason = 'رقم متسلسل فقط — خارج قائمة الـ 11 المعتمدة حالياً (لا يُمس)';
          }
        } else {
          category = 'unknown';
          if (expectedApprovedSerial) {
            const failParts: string[] = [];
            if (existingPreviousNormalized !== expectedApprovedSerial) {
              failParts.push(`القيمة الحالية (${existingPreviousNormalized}) لا تساوي المتوقع (${expectedApprovedSerial}) وحدها`);
            }
            if (!serialMatchesFromNotesOnly.has(expectedApprovedSerial)) {
              failParts.push(`الرقم (${expectedApprovedSerial}) غير مطابق للرقم المتسلسل في الملاحظات`);
            }
            if (actualBusRecordReason) {
              failParts.push(actualBusRecordReason);
            }
            reason = `مستثنى من القائمة المعتمدة: ${failParts.join(' · ')}`;
          } else {
            reason = anyIsRealBus
              ? 'قيمة مختلطة تحتوي على حافلة فعلية وقيمة أخرى غير مطابقة لجدول الحافلات'
              : 'قيمة غير موجودة في جدول الحافلات ولا تطابق رقماً متسلسلاً في الملاحظات';
          }
        }

        rows.push({
          workerId: workerDoc.id,
          workerNumber,
          name,
          currentPreviousBuses: existingPreviousNormalized,
          noteNumbers,
          serialMatchesInNotes: Array.from(serialMatchesSet),
          hasRealBus: anyIsRealBus,
          category,
          isApprovedTarget,
          approvedExpectedSerial: expectedApprovedSerial,
          reason
        });
      }

      setCleanupAllWorkers(allWorkersList);
      setCleanupRows(rows);
      setCleanupSelectedIds(defaultSelected);
    } catch (error) {
      console.error('Error loading cleanup preview:', error);
      setShowCleanupModal(false);
      setShowResultModal({
        type: 'error',
        title: 'تعذر تحميل المعاينة',
        message: 'حدث خطأ أثناء قراءة بيانات العمال والحافلات لعرض معاينة التنظيف.'
      });
    } finally {
      setIsLoadingCleanup(false);
    }
  };

  const handleDownloadCleanupBackup = async () => {
    try {
      const XLSX = await import('xlsx');
      const exportRows = cleanupAllWorkers.map((w) => ({
        'رقم العامل': w.workerNumber || '',
        'الاسم': w.name || '',
        'قيمة previousBuses الحالية': w.previousBuses || '',
        'الملاحظات': w.notes || ''
      }));

      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.json_to_sheet(exportRows);
      XLSX.utils.book_append_sheet(wb, ws, 'النسخة الاحتياطية');

      const dateStr = normalizeArabicDigits(new Date().toISOString().split('T')[0]);
      const filename = `previous-buses-backup-${dateStr}.xlsx`;
      XLSX.writeFile(wb, filename);

      setCleanupBackupDownloaded(true);
      setCleanupBackupFilename(filename);
    } catch (error) {
      console.error('Error exporting previous buses backup:', error);
      setShowResultModal({
        type: 'error',
        title: 'فشل تنزيل النسخة الاحتياطية',
        message: 'حدث خطأ أثناء إنشاء ملف Excel للنسخة الاحتياطية.'
      });
    }
  };

  const handleToggleCleanupRow = (workerId: string, isApprovedTarget: boolean) => {
    if (!isApprovedTarget) return;
    setCleanupSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(workerId)) next.delete(workerId);
      else next.add(workerId);
      return next;
    });
  };

  const executeApprovedCleanup = async () => {
    if (!cleanupBackupDownloaded || cleanupSelectedIds.size === 0 || isExecutingCleanup) return;
    setIsExecutingCleanup(true);
    setCleanupUndoMessage(null);

    try {
      const [workersSnap, busesSnap] = await Promise.all([
        getDocs(collection(db, 'workers')),
        getDocs(collection(db, 'buses'))
      ]);

      const busIdToOpNumber = new Map<string, string>();
      busesSnap.docs.forEach((bDoc) => {
        const op = normalizeArabicDigits((bDoc.data().operationalNumber || '').toString()).trim();
        if (op) busIdToOpNumber.set(bDoc.id, op);
      });

      let totalWithPreviousBusesBefore = 0;
      const batch = writeBatch(db);
      const undoItems: Array<{
        workerId: string;
        workerNumber: string;
        name: string;
        previousBuses: string;
        previousFleetSerialNumber: string;
      }> = [];
      const skipped: Array<{
        workerNumber: string;
        name: string;
        currentPreviousBuses: string;
        expectedSerial: string;
        reason: string;
      }> = [];

      const nowIso = new Date().toISOString();

      const sortedWorkerDocs = [...workersSnap.docs].sort((a, b) => {
        const numA = parseInt(normalizeArabicDigits((a.data().workerNumber || '').toString()), 10);
        const numB = parseInt(normalizeArabicDigits((b.data().workerNumber || '').toString()), 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return (a.data().workerNumber || '').toString().localeCompare((b.data().workerNumber || '').toString());
      });

      for (const workerDoc of sortedWorkerDocs) {
        const data = workerDoc.data();
        const workerNumber = normalizeArabicDigits((data.workerNumber || '').toString()).trim();
        const name = (data.name || 'بدون اسم').toString().trim();
        const notes = (data.notes || '').toString();
        const rawPrev = (data.previousBuses || '').toString().trim();
        const normalizedPrev = normalizeArabicDigits(rawPrev).trim();

        if (normalizedPrev) {
          totalWithPreviousBusesBefore++;
        }

        const expectedSerial = APPROVED_CLEANUP_SERIALS[workerNumber];
        if (!expectedSerial) continue;

        // Manual allowlist verification (intentionally bypasses "exists in buses" check per admin override):
        // 1) current previousBuses == expectedSerial (alone, no other numbers)
        // 2) serial in notes == expectedSerial
        // 3) NO actual assignment/unassignment record with that bus in worker's data
        const serialsInNotes = extractSerialsFromWorkerNotes(notes);
        const matchesExactValue = normalizedPrev === expectedSerial;
        const existsAsSerialInNotes = serialsInNotes.has(expectedSerial);
        const actualBusRecordReason = detectActualBusRecordOnWorker(data, expectedSerial, busIdToOpNumber);

        if (!matchesExactValue || !existsAsSerialInNotes || actualBusRecordReason) {
          const failReasons: string[] = [];
          if (!matchesExactValue) {
            failReasons.push(`القيمة الحالية (${normalizedPrev || 'فارغ'}) لا تساوي المتوقع (${expectedSerial}) وحدها`);
          }
          if (!existsAsSerialInNotes) {
            failReasons.push(`الرقم (${expectedSerial}) غير مطابق للرقم المتسلسل المكتوب في الملاحظة`);
          }
          if (actualBusRecordReason) {
            failReasons.push(actualBusRecordReason);
          }
          skipped.push({
            workerNumber,
            name,
            currentPreviousBuses: normalizedPrev || 'فارغ',
            expectedSerial,
            reason: failReasons.join(' · ')
          });
          continue;
        }

        if (!cleanupSelectedIds.has(workerDoc.id)) continue;

        // Transfer serial to fleetSerialNumber and clear ONLY previousBuses in a single batch (notes untouched)
        batch.update(doc(db, 'workers', workerDoc.id), {
          fleetSerialNumber: expectedSerial,
          previousBuses: '',
          updatedAt: nowIso
        });

        undoItems.push({
          workerId: workerDoc.id,
          workerNumber,
          name,
          previousBuses: rawPrev,
          previousFleetSerialNumber: (data.fleetSerialNumber || '').toString()
        });
      }

      if (undoItems.length > 0) {
        await batch.commit();

        const actorEmail = auth.currentUser?.email || 'admin';
        const remainingCount = Math.max(0, totalWithPreviousBusesBefore - undoItems.length);
        try {
          await setDoc(
            doc(db, 'settings', 'app'),
            {
              cleanupActivityLogs: arrayUnion({
                action: 'cleanup_previous_buses_group_a',
                actorEmail,
                executedAt: nowIso,
                wipedCount: undoItems.length,
                remainingCount,
                skippedCount: skipped.length,
                workerNumbers: undoItems.map((u) => u.workerNumber)
              })
            },
            { merge: true }
          );
        } catch (logErr) {
          console.warn('Could not write cleanup activity log:', logErr);
        }

        setCleanupUndoState({
          items: undoItems,
          expiresAt: Date.now() + 5 * 60 * 1000
        });
        setCleanupResult({
          wipedCount: undoItems.length,
          remainingCount,
          skipped
        });
        void queryClient.invalidateQueries();
        await openCleanupModal(true);
      } else {
        setCleanupResult({
          wipedCount: 0,
          remainingCount: totalWithPreviousBusesBefore,
          skipped
        });
      }
    } catch (error) {
      console.error('Error executing approved cleanup:', error);
      setShowResultModal({
        type: 'error',
        title: 'فشل تنفيذ التنظيف',
        message: 'حدث خطأ أثناء تنفيذ المسح في قاعدة البيانات. لم يتم تعديل السجلات.'
      });
    } finally {
      setIsExecutingCleanup(false);
    }
  };

  const handleUndoApprovedCleanup = async () => {
    if (!cleanupUndoState || Date.now() > cleanupUndoState.expiresAt || isUndoingCleanup) return;
    setIsUndoingCleanup(true);

    try {
      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();

      for (const item of cleanupUndoState.items) {
        batch.update(doc(db, 'workers', item.workerId), {
          previousBuses: item.previousBuses,
          fleetSerialNumber: item.previousFleetSerialNumber,
          updatedAt: nowIso
        });
      }

      await batch.commit();

      try {
        await setDoc(
          doc(db, 'settings', 'app'),
          {
            cleanupActivityLogs: arrayUnion({
              action: 'undo_cleanup_previous_buses_group_a',
              actorEmail: auth.currentUser?.email || 'admin',
              executedAt: nowIso,
              restoredCount: cleanupUndoState.items.length,
              workerNumbers: cleanupUndoState.items.map((u) => u.workerNumber)
            })
          },
          { merge: true }
        );
      } catch (logErr) {
        console.warn('Could not write undo activity log:', logErr);
      }

      const restoredCount = cleanupUndoState.items.length;
      setCleanupUndoState(null);
      setCleanupResult(null);
      setCleanupUndoMessage(`تم التراجع بنجاح واستعادة previousBuses لـ ${restoredCount} عمال.`);
      void queryClient.invalidateQueries();
      if (showCleanupModal) {
        await openCleanupModal(true);
      }
    } catch (error) {
      console.error('Error undoing cleanup:', error);
      setShowResultModal({
        type: 'error',
        title: 'فشل التراجع',
        message: 'تعذر استعادة القيم السابقة. يمكنك الاستعادة من ملف النسخة الاحتياطية Excel.'
      });
    } finally {
      setIsUndoingCleanup(false);
    }
  };

  const handleCopyCleanupReport = async () => {
    const header = '| رقم العامل | الاسم | القيمة الحالية في previousBuses | الأرقام الموجودة في الملاحظات | تطابق رقماً متسلسلاً؟ | حافلة فعلية؟ | التصنيف |\n|---|---|---|---|---|---|---|';
    const lines = cleanupRows.map((r) => {
      const catLabel = r.category === 'serial_only' ? '(أ) رقم متسلسل فقط' : r.category === 'real_bus' ? '(ب) حافلة فعلية' : '(ج) غير محدد';
      const notesNums = r.noteNumbers.length > 0 ? r.noteNumbers.join(', ') : '—';
      const isSerial = r.serialMatchesInNotes.length > 0 && r.currentPreviousBuses.split(/[\s,،\-]+/).some((t) => r.serialMatchesInNotes.includes(t)) ? 'نعم' : 'لا';
      const isBus = r.hasRealBus ? 'نعم' : 'لا';
      return `| ${r.workerNumber || '—'} | ${r.name} | ${r.currentPreviousBuses} | ${notesNums} | ${isSerial} | ${isBus} | ${catLabel} |`;
    });
    const text = [header, ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCleanupCopiedReport(true);
      setTimeout(() => setCleanupCopiedReport(false), 2500);
    } catch {
      // ignore clipboard denial
    }
  };

  const loadAdminData = React.useCallback(async () => {
    try {
      const [userData, settingsSnap] = await Promise.all([
        fetchUsersList(),
        getDoc(doc(db, 'settings', 'app'))
      ]);
      setUsers(userData);
      if (settingsSnap.exists()) {
        const settingsData = settingsSnap.data();
        if (settingsData?.logoURL) {
          setAppLogo(settingsData.logoURL);
        }
        setVisaReminderDays(String(normalizeReminderDays(settingsData?.reminderDays)));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleSaveReminderDays = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Math.floor(Number(visaReminderDays));
    if (!Number.isFinite(numericVal) || numericVal < 1 || numericVal > 90) {
      setReminderDaysNotice({ type: 'error', text: 'يرجى إدخال عدد أيام صحيح بين 1 و 90.' });
      return;
    }

    setIsSavingReminderDays(true);
    setReminderDaysNotice(null);
    try {
      await setDoc(doc(db, 'settings', 'app'), {
        reminderDays: numericVal,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      setVisaReminderDays(String(numericVal));
      setReminderDaysNotice({
        type: 'success',
        text: `تم حفظ مهلة التنبيه (${numericVal} ${numericVal === 1 ? 'يوم' : 'أيام'}) بنجاح.`
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/app');
      setReminderDaysNotice({ type: 'error', text: 'تعذّر حفظ الإعداد، يرجى المحاولة مرة أخرى.' });
    } finally {
      setIsSavingReminderDays(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) { // 1MB limit for base64 storage in firestore
      alert('حجم الصورة كبير جداً. يرجى اختيار صورة أقل من 1 ميجابايت.');
      return;
    }

    setIsUpdatingLogo(true);
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        try {
          await setDoc(doc(db, 'settings', 'app'), { 
            logoURL: base64String,
            updatedAt: new Date().toISOString()
          }, { merge: true });
          setAppLogo(base64String);
          await refreshLogo();
          setIsUpdatingLogo(false);
          alert('تم تحديث شعار التطبيق بنجاح');
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, 'settings/app');
        }
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error('Logo upload error:', error);
      setIsUpdatingLogo(false);
      alert('حدث خطأ أثناء رفع الشعار');
    }
  };

  const handleApprove = async (uid: string, initialRole: UserRole = 'readonly') => {
    try {
      const updates: any = { approved: true, role: initialRole };
      if (initialRole === 'readonly') {
        updates.canSubmitDriverResponses = false;
      } else if (['admin', 'supervisor', 'operator', 'inspector', 'bus_supervisor'].includes(initialRole)) {
        updates.canSubmitDriverResponses = true;
      }
      await updateDoc(doc(db, 'users', uid), updates);
      setUsers(prev => prev.map(u => (u.uid === uid ? { ...u, ...updates } : u)));
      void queryClient.invalidateQueries();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleChangeRole = async (uid: string, newRole: UserRole) => {
    try {
      const updates: any = { role: newRole, approved: true };
      if (newRole === 'readonly') {
        updates.canSubmitDriverResponses = false;
      } else if (['admin', 'supervisor', 'operator', 'inspector', 'bus_supervisor'].includes(newRole)) {
        updates.canSubmitDriverResponses = true;
      }
      await updateDoc(doc(db, 'users', uid), updates);
      setUsers(prev => prev.map(u => (u.uid === uid ? { ...u, ...updates } : u)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleToggleResponsePermission = async (uid: string, currentVal?: boolean) => {
    try {
      const nextVal = !currentVal;
      await updateDoc(doc(db, 'users', uid), {
        canSubmitDriverResponses: nextVal
      });
      setUsers(prev => prev.map(u => (u.uid === uid ? { ...u, canSubmitDriverResponses: nextVal } : u)));
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleDeactivate = async (uid: string) => {
    if (window.confirm('هل أنت متأكد من إلغاء تفعيل هذا المستخدم؟')) {
      try {
        await updateDoc(doc(db, 'users', uid), { approved: false });
        setUsers(prev => prev.map(u => (u.uid === uid ? { ...u, approved: false } : u)));
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
      }
    }
  };

  const handleDelete = async () => {
    if (!userToDelete) return;

    if (userToDelete.uid === auth.currentUser?.uid) {
        alert('لا يمكنك حذف حسابك الخاص من لوحة التحكم.');
        setUserToDelete(null);
        return;
    }

    try {
      await deleteDoc(doc(db, 'users', userToDelete.uid));
      setUsers(prev => prev.filter(u => u.uid !== userToDelete.uid));
      alert('تم حذف المستخدم بنجاح.');
      setUserToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${userToDelete.uid}`);
    }
  };

  const getSortedAndFilteredUsers = (userList: AppUser[]) => {
    return [...userList]
      .filter(u => 
        u.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) || 
        u.email?.toLowerCase().includes(searchQuery.toLowerCase())
      )
      .sort((a, b) => {
        const valA = (a[sortField] || '').toString().toLowerCase();
        const valB = (b[sortField] || '').toString().toLowerCase();
        
        if (sortOrder === 'asc') {
          return valA > valB ? 1 : -1;
        } else {
          return valA < valB ? 1 : -1;
        }
      });
  };

  const pendingUsers = getSortedAndFilteredUsers(users.filter(u => !u.approved));
  const activeUsers = getSortedAndFilteredUsers(users.filter(u => u.approved));

  const ADMIN_EMAILS = ['ahmad.abduljalil.sy@gmail.com', 'ahmad.abduljalilmunawwara@gmail.com'];

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };


  return (
    <div className="space-y-8 pb-20">
      {/* Admin Header Section */}
      <div className="bg-surface p-8 rounded-[40px] border border-border shadow-sm flex flex-col md:flex-row items-center justify-between relative overflow-hidden group gap-6">
        <div className="flex items-center gap-6 relative z-10 text-right">
          <div className="w-20 h-20 bg-primary/10 rounded-[28px] flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform duration-500">
             <Users className="w-10 h-10 text-primary" />
          </div>
          <div>
            <h2 className="text-3xl font-black text-text-main leading-none">
              مركز إدارة الكوادر
            </h2>
            <p className="text-text-muted font-bold mt-3 flex items-center gap-2">
              <Shield className="w-4 h-4 text-accent" />
              منصة التحكم المركزية في الهويات والصلاحيات التشغيلية
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-4 relative z-10">
           {/* Logo Management Section Small */}
           <div className="flex items-center gap-3 bg-white px-4 py-2.5 rounded-2xl border border-border shadow-sm group/logo transition-all hover:border-primary/30">
              <div className="relative w-10 h-10 bg-gray-50 rounded-xl flex items-center justify-center p-1 overflow-hidden border border-border">
                <img src={appLogo} alt="Logo" className="w-full h-full object-contain" />
                {isUpdatingLogo && (
                  <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
                    <RefreshCw className="w-4 h-4 text-primary animate-spin" />
                  </div>
                )}
              </div>
              <label className="flex flex-col text-right cursor-pointer">
                <span className="text-[10px] font-black text-text-main">شعار المؤسسة</span>
                <span className="text-[9px] font-bold text-primary group-hover:underline flex items-center gap-1">
                  تحديث الهوية <UploadCloud className="w-3 h-3" />
                </span>
                <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} disabled={isUpdatingLogo} />
              </label>
           </div>
        </div>

        <div className="absolute top-0 left-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl -translate-x-1/2 -translate-y-1/2 opacity-50" />
      </div>

      {/* Exit & Re-entry Visa Reminder Setting */}
      <div className="bg-surface p-6 rounded-3xl border border-border shadow-sm text-right" dir="rtl">
        <form onSubmit={handleSaveReminderDays} className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-text-main">
                إعدادات تنبيه تأشيرة الخروج والعودة
              </h3>
              <p className="text-xs text-text-muted font-bold mt-1">
                عدد الأيام قبل تاريخ انتهاء التأشيرة لبدء عرض التنبيه والشارة في النظام (الافتراضي: <span dir="ltr" className="font-mono">5</span> أيام).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label htmlFor="visa-reminder-days-input" className="text-xs font-black text-text-main">
              تنبيه قبل الانتهاء بـ
            </label>
            <input
              id="visa-reminder-days-input"
              type="number"
              min={1}
              max={90}
              dir="ltr"
              value={visaReminderDays}
              onChange={(e) => {
                setVisaReminderDays(e.target.value);
                if (reminderDaysNotice) setReminderDaysNotice(null);
              }}
              className="w-24 px-3 py-2 bg-background border border-border focus:border-primary rounded-xl outline-none text-sm font-mono font-black text-center text-text-main"
            />
            <span className="text-xs font-bold text-text-muted">أيام</span>
            <button
              type="submit"
              disabled={isSavingReminderDays}
              className="px-4 py-2 bg-primary hover:bg-primary/90 text-white rounded-xl text-xs font-black transition-all shadow-xs disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
            >
              {isSavingReminderDays ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>حفظ الإعداد</span>
            </button>
          </div>
        </form>

        {reminderDaysNotice && (
          <div
            className={`mt-3 px-3.5 py-2 rounded-xl text-xs font-bold border ${
              reminderDaysNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
            }`}
          >
            {reminderDaysNotice.text}
          </div>
        )}
      </div>

      {/* Comprehensive Backup & Restore Center */}
      <div className="bg-surface p-8 rounded-[40px] border border-border shadow-sm relative overflow-hidden group">
         <div className="relative z-10 text-right space-y-6">
           <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-border/60">
             <div className="flex items-center gap-4">
               <div className="w-14 h-14 bg-emerald-50 border border-emerald-100 rounded-[22px] flex items-center justify-center shadow-inner text-emerald-600">
                 <Database className="w-7 h-7" />
               </div>
               <div>
                 <h3 className="text-xl font-black text-text-main flex items-center gap-2">
                   مركز النسخ الاحتياطي واستعادة البيانات الشامل
                 </h3>
                 <p className="text-xs text-text-muted mt-1.5 font-bold leading-relaxed max-w-2xl">
                   يمكنك هنا تصدير كامل بيانات المنصة (الأسطول، سجل الكوادر والمتابعة، مسيرات الرواتب، المستخدمين) في ملف Excel واحد ذي شيتات متعددة، أو استيرادها لاستعادة النظام وحفظ التغييرات.
                 </p>
               </div>
             </div>
           </div>

           <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
             {/* Export Section */}
             <div className="bg-white p-6 rounded-3xl border border-border/80 hover:border-emerald-200 hover:shadow-md transition-all flex flex-col justify-between gap-6">
               <div className="space-y-2">
                 <div className="flex items-center gap-2.5">
                   <div className="w-8 h-8 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center">
                     <Download className="w-4 h-4" />
                   </div>
                   <h4 className="text-sm font-black text-text-main">تصدير نسخة احتياطية شاملة</h4>
                 </div>
                 <p className="text-[11px] text-text-muted font-bold leading-relaxed">
                   يقوم بإنشاء وتنزيل ملف Excel (.xlsx) موحد يحتوي على:
                 </p>
                 <ul className="text-[10px] text-text-muted/90 font-bold space-y-1 pr-4 list-disc">
                   <li>شيت أسطول حافلات الشركة (البيانات والحالة الفنية والمواقع)</li>
                   <li>شيت سجل الكوادر والعمال (بيانات الهوية ومكان العمل والحافلات)</li>
                   <li>شيت مسيرات الرواتب للشهر وساعات العمل والرواتب الإجمالية</li>
                   <li>شيت مستخدمي النظام وصلاحياتهم المسجلة</li>
                 </ul>
               </div>

               <button 
                 onClick={handleExportBackup}
                 disabled={isExporting}
                 className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 px-5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-100 active:scale-[0.98] cursor-pointer disabled:opacity-50"
               >
                 {isExporting ? (
                   <>
                     <RefreshCw className="w-4 h-4 animate-spin" /> جاري تجميع وتصدير البيانات...
                   </>
                 ) : (
                   <>
                     <FileSpreadsheet className="w-4 h-4" /> تصدير كامل البيانات إلى ملف Excel
                   </>
                 )}
               </button>
             </div>

             {/* Import Section */}
             <div className="bg-white p-6 rounded-3xl border border-border/80 hover:border-indigo-200 hover:shadow-md transition-all flex flex-col justify-between gap-6">
               <div className="space-y-2">
                 <div className="flex items-center gap-2.5">
                   <div className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center">
                     <Upload className="w-4 h-4" />
                   </div>
                   <h4 className="text-sm font-black text-text-main">استيراد واستعادة البيانات</h4>
                 </div>
                 <p className="text-[11px] text-text-muted font-bold leading-relaxed">
                   ارفع ملف Excel متوافق (تم تصديره سابقاً من هذا النظام) لتحديث أو استعادة كافة الجداول في قاعدة البيانات السحابية دفعة واحدة بشكل آمن وسلس.
                 </p>
                 <div className="bg-amber-50 border border-amber-100 text-amber-800 p-3 rounded-xl flex items-start gap-2">
                   <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                   <span className="text-[10px] font-black leading-relaxed">
                     تنبيه: الاستعادة تعتمد على المعرف الفريد للمستندات لعدم التكرار وتحديث السجلات المطابقة بنجاح.
                   </span>
                 </div>
               </div>

               <div className="relative">
                 <input 
                   type="file" 
                   id="excel-import-file" 
                   className="hidden" 
                   accept=".xlsx, .xls" 
                   onChange={handleImportBackup} 
                   disabled={isImporting} 
                 />
                 <label 
                   htmlFor="excel-import-file"
                   className={`w-full bg-indigo-600 hover:bg-indigo-700 text-white py-4 px-5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-100 active:scale-[0.98] cursor-pointer ${isImporting ? 'opacity-50 pointer-events-none' : ''}`}
                 >
                   {isImporting ? (
                     <>
                       <RefreshCw className="w-4 h-4 animate-spin" /> جاري الاستعادة: {importProgress || 'يرجى الانتظار...'}
                     </>
                   ) : (
                     <>
                       <Upload className="w-4 h-4" /> رفع ملف Excel واستعادة البيانات الآن
                     </>
                   )}
                 </label>
               </div>
             </div>
           </div>
         </div>
         <div className="absolute inset-0 pointer-events-none opacity-[0.015] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:12px_12px]" />
      </div>

      {/* Maintenance & Data Synchronization Card */}
      <div className="bg-surface p-6 rounded-[32px] border border-border shadow-sm relative overflow-hidden group">
         <div className="flex flex-col md:flex-row items-center justify-between gap-6 relative z-10 text-right">
           <div className="flex items-center gap-4">
             <div className="w-12 h-12 bg-indigo-50 border border-indigo-100 rounded-2xl flex items-center justify-center shadow-inner text-indigo-600 flex-shrink-0">
               <RefreshCw className={`w-6 h-6 ${isSyncing ? 'animate-spin' : ''}`} />
             </div>
             <div>
               <h3 className="text-base font-black text-text-main flex items-center gap-2">
                 مزامنة وإصلاح بيانات الحافلات السابقة
               </h3>
               <p className="text-xs text-text-muted mt-1 font-bold leading-relaxed max-w-2xl">
                 يقوم هذا الفحص بقراءة حقل الملاحظات لكل عامل واستخراج أرقام الحافلات السابقة المسجلة فيه تلقائياً، ثم تحديث قائمة "الحافلات السابقة" لكل عامل لضمان استرجاع ومزامنة كافة التعديلات وعمليات فك الارتباط السابقة.
               </p>
               {syncStatus && (
                 <div className="mt-2 text-xs font-black text-indigo-700 bg-indigo-50/50 px-3 py-1.5 rounded-lg border border-indigo-100 inline-block">
                   {syncStatus}
                 </div>
               )}
             </div>
           </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-shrink-0 w-full md:w-auto">
              <button 
                onClick={() => openCleanupModal(false)}
                disabled={isSyncing || isPreviewingSync || isLoadingCleanup}
                className="bg-amber-600 text-white px-5 py-3.5 min-h-[44px] rounded-2xl font-black text-xs hover:bg-amber-700 transition-all flex items-center gap-2 shadow-lg shadow-amber-100 disabled:opacity-50 justify-center cursor-pointer active:scale-[0.98]"
              >
                <AlertTriangle className="w-4 h-4" /> تنظيف الحافلات السابقة
              </button>
              <button 
                onClick={previewSyncPreviousBuses}
                disabled={isSyncing || isPreviewingSync}
                className="bg-indigo-600 text-white px-5 py-3.5 min-h-[44px] rounded-2xl font-black text-xs hover:bg-indigo-700 transition-all flex items-center gap-2 shadow-lg shadow-indigo-100 disabled:opacity-50 justify-center cursor-pointer active:scale-[0.98]"
              >
                <Settings className="w-4 h-4" /> تحديث الحافلات السابقة من الملاحظات (معاينة)
              </button>
            </div>
          </div>
          {cleanupUndoState && cleanupUndoSecondsLeft > 0 && (
            <div className="mt-4 pt-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 relative z-10">
              <span className="text-xs font-black text-emerald-800">
                تم مسح {cleanupUndoState.items.length} قيمة من الحافلات السابقة — زر التراجع متاح لمدة {formatCountdownMMSS(cleanupUndoSecondsLeft)}
              </span>
              <button
                type="button"
                onClick={handleUndoApprovedCleanup}
                disabled={isUndoingCleanup}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isUndoingCleanup ? 'جارٍ التراجع...' : `تراجع (${formatCountdownMMSS(cleanupUndoSecondsLeft)})`}</span>
              </button>
            </div>
          )}
         <div className="absolute inset-0 pointer-events-none opacity-[0.015] bg-[radial-gradient(#000_1px,transparent_1px)] [background-size:12px_12px]" />
      </div>

      {/* Control Bar: Search & Sorting */}
      <div className="bg-surface p-4 rounded-3xl border border-border shadow-sm flex flex-col lg:flex-row gap-4 sticky top-4 z-50 backdrop-blur-md bg-white/95">
        <div className="relative flex-1">
          <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-text-muted w-5 h-5" />
          <input 
            type="text"
            placeholder="بحث بالاسم أو البريد الإلكتروني..."
            className="w-full pr-12 pl-4 py-3 bg-background border border-border rounded-2xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-inner"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-3 overflow-x-auto pb-1 lg:pb-0 scrollbar-hide">
          <div className="flex bg-background p-1.5 rounded-2xl border border-border/50 gap-1 flex-shrink-0">
             <button 
               onClick={() => setViewMode('all')}
               className={`px-4 py-2 rounded-xl text-[11px] font-black transition-all ${viewMode === 'all' ? 'bg-primary text-white shadow-md' : 'text-text-muted hover:bg-gray-100'}`}
             >الكل</button>
             <button 
               onClick={() => setViewMode('active')}
               className={`px-4 py-2 rounded-xl text-[11px] font-black transition-all ${viewMode === 'active' ? 'bg-emerald-500 text-white shadow-md' : 'text-text-muted hover:bg-gray-100'}`}
             >النشطين</button>
             <button 
               onClick={() => setViewMode('pending')}
               className={`px-4 py-2 rounded-xl text-[11px] font-black transition-all ${viewMode === 'pending' ? 'bg-amber-500 text-white shadow-md' : 'text-text-muted hover:bg-gray-100'}`}
             >المعلقين</button>
          </div>

          <div className="h-8 w-[1px] bg-border mx-1 flex-shrink-0" />

          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-[10px] font-black text-text-muted uppercase ml-2 flex items-center gap-1">
              <ArrowUpDown className="w-3 h-3" /> ترتيب حسب:
            </span>
            <div className="flex gap-1.5">
              {(['displayName', 'email', 'role'] as SortField[]).map(field => (
                <button 
                  key={field}
                  onClick={() => toggleSort(field)}
                  className={`
                    px-3 py-2 rounded-xl text-[11px] font-black border transition-all flex items-center gap-1.5
                    ${sortField === field 
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700' 
                      : 'bg-white border-border text-text-muted hover:border-gray-300'}
                  `}
                >
                  {field === 'displayName' ? 'الاسم' : field === 'email' ? 'البريد' : 'الصلاحية'}
                  {sortField === field && (
                    sortOrder === 'asc' ? <SortAsc className="w-3 h-3" /> : <SortDesc className="w-3 h-3" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-12">
        {/* Pending Users Section */}
        {(viewMode === 'all' || viewMode === 'pending') && (
          <section className="space-y-6">
            <div className="flex items-center justify-between px-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-50 rounded-2xl flex items-center justify-center border border-amber-100">
                  <Clock className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                   <h3 className="text-xl font-black text-text-main flex items-center gap-2">
                     طلبات الانضمام الجديدة
                     <span className="bg-amber-100 text-amber-700 px-2.5 py-0.5 rounded-lg text-xs border border-amber-200">{pendingUsers.length}</span>
                   </h3>
                   <p className="text-[11px] font-bold text-text-muted">مستخدمين بانتظار مراجعة وتفعيل الحساب من قبل الإدارة</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {pendingUsers.map(user => (
                <UserCard 
                  key={user.uid} 
                  user={user} 
                  isPending={true} 
                  onApprove={handleApprove}
                  onChangeRole={handleChangeRole}
                  onToggleResponsePermission={handleToggleResponsePermission}
                  onDeactivate={handleDeactivate}
                  onDelete={setUserToDelete}
                  adminEmails={ADMIN_EMAILS}
                />
              ))}
              {pendingUsers.length === 0 && (
                <div className="col-span-full py-16 text-center bg-gray-50/50 rounded-[40px] border-2 border-dashed border-gray-200 flex flex-col items-center gap-3">
                   <UserPlus className="w-10 h-10 text-gray-300" />
                   <p className="text-gray-400 font-bold">لا يوجد طلبات انضمام تتوافق مع البحث</p>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Active Users Section */}
        {(viewMode === 'all' || viewMode === 'active') && (
          <section className="space-y-6">
            <div className="flex items-center justify-between px-2 border-t border-border pt-12">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-emerald-50 rounded-2xl flex items-center justify-center border border-emerald-100">
                  <UserCheck className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                   <h3 className="text-xl font-black text-text-main flex items-center gap-2">
                     قائمة الكادر النشطة
                     <span className="bg-emerald-100 text-emerald-700 px-2.5 py-0.5 rounded-lg text-xs border border-emerald-200">{activeUsers.length}</span>
                   </h3>
                   <p className="text-[11px] font-bold text-text-muted">المستخدمين المصرح لهم بالدخول واستخدام ميزات النظام كاملة</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {activeUsers.map(user => (
                <UserCard 
                  key={user.uid} 
                  user={user} 
                  isPending={false} 
                  onApprove={handleApprove}
                  onChangeRole={handleChangeRole}
                  onToggleResponsePermission={handleToggleResponsePermission}
                  onDeactivate={handleDeactivate}
                  onDelete={setUserToDelete}
                  adminEmails={ADMIN_EMAILS}
                />
              ))}
              {activeUsers.length === 0 && (
                <div className="col-span-full py-16 text-center bg-gray-50/50 rounded-[40px] border-2 border-dashed border-gray-200 flex flex-col items-center gap-3">
                   <Users className="w-10 h-10 text-gray-300" />
                   <p className="text-gray-400 font-bold">لا يوجد مستخدمين نشطين يتوافقون مع البحث</p>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-surface p-8 rounded-[40px] shadow-2xl border border-border max-w-md w-full text-center relative overflow-hidden"
            dir="rtl"
          >
            <div className="w-20 h-20 bg-red-50 text-red-600 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-inner border border-red-100">
               <Trash2 className="w-10 h-10" />
            </div>
            <h3 className="text-2xl font-black text-text-main mb-3">حذف المستخدم؟</h3>
            <p className="text-text-muted font-bold text-base leading-relaxed mb-8">
              هل أنت متأكد من حذف <span className="text-red-600">"{userToDelete.name}"</span>؟ 
              <br />
              هذا الإجراء سيقوم بإلغاء صلاحيات الدخول نهائياً ولا يمكن التراجع عنه.
            </p>
            
            <div className="flex flex-col gap-3">
              <button 
                onClick={handleDelete}
                className="w-full bg-red-600 text-white py-4 rounded-2xl font-black text-sm hover:bg-red-700 transition-all shadow-lg shadow-red-200 active:scale-95"
              >
                تأكيد الحذف النهائي
              </button>
              <button 
                onClick={() => setUserToDelete(null)}
                className="w-full bg-slate-50 text-text-main py-4 rounded-2xl font-black text-sm hover:bg-slate-100 transition-all border border-border active:scale-95"
              >
                إلغاء
              </button>
            </div>

            {/* Decorative background circle */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-red-500/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          </motion.div>
        </div>
      )}

      {/* Sync Preview & Confirmation Modal */}
      {showSyncConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-surface p-6 sm:p-7 rounded-3xl shadow-2xl border border-border max-w-2xl w-full max-h-[85vh] flex flex-col relative overflow-hidden"
            dir="rtl"
          >
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-border shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center border border-indigo-100 shrink-0">
                  <RefreshCw className={`w-5 h-5 ${isPreviewingSync ? 'animate-spin' : ''}`} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-text-main">معاينة تحديث الحافلات السابقة من الملاحظات</h3>
                  <p className="text-xs font-bold text-text-muted">
                    معاينة فقط: لن يُحفظ أي تعديل في قاعدة البيانات حتى تضغط «تأكيد»
                  </p>
                </div>
              </div>
            </div>

            <div className="py-4 overflow-y-auto flex-1 space-y-3">
              {isPreviewingSync ? (
                <div className="py-10 text-center space-y-2">
                  <RefreshCw className="w-7 h-7 animate-spin text-indigo-600 mx-auto" />
                  <p className="text-sm font-bold text-text-muted">
                    جاري فحص الملاحظات ومطابقة الأرقام مع جدول الحافلات الفعلي...
                  </p>
                </div>
              ) : syncPreviewItems.length === 0 ? (
                <div className="py-8 px-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-center space-y-1.5">
                  <CheckCircle className="w-8 h-8 text-emerald-600 mx-auto" />
                  <p className="text-sm font-black text-emerald-900">
                    لا توجد إضافات جديدة مطلوبة
                  </p>
                  <p className="text-xs font-bold text-emerald-700">
                    تم فحص {syncPreviewTotalScanned} عامل؛ جميع أرقام الحافلات الفعلية المذكورة في الملاحظات مضافة بالفعل أو لا توجد أرقام حافلات صالحة.
                  </p>
                </div>
              ) : (
                <>
                  <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs font-bold text-indigo-900">
                    تم فحص {syncPreviewTotalScanned} عامل: سيتم تحديث <span className="font-black">{syncPreviewItems.length}</span> سجل بأرقام حافلات مطابقة لجدول الحافلات فقط (مع استثناء الأرقام المتسلسلة، الجوال، الإقامة، واللوحات).
                  </div>
                  <div className="border border-border rounded-2xl overflow-hidden">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-background text-text-muted font-black border-b border-border">
                        <tr>
                          <th className="p-3">العامل</th>
                          <th className="p-3">القيمة الحالية</th>
                          <th className="p-3">حافلات مستخرجة</th>
                          <th className="p-3">القيمة بعد التحديث</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {syncPreviewItems.map((item) => (
                          <tr key={item.workerId} className="hover:bg-background/50">
                            <td className="p-3">
                              <div className="font-black text-text-main">{item.name}</div>
                              <div className="text-xs text-text-muted font-mono">#{item.workerNumber || '—'}</div>
                            </td>
                            <td className="p-3 font-mono text-text-muted">
                              {item.currentPreviousBuses || 'فارغ'}
                            </td>
                            <td className="p-3 font-mono font-bold text-indigo-700">
                              {item.extractedBuses.join(' - ')}
                            </td>
                            <td className="p-3 font-mono font-black text-emerald-700">
                              {item.newPreviousBuses}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 pt-4 border-t border-border shrink-0">
              {!isPreviewingSync && syncPreviewItems.length > 0 && (
                <button 
                  type="button"
                  onClick={executeSyncPreviousBuses}
                  className="flex-1 bg-indigo-600 text-white py-3 rounded-xl font-black text-sm hover:bg-indigo-700 transition-all shadow-md cursor-pointer"
                >
                  تأكيد وحفظ التغييرات ({syncPreviewItems.length})
                </button>
              )}
              <button 
                type="button"
                onClick={() => setShowSyncConfirm(false)}
                className={`${syncPreviewItems.length > 0 && !isPreviewingSync ? 'px-6' : 'w-full'} bg-background text-text-main py-3 rounded-xl font-black text-sm hover:bg-slate-100 transition-all border border-border cursor-pointer`}
              >
                {syncPreviewItems.length > 0 && !isPreviewingSync ? 'إلغاء' : 'إغلاق'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Previous Buses Cleanup Preview Modal (Step 2 & Step 4 — Read-only Preview Phase) */}
      {showCleanupModal && (() => {
        const countAll = cleanupRows.length;
        const countA = cleanupRows.filter((r) => r.category === 'serial_only').length;
        const countB = cleanupRows.filter((r) => r.category === 'real_bus').length;
        const countC = cleanupRows.filter((r) => r.category === 'unknown').length;

        const filteredCleanupRows = cleanupFilter === 'all'
          ? cleanupRows
          : cleanupRows.filter((r) => r.category === cleanupFilter);

        const selectedCount = cleanupSelectedIds.size;
        const unchangedCount = Math.max(0, countAll - selectedCount);

        return (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-2 sm:p-4 bg-background/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-surface w-full max-w-5xl max-h-[92vh] rounded-3xl shadow-2xl border border-border flex flex-col overflow-hidden"
              dir="rtl"
            >
              {/* Header */}
              <div className="px-5 py-4 sm:px-6 border-b border-border flex items-start justify-between gap-3 shrink-0 bg-surface">
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-text-main">
                    تنظيف الحافلات السابقة
                  </h3>
                  <p className="text-xs sm:text-sm font-bold text-text-muted mt-0.5">
                    معاينة فقط: لا يُحفظ شيء قبل التأكيد
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCleanupModal(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-text-muted hover:bg-background transition-colors cursor-pointer"
                  aria-label="إغلاق"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {/* Stepper Bar: نسخة احتياطية ← معاينة ← تأكيد */}
              <div className="px-5 py-3 sm:px-6 bg-background/60 border-b border-border shrink-0">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs sm:text-sm font-black">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                      cleanupBackupDownloaded
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-primary text-white border-primary'
                    }`}
                  >
                    {cleanupBackupDownloaded ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <span className="font-mono">1</span>
                    )}
                    <span>نسخة احتياطية</span>
                  </div>

                  <span className="text-text-muted">←</span>

                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                      cleanupResult && cleanupResult.wipedCount > 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : cleanupBackupDownloaded
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-text-muted border-border'
                    }`}
                  >
                    {cleanupResult && cleanupResult.wipedCount > 0 ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <span className="font-mono">2</span>
                    )}
                    <span>معاينة</span>
                  </div>

                  <span className="text-text-muted">←</span>

                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
                      cleanupResult && cleanupResult.wipedCount > 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-surface text-text-muted border-border opacity-75'
                    }`}
                  >
                    {cleanupResult && cleanupResult.wipedCount > 0 ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <span className="font-mono">3</span>
                    )}
                    <span>تأكيد</span>
                  </div>
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="p-5 sm:p-6 overflow-y-auto flex-1 space-y-4">
                {/* Backup Alert Banner (Step 4) */}
                {cleanupBackupDownloaded ? (
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div className="text-xs sm:text-sm font-black">
                        <span>تم تنزيل النسخة الاحتياطية</span>
                        {cleanupBackupFilename && (
                          <span className="block sm:inline sm:mr-2 font-mono text-xs text-emerald-700 font-bold" dir="ltr">
                            ({cleanupBackupFilename})
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCleanupBackup}
                      disabled={isLoadingCleanup || cleanupAllWorkers.length === 0}
                      className="min-h-[44px] px-4 py-2 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" />
                      <span>إعادة تنزيل Excel</span>
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                      <span className="text-xs sm:text-sm font-black">
                        نزّل نسخة احتياطية قبل أي مسح
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadCleanupBackup}
                      disabled={isLoadingCleanup || cleanupAllWorkers.length === 0}
                      className="min-h-[44px] px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>تنزيل Excel بالقيم الحالية</span>
                    </button>
                  </div>
                )}

                {/* Post-Cleanup Result & 5-Minute Undo Banner */}
                {cleanupResult && (
                  <div className="space-y-3">
                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="text-xs sm:text-sm font-black">
                            تم مسح {cleanupResult.wipedCount} قيمة · بقي {cleanupResult.remainingCount} دون تغيير
                          </div>
                          <p className="text-xs font-bold text-emerald-800">
                            تم نقل الرقم المتسلسل إلى حقل fleetSerialNumber دون تعديل نص الملاحظات، وتم تسجيل الإجراء في سجل النشاط.
                          </p>
                        </div>
                      </div>
                      {cleanupUndoState && cleanupUndoSecondsLeft > 0 && (
                        <button
                          type="button"
                          onClick={handleUndoApprovedCleanup}
                          disabled={isUndoingCleanup}
                          className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>
                            {isUndoingCleanup ? 'جارٍ التراجع...' : `تراجع (${formatCountdownMMSS(cleanupUndoSecondsLeft)})`}
                          </span>
                        </button>
                      )}
                    </div>

                    {cleanupResult.skipped.length > 0 && (
                      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 space-y-2">
                        <div className="text-xs sm:text-sm font-black flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>تم استثناء {cleanupResult.skipped.length} عامل لعدم استيفاء شروط التحقق:</span>
                        </div>
                        <ul className="space-y-1 text-xs font-bold pr-5 list-disc">
                          {cleanupResult.skipped.map((s) => (
                            <li key={s.workerNumber}>
                              عامل #{s.workerNumber} ({s.name}): {s.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {cleanupUndoMessage && (
                  <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs sm:text-sm font-black flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>{cleanupUndoMessage}</span>
                  </div>
                )}

                {isLoadingCleanup ? (
                  /* Loading Skeleton */
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-20 rounded-2xl bg-slate-100 animate-pulse border border-border" />
                      ))}
                    </div>
                    <div className="rounded-2xl border border-border overflow-hidden divide-y divide-border">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="p-4 flex items-center gap-4 bg-surface">
                          <div className="w-6 h-6 rounded bg-slate-100 animate-pulse" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-40 rounded bg-slate-100 animate-pulse" />
                            <div className="h-3 w-24 rounded bg-slate-100 animate-pulse" />
                          </div>
                          <div className="h-6 w-16 rounded-full bg-slate-100 animate-pulse" />
                          <div className="h-6 w-20 rounded bg-slate-100 animate-pulse" />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : cleanupRows.length === 0 ? (
                  /* Empty State */
                  <div className="py-12 px-6 rounded-3xl border border-emerald-200 bg-emerald-50/50 text-center space-y-2">
                    <CheckCircle className="w-10 h-10 text-emerald-600 mx-auto" />
                    <p className="text-base font-black text-emerald-900">
                      لا توجد قيم خاطئة، كل شيء سليم
                    </p>
                    <p className="text-xs font-bold text-emerald-700">
                      لا توجد أي سجلات عمال تحتوي على قيم في حقل الحافلات السابقة تحتاج إلى مراجعة.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* 4 Filter Cards with Live Counts */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <button
                        type="button"
                        onClick={() => setCleanupFilter('all')}
                        className={`min-h-[44px] p-3.5 rounded-2xl text-right transition-all cursor-pointer bg-surface ${
                          cleanupFilter === 'all'
                            ? 'border-[1.5px] border-primary ring-2 ring-primary/10'
                            : 'border border-border hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-bold text-text-muted">الكل</div>
                        <div className="text-xl font-black font-mono text-text-main mt-1">{countAll}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCleanupFilter('serial_only')}
                        className={`min-h-[44px] p-3.5 rounded-2xl text-right transition-all cursor-pointer bg-surface ${
                          cleanupFilter === 'serial_only'
                            ? 'border-[1.5px] border-red-500 ring-2 ring-red-500/10'
                            : 'border border-border hover:border-red-200'
                        }`}
                      >
                        <div className="text-xs font-bold text-red-700">(أ) رقم متسلسل فقط</div>
                        <div className="text-xl font-black font-mono text-red-600 mt-1">{countA}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCleanupFilter('real_bus')}
                        className={`min-h-[44px] p-3.5 rounded-2xl text-right transition-all cursor-pointer bg-surface ${
                          cleanupFilter === 'real_bus'
                            ? 'border-[1.5px] border-emerald-500 ring-2 ring-emerald-500/10'
                            : 'border border-border hover:border-emerald-200'
                        }`}
                      >
                        <div className="text-xs font-bold text-emerald-700">(ب) حافلة فعلية</div>
                        <div className="text-xl font-black font-mono text-emerald-600 mt-1">{countB}</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCleanupFilter('unknown')}
                        className={`min-h-[44px] p-3.5 rounded-2xl text-right transition-all cursor-pointer bg-surface ${
                          cleanupFilter === 'unknown'
                            ? 'border-[1.5px] border-amber-500 ring-2 ring-amber-500/10'
                            : 'border border-border hover:border-amber-200'
                        }`}
                      >
                        <div className="text-xs font-bold text-amber-700">(ج) غير محدد</div>
                        <div className="text-xl font-black font-mono text-amber-600 mt-1">{countC}</div>
                      </button>
                    </div>

                    {/* Preview Table */}
                    <div className="border border-border rounded-2xl overflow-x-auto bg-surface">
                      <table className="w-full text-right text-xs sm:text-sm">
                        <thead className="bg-background border-b border-border text-text-muted font-black text-xs">
                          <tr>
                            <th className="p-3 w-14 text-center">تحديد</th>
                            <th className="p-3">العامل</th>
                            <th className="p-3">القيمة الحالية</th>
                            <th className="p-3">بعد التنظيف</th>
                            <th className="p-3">السبب</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {filteredCleanupRows.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="p-8 text-center text-xs font-bold text-text-muted">
                                لا توجد سجلات ضمن هذه الفئة.
                              </td>
                            </tr>
                          ) : (
                            filteredCleanupRows.map((row) => {
                              const isDisabled = !row.isApprovedTarget;
                              const isChecked = row.isApprovedTarget && cleanupSelectedIds.has(row.workerId);
                              const afterValue = isChecked ? 'فارغ' : row.currentPreviousBuses;

                              let badgeText = 'لا يُمس';
                              let badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                              if (isChecked) {
                                badgeText = 'سيُمسح';
                                badgeClass = 'bg-red-100 text-red-800 border-red-200';
                              } else if (row.category === 'real_bus') {
                                badgeText = 'لا يُمس';
                                badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                              } else if (row.category === 'unknown') {
                                badgeText = 'قرارك';
                                badgeClass = 'bg-amber-100 text-amber-800 border-amber-200';
                              }

                              return (
                                <tr
                                  key={row.workerId}
                                  className={`transition-colors ${
                                    isDisabled ? 'bg-slate-50/70' : isChecked ? 'bg-red-50/30' : 'hover:bg-background/50'
                                  }`}
                                >
                                  <td className="p-1.5 text-center align-middle">
                                    <label
                                      className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl ${
                                        isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-background'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={isChecked}
                                        disabled={isDisabled}
                                        onChange={() => handleToggleCleanupRow(row.workerId, row.isApprovedTarget)}
                                        className="w-4 h-4 accent-red-600 rounded cursor-pointer disabled:cursor-not-allowed"
                                      />
                                    </label>
                                  </td>
                                  <td className="p-3 align-middle">
                                    <div className="font-black text-text-main text-xs sm:text-sm">{row.name}</div>
                                    <div className="text-xs font-bold text-text-muted font-mono mt-0.5">
                                      رقم {row.workerNumber || '—'}
                                    </div>
                                  </td>
                                  <td className="p-3 align-middle">
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 border border-border text-xs font-mono font-black text-text-main">
                                      {row.currentPreviousBuses}
                                    </span>
                                  </td>
                                  <td className="p-3 align-middle">
                                    <span
                                      className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black font-mono ${
                                        isChecked
                                          ? 'bg-red-50 text-red-700 border border-red-200 font-sans'
                                          : 'bg-background text-text-main border border-border'
                                      }`}
                                    >
                                      {afterValue}
                                    </span>
                                  </td>
                                  <td className="p-3 align-middle">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-black shrink-0 ${badgeClass}`}>
                                        {badgeText}
                                      </span>
                                      <span className="text-xs font-bold text-text-muted leading-relaxed">
                                        {row.reason}
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-4 sm:px-6 bg-surface border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs sm:text-sm font-black text-text-main">
                    سيُمسح {selectedCount} من {countAll} · البقية ({unchangedCount}) دون تغيير
                  </span>
                  {!isLoadingCleanup && cleanupRows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyCleanupReport}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-surface text-xs font-bold text-text-main inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{cleanupCopiedReport ? 'تم نسخ التقرير ✓' : 'نسخ جدول التقرير'}</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowCleanupModal(false)}
                    disabled={isExecutingCleanup || isUndoingCleanup}
                    className="min-h-[44px] px-5 py-2.5 bg-background text-text-main border border-border rounded-xl font-black text-xs sm:text-sm hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    إلغاء
                  </button>
                  {!isLoadingCleanup && cleanupRows.length > 0 && (
                    <button
                      type="button"
                      onClick={executeApprovedCleanup}
                      disabled={!cleanupBackupDownloaded || selectedCount === 0 || isExecutingCleanup || isUndoingCleanup}
                      title={
                        !cleanupBackupDownloaded
                          ? 'نزّل نسخة Excel الاحتياطية أولاً لتفعيل زر المسح'
                          : selectedCount === 0
                          ? 'لا توجد سجلات معتمدة محددة للمسح'
                          : 'تنفيذ مسح المجموعة (أ) المعتمدة ونقل الرقم المتسلسل إلى fleetSerialNumber'
                      }
                      className={`min-h-[44px] px-5 py-2.5 bg-red-600 text-white rounded-xl font-black text-xs sm:text-sm flex items-center gap-2 transition-all ${
                        !cleanupBackupDownloaded || selectedCount === 0 || isExecutingCleanup || isUndoingCleanup
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:bg-red-700 shadow-md cursor-pointer active:scale-98'
                      }`}
                    >
                      {isExecutingCleanup ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>جارٍ المسح...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-4 h-4" />
                          <span>تأكيد المسح ({selectedCount})</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* Result feedback Modal */}
      {showResultModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-surface p-8 rounded-[40px] shadow-2xl border border-border max-w-md w-full text-center relative overflow-hidden"
            dir="rtl"
          >
            <div className={`w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-inner border ${
              showResultModal.type === 'success' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 
              showResultModal.type === 'error' ? 'bg-red-50 text-red-600 border-red-100' : 
              'bg-blue-50 text-indigo-600 border-blue-100'
            }`}>
               {showResultModal.type === 'success' && <CheckCircle className="w-10 h-10" />}
               {showResultModal.type === 'error' && <XCircle className="w-10 h-10" />}
               {showResultModal.type === 'info' && <RefreshCw className="w-10 h-10" />}
            </div>
            <h3 className="text-xl font-black text-text-main mb-3">{showResultModal.title}</h3>
            <p className="text-text-muted font-bold text-sm leading-relaxed mb-8">
              {showResultModal.message}
            </p>
            
            <button 
              onClick={() => setShowResultModal(null)}
              className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-sm hover:bg-slate-800 transition-all shadow-md active:scale-95 cursor-pointer"
            >
              موافق
            </button>

            {/* Decorative background circle */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          </motion.div>
        </div>
      )}
    </div>
  );
};
