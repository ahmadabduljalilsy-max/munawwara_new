/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { AuthProvider, useAuth } from './lib/AuthContext';
import { LogoProvider, useLogo } from './lib/LogoContext';
import { AuthPage } from './components/AuthPage';
import { Layout } from './components/Layout';
import { Dashboard } from './components/Dashboard';
import { FleetList } from './components/FleetList';
import { AdminPanel } from './components/AdminPanel';
import { BusForm } from './components/BusForm';
import { ReportTemplate } from './components/ReportTemplates';
import { WorkerList } from './components/WorkerList';
import { WorkerForm } from './components/WorkerForm';
import { SalaryList } from './components/SalaryList';
import { CompanyDriversList } from './components/CompanyDriversList';
import { CompanyDriverFormModal } from './components/CompanyDriverFormModal';
import { DriverResponseModal } from './components/DriverResponseModal';
import { PublicDriverResponsePage } from './components/PublicDriverResponsePage';
import { WelcomeAnnouncementModal } from './components/WelcomeAnnouncementModal';
import { WorkLocationsDashboard } from './components/WorkLocationsDashboard';
import { AdministrativeReports } from './components/AdministrativeReports';
import { ToastProvider, useToast } from './components/ToastContext';
import { AnimatePresence, motion } from 'motion/react';
import { db, auth, testConnection } from './lib/firebase';
import { collection, onSnapshot, query, addDoc, updateDoc, deleteDoc, setDoc, doc, serverTimestamp, writeBatch, runTransaction } from 'firebase/firestore';
import { handleFirestoreError, OperationType } from './lib/firestoreUtils';
import { appendArchivedWorkDedup, buildArchivedWorkFromWorker, normalizeIsoDateString, validateWorkerTransfer } from './lib/salaryCalculator';
import type { SalaryExportOptions } from './lib/salaryExportHelpers';
import { getGoogleSheetSettings, syncResponseToGoogleSheet } from './lib/googleSheetService';
import {
  isDriverActiveInMonitoring,
  isDriverEndedInMonitoring,
  getDriverClassification,
  getMatchingActiveMonitoringWorker,
  getMatchingWorkerByIqama,
  isSchoolTransportLocation,
  DEFAULT_EXIT_REENTRY_REMINDER_DAYS,
  normalizeReminderDays,
  isDriverVisaNeedingAttention
} from './lib/driverUtils';
import type { Bus, Worker, SalaryRecord, CompanyDriver, DriverStatus, DriverResponse, BulkSalaryStatusTarget, BulkSalaryStatusUndoTarget } from './types';

function AppContent({ onOpenPublicResponsePage }: { onOpenPublicResponsePage?: () => void }) {
  const { user, profile, loading: authLoading } = useAuth();
  const { logoURL, loading: logoLoading } = useLogo();
  const { showToast } = useToast();
  const loading = authLoading || logoLoading;
  const [activeTab, setActiveTab] = useState('dashboard');
  const [buses, setBuses] = useState<Bus[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [salaries, setSalaries] = useState<SalaryRecord[]>([]);
  const [companyDrivers, setCompanyDrivers] = useState<CompanyDriver[]>([]);
  const [driverResponses, setDriverResponses] = useState<DriverResponse[]>([]);
  const [busesLoaded, setBusesLoaded] = useState(false);
  const [workersLoaded, setWorkersLoaded] = useState(false);
  const [driversLoaded, setDriversLoaded] = useState(false);
  const [pendingDeletedDriverIds, setPendingDeletedDriverIds] = useState<string[]>([]);
  const [isDriverResponseModalOpen, setIsDriverResponseModalOpen] = useState(false);
  const [prefilledResponseDriver, setPrefilledResponseDriver] = useState<CompanyDriver | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBus, setEditingBus] = useState<Bus|null>(null);
  const [isWorkerFormOpen, setIsWorkerFormOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<Worker|null>(null);
  const [workerFormInitialTab, setWorkerFormInitialTab] = useState<'basic' | 'work' | 'bus' | 'archive' | undefined>(undefined);
  const [workerFormEditHistoryId, setWorkerFormEditHistoryId] = useState<string | null>(null);
  const [isCompanyDriverFormOpen, setIsCompanyDriverFormOpen] = useState(false);
  const [editingCompanyDriver, setEditingCompanyDriver] = useState<CompanyDriver|null>(null);
  const [focusDriverVisaOnOpen, setFocusDriverVisaOnOpen] = useState(false);
  const [driversVisaFilterActive, setDriversVisaFilterActive] = useState(false);
  const [visaReminderDays, setVisaReminderDays] = useState<number>(DEFAULT_EXIT_REENTRY_REMINDER_DAYS);
  const [reportConfig, setReportConfig] = useState<{title: string, subtitle?: string, buses?: Bus[], workers?: Worker[], salaries?: SalaryRecord[], stats: any}|null>(null);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);
  const [selectedLocationForView, setSelectedLocationForView] = useState<string | null>(null);

  // Check if current URL is targeting the public driver response page (no auth required)
  const [isPublicResponsePage, setIsPublicResponsePage] = useState(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const hash = window.location.hash;
    const pathname = window.location.pathname;
    return (
      urlParams.get('action') === 'driver-response' ||
      urlParams.get('action') === 'response' ||
      urlParams.get('mode') === 'response' ||
      urlParams.get('view') === 'response' ||
      hash === '#driver-response' ||
      pathname.endsWith('/response')
    );
  });

  // URL Listener for direct links and route transitions
  useEffect(() => {
    const handleUrlActions = () => {
      const urlParams = new URLSearchParams(window.location.search);
      const hash = window.location.hash;
      const pathname = window.location.pathname;
      const isPublic = (
        urlParams.get('action') === 'driver-response' ||
        urlParams.get('action') === 'response' ||
        urlParams.get('mode') === 'response' ||
        urlParams.get('view') === 'response' ||
        hash === '#driver-response' ||
        pathname.endsWith('/response')
      );
      setIsPublicResponsePage(isPublic);

      if (!isPublic && (urlParams.get('tab') === 'drivers' || hash === '#drivers')) {
        setActiveTab('drivers');
      }
    };
    handleUrlActions();
    window.addEventListener('popstate', handleUrlActions);
    return () => window.removeEventListener('popstate', handleUrlActions);
  }, []);

  useEffect(() => {
    if (user && profile?.approved) {
      // Test connection once
      testConnection().catch(e => console.error("Initial connection test failed", e));

      const pathBuses = 'buses';
      const qBuses = query(collection(db, pathBuses));
      const unsubBuses = onSnapshot(qBuses, (snapshot) => {
        const fleet = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Bus));
        setBuses(fleet);
        setBusesLoaded(true);
      }, (error) => {
        setBusesLoaded(true);
        handleFirestoreError(error, OperationType.GET, pathBuses);
      });

      const pathWorkers = 'workers';
      const qWorkers = query(collection(db, pathWorkers));
      const unsubWorkers = onSnapshot(qWorkers, (snapshot) => {
        const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Worker));
        setWorkers(list);
        setWorkersLoaded(true);
      }, (error) => {
        setWorkersLoaded(true);
        handleFirestoreError(error, OperationType.GET, pathWorkers);
      });

      let unsubSalaries = () => {};
      const isPrivileged = profile?.role === 'admin';
      if (isPrivileged) {
        const pathSalaries = 'salaries';
        const qSalaries = query(collection(db, pathSalaries));
        unsubSalaries = onSnapshot(qSalaries, (snapshot) => {
          const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SalaryRecord));
          setSalaries(list);
        }, (error) => handleFirestoreError(error, OperationType.GET, pathSalaries));
      }

      let unsubCompanyDrivers = () => {};
      const isAdminUser = profile?.role === 'admin';
      if (isAdminUser) {
        const pathCompanyDrivers = 'company_drivers';
        const qCompanyDrivers = query(collection(db, pathCompanyDrivers));
        unsubCompanyDrivers = onSnapshot(qCompanyDrivers, async (snapshot) => {
          const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CompanyDriver));
          
          // Guarantee unique sequential serial numbers starting from 1 with no repeats
          const missingSerial = list.filter(d => !d.serialNumber || isNaN(Number(d.serialNumber)) || Number(d.serialNumber) <= 0);
          if (missingSerial.length > 0) {
            const assignedNumbers = list
              .filter(d => d.serialNumber && !isNaN(Number(d.serialNumber)) && Number(d.serialNumber) > 0)
              .map(d => Number(d.serialNumber));
            let nextNum = assignedNumbers.length > 0 ? Math.max(...assignedNumbers) + 1 : 1;

            try {
              const batch = writeBatch(db);
              for (const driver of missingSerial) {
                batch.update(doc(db, 'company_drivers', driver.id), {
                  serialNumber: nextNum++,
                  updatedAt: serverTimestamp()
                });
              }
              await batch.commit();
            } catch (err) {
              console.error('Error backfilling serial numbers:', err);
            }
          }

          list.sort((a, b) => (Number(a.serialNumber) || 0) - (Number(b.serialNumber) || 0));
          setCompanyDrivers(list);
          setDriversLoaded(true);
        }, (error) => {
          setDriversLoaded(true);
          handleFirestoreError(error, OperationType.GET, pathCompanyDrivers);
        });
      } else {
        setDriversLoaded(true);
      }

      // Realtime listener for driver responses
      let unsubDriverResponses = () => {};
      const pathResponses = 'driver_responses';
      const qResponses = query(collection(db, pathResponses));
      unsubDriverResponses = onSnapshot(qResponses, (snapshot) => {
        const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as DriverResponse));
        // Sort newest responses first
        list.sort((a, b) => {
          const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || a.createdDate || 0).getTime();
          const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || b.createdDate || 0).getTime();
          return timeB - timeA;
        });
        setDriverResponses(list);
      }, (error) => handleFirestoreError(error, OperationType.GET, pathResponses));

      // Realtime listener for app settings (reminderDays for exit & re-entry visa)
      const unsubAppSettings = onSnapshot(doc(db, 'settings', 'app'), (snap) => {
        setVisaReminderDays(normalizeReminderDays(snap.data()?.reminderDays));
      }, (err) => console.warn('settings/app listener error:', err));

      return () => {
        unsubBuses();
        unsubWorkers();
        unsubSalaries();
        unsubCompanyDrivers();
        unsubDriverResponses();
        unsubAppSettings();
      };
    }
  }, [user, profile]);

  const isSuperAdmin = profile?.role === 'admin';
  const isBusSupervisor = profile?.role === 'bus_supervisor' || profile?.role === 'inspector' || profile?.role === 'supervisor' || profile?.role === 'operator';
  const isReadOnly = profile?.role === 'readonly';

  // Only super admin has edit privileges (adding, editing, deleting, importing)
  // Readonly users are strictly prevented from any edits or changes
  const canEdit = isSuperAdmin;

  // Protect tabs based on user role:
  // 1. Bus Supervisor: restricted ONLY to Dashboard (الصفحة الرئيسية فقط)
  // 2. Read-only: allowed Dashboard, Fleet, and Monitoring only. Forbidden from: drivers, salaries, admin.
  // 3. Super Admin: full access to all tabs.
  useEffect(() => {
    if (activeTab === 'locations') {
      setActiveTab('dashboard');
    } else if (isBusSupervisor && activeTab !== 'dashboard') {
      setActiveTab('dashboard');
    } else if (isReadOnly && (activeTab === 'salaries' || activeTab === 'admin' || activeTab === 'drivers' || activeTab === 'reports')) {
      setActiveTab('dashboard');
    } else if (!isSuperAdmin && (activeTab === 'admin' || activeTab === 'drivers' || activeTab === 'salaries' || activeTab === 'reports')) {
      setActiveTab('dashboard');
    }
  }, [activeTab, isBusSupervisor, isReadOnly, isSuperAdmin]);

  // مزامنة تلقائية لحظية ومستمرة بين الرقابة والمتابعة وأسطول السائقين:
  // عندما ينتهي عمل السائق في الرقابة والمتابعة (endDate < today) يصنف تلقائياً "عمرة"
  // وعندما يضاف أو يكون نشطاً في النقل المدرسي -> "النقل المدرسي"، وفي غيره -> "نقل عمال"
  useEffect(() => {
    if (!companyDrivers.length || !workers.length || !canEdit) return;

    const today = new Date().toISOString().split('T')[0];
    const staleDrivers: Array<{ id: string; data: Record<string, any> }> = [];

    companyDrivers.forEach(driver => {
      // تصنيف خروج نهائي: مستثنى نهائياً من أي مزامنة أو تعديل
      if (driver.driverClassification === 'خروج نهائي') return;

      const targetClass = getDriverClassification(driver, workers, today);
      const matchedWorker = getMatchingWorkerByIqama<Worker>(driver, workers);

      const needsClassUpdate = driver.driverClassification !== targetClass;
      let needsWorkplaceUpdate = false;
      let targetWorkplace = driver.workplace;

      if (matchedWorker) {
        const isEnded = Boolean(matchedWorker.endDate && matchedWorker.endDate.trim() && matchedWorker.endDate < today);
        if (isEnded) {
          if (!driver.workplace || driver.workplace.includes('نقل عمال') || driver.workplace.includes('مدرسي')) {
            targetWorkplace = 'عمرة';
            needsWorkplaceUpdate = true;
          }
        }
      }

      if (needsClassUpdate || needsWorkplaceUpdate) {
        staleDrivers.push({
          id: driver.id,
          data: {
            driverClassification: targetClass,
            ...(needsWorkplaceUpdate ? { workplace: targetWorkplace } : {}),
            updatedAt: serverTimestamp()
          }
        });
      }
    });

    if (staleDrivers.length > 0) {
      const batch = writeBatch(db);
      staleDrivers.slice(0, 100).forEach(item => {
        batch.update(doc(db, 'company_drivers', item.id), item.data);
      });
      batch.commit().catch(err => {
        console.warn('Auto-sync drivers with monitoring notice:', err);
      });
    }
  }, [companyDrivers, workers, canEdit]);

  const activeWorkersCount = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return workers.filter(w => !w.endDate || w.endDate >= today).length;
  }, [workers]);

  const visibleCompanyDrivers = useMemo(() => {
    if (pendingDeletedDriverIds.length === 0) return companyDrivers;
    return companyDrivers.filter(d => !pendingDeletedDriverIds.includes(d.id));
  }, [companyDrivers, pendingDeletedDriverIds]);

  const driversVisaAttentionCount = useMemo(() => {
    if (!isSuperAdmin) return 0;
    return visibleCompanyDrivers.filter(d => isDriverVisaNeedingAttention(d, workers, visaReminderDays)).length;
  }, [visibleCompanyDrivers, workers, visaReminderDays, isSuperAdmin]);

  const headerAlerts = useMemo(() => {
    const list: Array<{ id: string; title: string; subtitle?: string }> = [];
    if (isSuperAdmin && driversVisaAttentionCount > 0) {
      list.push({
        id: 'drivers-exit-reentry-visa',
        title: `تأشيرات خروج وعودة (${driversVisaAttentionCount})`,
        subtitle: `تنتهي خلال ${visaReminderDays} أيام أو منتهية`
      });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const inSevenDays = new Date(today);
    inSevenDays.setDate(inSevenDays.getDate() + 7);

    workers.forEach(w => {
      if (!w.endDate) return;
      const d = new Date(w.endDate);
      if (isNaN(d.getTime())) return;
      if (d <= inSevenDays) {
        list.push({
          id: `worker-${w.id}`,
          title: w.name,
          subtitle: d < today ? `عقد منتهي (${w.endDate})` : `ينتهي قريباً (${w.endDate})`
        });
      }
    });

    return list.slice(0, 10);
  }, [workers, isSuperAdmin, driversVisaAttentionCount, visaReminderDays]);

  // Public standalone driver response portal (no authentication required)
  if (isPublicResponsePage) {
    return <PublicDriverResponsePage />;
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-background" dir="rtl">
      <div className="flex flex-col items-center gap-6">
        <motion.div 
          animate={{ scale: [1, 1.05, 1], opacity: [0.8, 1, 0.8] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="w-24 h-24 bg-white p-2 rounded-3xl shadow-xl border border-border flex items-center justify-center"
        >
          <img 
            src={logoURL} 
            alt="Logo" 
            className="w-full h-full object-contain"
          />
        </motion.div>
        <div className="text-xl font-black text-primary animate-pulse">جاري تحضير النظام...</div>
      </div>
    </div>
  );
  if (!user || !profile?.approved) return <AuthPage />;

  const handleSaveBus = async (data: Partial<Bus>) => {
    try {
      const cleaned = cleanData(data);
      if (editingBus) {
        await updateDoc(doc(db, 'buses', editingBus.id), {
          ...cleaned,
          updatedAt: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, 'buses'), {
          ...cleaned,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid
        });
      }
      setIsFormOpen(false);
      setEditingBus(null);
    } catch (error) {
      handleFirestoreError(error, editingBus ? OperationType.UPDATE : OperationType.CREATE, 'buses');
    }
  };

  const handleSaveWorker = async (
    data: Omit<Worker, 'id'>,
    targetWorkerId?: string,
    busReassignment?: { replacedBusLocation?: string; transferMode?: 'transfer' | 'correction' }
  ) => {
    try {
      const cleaned = cleanData(data);
      const activeWorkerId = targetWorkerId || editingWorker?.id;
      const targetWorkerRecord = activeWorkerId ? workers.find(w => w.id === activeWorkerId) || editingWorker : editingWorker;

      // Enforce no duplicate worker based on iqamaNumber or nationalId
      const cleanIqama = cleaned.iqamaNumber ? String(cleaned.iqamaNumber).trim() : '';
      const cleanNationalId = cleaned.nationalId ? String(cleaned.nationalId).trim() : '';

      if (cleanIqama) {
        const existingIqamaWorker = workers.find(w => 
          w.id !== (activeWorkerId || '') && 
          ((w.iqamaNumber && String(w.iqamaNumber).trim() === cleanIqama) || (w.nationalId && String(w.nationalId).trim() === cleanIqama))
        );
        if (existingIqamaWorker) {
          showToast({ message: `خطأ: رقم الإقامة (${cleanIqama}) مسجل بالفعل للعامل "${existingIqamaWorker.name}" (رقم العامل: ${existingIqamaWorker.workerNumber}). لا يمكن إضافة العامل مرتين.`, variant: 'error' });
          return;
        }
      }

      if (cleanNationalId) {
        const existingNationalWorker = workers.find(w => 
          w.id !== (activeWorkerId || '') && 
          ((w.iqamaNumber && String(w.iqamaNumber).trim() === cleanNationalId) || (w.nationalId && String(w.nationalId).trim() === cleanNationalId))
        );
        if (existingNationalWorker) {
          showToast({ message: `خطأ: رقم الهوية (${cleanNationalId}) مسجل بالفعل للعامل "${existingNationalWorker.name}" (رقم العامل: ${existingNationalWorker.workerNumber}). لا يمكن إضافة العامل مرتين.`, variant: 'error' });
          return;
        }
      }

      if (activeWorkerId) {
        const duplicate = workers.find(w => w.workerNumber === cleaned.workerNumber && w.id !== activeWorkerId);
        if (duplicate) {
          showToast({ message: `خطأ: رقم العامل ${cleaned.workerNumber} مكرر ومسجل بالفعل لعامل آخر باسم (${duplicate.name})`, variant: 'error' });
          return;
        }
      }

      // Build bus & driver sync mutations
      const oldBusId = targetWorkerRecord?.assignedBusId;
      const newBusId = cleaned.assignedBusId;
      const oldBusOp = (targetWorkerRecord?.assignedBusOperationalNumber || '').trim();
      const oldBus = oldBusId
        ? buses.find(b => b.id === oldBusId)
        : (oldBusOp ? buses.find(b => b.operationalNumber.trim() === oldBusOp) : undefined);

      const pendingUpdates: Array<{ ref: ReturnType<typeof doc>; payload: Record<string, any> }> = [];

      // 1. Handle old bus unlinking -> move replaced bus to user-selected location and log movement
      if (oldBus && oldBus.id !== newBusId) {
        const destinationLocation = (busReassignment?.replacedBusLocation || '').trim() || 'في الشركة';
        let oldBusNotes = oldBus.notes || '';
        if (oldBus.location !== destinationLocation) {
          const today = new Date();
          const dateStr = today.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
          const historyHeader = "--- سجل المواقع السابقة ---";
          let nextIndex = 1;

          if (oldBusNotes.includes(historyHeader)) {
            const historyPart = oldBusNotes.split(historyHeader)[1];
            const matches = historyPart.match(/\d+-\s/g);
            if (matches) nextIndex = matches.length + 1;
          }

          const logEntry = `${nextIndex}- تم تغيير الموقع في ${dateStr} من: ${oldBus.location || 'في الشركة'} (نُقلت إلى ${destinationLocation} بعد استبدال حافلة السائق ${cleaned.name})`;
          if (!oldBusNotes.includes(historyHeader)) {
            oldBusNotes = oldBusNotes ? `${oldBusNotes}\n\n${historyHeader}\n${logEntry}` : `${historyHeader}\n${logEntry}`;
          } else {
            oldBusNotes = `${oldBusNotes}\n${logEntry}`;
          }
        }

        pendingUpdates.push({
          ref: doc(db, 'buses', oldBus.id),
          payload: {
            location: destinationLocation,
            notes: oldBusNotes,
            updatedAt: serverTimestamp()
          }
        });
      }

      // 2. Handle new bus linking and sync location
      if (newBusId) {
        const otherWorkersWithSameBus = workers.filter(w => 
          w.assignedBusId === newBusId && w.id !== (activeWorkerId || '')
        );

        for (const other of otherWorkersWithSameBus) {
          pendingUpdates.push({
            ref: doc(db, 'workers', other.id),
            payload: {
              assignedBusId: '',
              assignedBusOperationalNumber: '',
              updatedAt: serverTimestamp()
            }
          });
        }

        const newBus = buses.find(b => b.id === newBusId);
        if (newBus) {
          const newLocation = `${cleaned.clientName}${cleaned.clientName && cleaned.workplace ? ' / ' : ''}${cleaned.workplace}` || 'في الشركة';
          
          if (newBus.location !== newLocation) {
            let finalNotes = newBus.notes || '';
            const today = new Date();
            const dateStr = today.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
            const historyHeader = "--- سجل المواقع السابقة ---";
            let nextIndex = 1;

            if (finalNotes.includes(historyHeader)) {
              const historyPart = finalNotes.split(historyHeader)[1];
              const matches = historyPart.match(/\d+-\s/g);
              if (matches) nextIndex = matches.length + 1;
            }

            const logEntry = `${nextIndex}- تم تغيير الموقع في ${dateStr} من: ${newBus.location || 'في الشركة'} (عن طريق تعيين العامل ${cleaned.name})`;
            
            if (!finalNotes.includes(historyHeader)) {
              finalNotes = finalNotes ? `${finalNotes}\n\n${historyHeader}\n${logEntry}` : `${historyHeader}\n${logEntry}`;
            } else {
              finalNotes = `${finalNotes}\n${logEntry}`;
            }

            pendingUpdates.push({
              ref: doc(db, 'buses', newBusId),
              payload: {
                location: newLocation,
                notes: finalNotes,
                updatedAt: serverTimestamp()
              }
            });
          }
        }
      }

      // 3. Company drivers sync
      const today = new Date().toISOString().split('T')[0];
      const finalEndDate = busReassignment?.transferMode === 'transfer' ? '' : cleaned.endDate;
      const isEnded = Boolean(finalEndDate && String(finalEndDate).trim() && String(finalEndDate) < today);

      let targetClass: string;
      let targetWorkplace: string;

      if (isEnded) {
        targetClass = 'عمرة';
        targetWorkplace = 'عمرة';
      } else {
        const isSchool = isSchoolTransportLocation(cleaned.workplace) || isSchoolTransportLocation(cleaned.clientName);
        targetClass = isSchool ? 'النقل المدرسي' : 'نقل عمال';
        targetWorkplace = cleaned.workplace || cleaned.clientName || (isSchool ? 'النقل المدرسي' : 'نقل عمال');
      }

      const matchedCompanyDrivers = companyDrivers.filter(d => {
        const dIqama = (d.iqamaNumber || '').trim();
        const dBorder = (d.borderNumber || '').trim();
        return (
          (cleanIqama && (dIqama === cleanIqama || dBorder === cleanIqama)) ||
          (cleanNationalId && (dIqama === cleanNationalId || dBorder === cleanNationalId))
        );
      });

      matchedCompanyDrivers.forEach(matchedDriver => {
        const driverUpdates: Record<string, any> = {
          driverClassification: targetClass,
          workplace: targetWorkplace,
          updatedAt: serverTimestamp()
        };

        if (cleaned.mobileNumber && !matchedDriver.mobileNumber) {
          driverUpdates.mobileNumber = cleaned.mobileNumber;
        }

        const workerBus = cleaned.assignedBusOperationalNumber || cleaned.assignedBusPlateNumber;
        if (workerBus) {
          driverUpdates.busNumber = workerBus;
        }

        pendingUpdates.push({
          ref: doc(db, 'company_drivers', matchedDriver.id),
          payload: driverUpdates
        });
      });

      // 4. Execute atomically via Firestore transaction (for updates/transfers) or writeBatch (for new worker)
      if (activeWorkerId) {
        await runTransaction(db, async (transaction) => {
          const workerRef = doc(db, 'workers', activeWorkerId);
          const workerSnap = await transaction.get(workerRef);
          if (!workerSnap.exists()) {
            throw new Error('لم يتم العثور على سجل العامل المطلوب تحديثه.');
          }

          const liveWorker = { id: workerSnap.id, ...(workerSnap.data() as Omit<Worker, 'id'>) } as Worker;
          let workerPayload = { ...cleaned };

          if (busReassignment?.transferMode === 'transfer') {
            const nextStartIso = normalizeIsoDateString(workerPayload.startDate);
            const alreadyTransferred =
              normalizeIsoDateString(liveWorker.startDate) === nextStartIso &&
              (liveWorker.workplace || '').trim() === (workerPayload.workplace || '').trim() &&
              (liveWorker.clientName || '').trim() === (workerPayload.clientName || '').trim();

            if (alreadyTransferred) {
              // Prevent duplicate archive entry if save was triggered twice concurrently
              workerPayload = {
                ...workerPayload,
                startDate: nextStartIso,
                endDate: '',
                workHistory: liveWorker.workHistory || []
              };
            } else {
              const validation = validateWorkerTransfer(liveWorker.startDate, workerPayload.startDate);
              if (!validation.valid) {
                throw new Error(validation.error || 'تاريخ الانتقال غير صالح.');
              }
              const archivedEntry = buildArchivedWorkFromWorker(liveWorker, validation.newStartIso);
              const baseHistory = Array.isArray(liveWorker.workHistory) ? liveWorker.workHistory : [];
              workerPayload = {
                ...workerPayload,
                startDate: validation.newStartIso,
                endDate: '',
                workHistory: appendArchivedWorkDedup(baseHistory, archivedEntry)
              };
            }
          }

          const txUpdates = [...pendingUpdates];
          if (liveWorker.workerNumber !== workerPayload.workerNumber) {
            const assocSalaries = salaries.filter(s => s.workerId === activeWorkerId);
            assocSalaries.forEach(salary => {
              txUpdates.push({
                ref: doc(db, 'salaries', salary.id),
                payload: {
                  workerNumber: workerPayload.workerNumber,
                  updatedAt: serverTimestamp()
                }
              });
            });
          }

          transaction.update(workerRef, {
            ...cleanData(workerPayload),
            updatedAt: serverTimestamp()
          });

          txUpdates.forEach(item => {
            transaction.update(item.ref, item.payload);
          });
        });
      } else {
        const batch = writeBatch(db);
        const numbers = workers
          .map(w => parseInt(w.workerNumber, 10))
          .filter(num => !isNaN(num) && isFinite(num));
        const max = numbers.length > 0 ? Math.max(...numbers) : 0;
        const nextNum = (max + 1).toString();

        const newDocRef = doc(collection(db, 'workers'));
        batch.set(newDocRef, {
          ...cleaned,
          workerNumber: nextNum,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid
        });

        pendingUpdates.forEach(item => {
          batch.update(item.ref, item.payload);
        });

        await batch.commit();
      }

      setIsWorkerFormOpen(false);
      setEditingWorker(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'workers');
    }
  };

  const handleSaveSalary = async (data: Omit<SalaryRecord, 'id'>): Promise<string> => {
    try {
      const docRef = await addDoc(collection(db, 'salaries'), {
        ...cleanData(data),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user?.uid
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'salaries');
      throw error;
    }
  };

  const handleUpdateSalary = async (id: string, updates: Partial<SalaryRecord>) => {
    try {
      await updateDoc(doc(db, 'salaries', id), {
        ...cleanData(updates),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `salaries/${id}`);
      throw error;
    }
  };

  const handleDeleteSalary = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'salaries', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `salaries/${id}`);
      throw error;
    }
  };

  const handleBulkSalaryStatus = async (
    targets: BulkSalaryStatusTarget[],
    nextStatus: 'paid' | 'pending'
  ): Promise<BulkSalaryStatusUndoTarget[]> => {
    if (targets.length === 0) return [];
    const batch = writeBatch(db);
    const undoTargets: BulkSalaryStatusUndoTarget[] = [];

    targets.forEach((target) => {
      if (target.existingId) {
        batch.update(doc(db, 'salaries', target.existingId), {
          status: nextStatus,
          updatedAt: serverTimestamp()
        });
        undoTargets.push({
          id: target.existingId,
          existed: true,
          previousStatus: target.previousStatus || 'pending'
        });
      } else if (target.createPayload) {
        const newRef = doc(collection(db, 'salaries'));
        batch.set(newRef, {
          ...cleanData(target.createPayload),
          status: nextStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user?.uid
        });
        undoTargets.push({
          id: newRef.id,
          existed: false
        });
      }
    });

    try {
      await batch.commit();
      return undoTargets;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'salaries');
      throw error;
    }
  };

  const handleUndoBulkSalaryStatus = async (undoTargets: BulkSalaryStatusUndoTarget[]) => {
    if (undoTargets.length === 0) return;
    const batch = writeBatch(db);
    undoTargets.forEach((item) => {
      const ref = doc(db, 'salaries', item.id);
      if (item.existed) {
        batch.update(ref, {
          status: item.previousStatus || 'pending',
          updatedAt: serverTimestamp()
        });
      } else {
        batch.delete(ref);
      }
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'salaries');
      throw error;
    }
  };

  const cleanData = (data: any) => {
    const cleaned = { ...data };
    Object.keys(cleaned).forEach(key => {
      if (cleaned[key] === undefined) {
        delete cleaned[key];
      }
    });
    return cleaned;
  };

  const handleDeleteBus = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'buses', id));
      alert('تم حذف الحافلة بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `buses/${id}`);
    }
  };

  const handleDeleteWorker = async (id: string) => {
    try {
      const deletedWorker = workers.find(w => w.id === id);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'workers', id));

      if (deletedWorker) {
        const cleanIqama = (deletedWorker.iqamaNumber || '').trim();
        const cleanNationalId = (deletedWorker.nationalId || '').trim();

        const matchedDrivers = companyDrivers.filter(d => {
          const dIqama = (d.iqamaNumber || '').trim();
          const dBorder = (d.borderNumber || '').trim();
          return (
            (cleanIqama && (dIqama === cleanIqama || dBorder === cleanIqama)) ||
            (cleanNationalId && (dIqama === cleanNationalId || dBorder === cleanNationalId))
          );
        });

        matchedDrivers.forEach(d => {
          batch.update(doc(db, 'company_drivers', d.id), {
            driverClassification: 'عمرة',
            workplace: 'عمرة',
            updatedAt: serverTimestamp()
          });
        });
      }

      await batch.commit();
      alert('تم حذف بيانات العامل بنجاح وتحديث تصنيف السائق المرتبط إلى عمرة.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `workers/${id}`);
    }
  };

  const handleDeleteContract = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'contracts', id));
      alert('تم حذف العقد بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `contracts/${id}`);
    }
  };

  const handleDeleteAllBuses = async () => {
    if (buses.length === 0) {
      alert('لا توجد حافلات لحذفها حالياً.');
      return;
    }

    try {
      const batch = writeBatch(db);
      buses.forEach(bus => {
        batch.delete(doc(db, 'buses', bus.id));
      });
      await batch.commit();
      alert('تم حذف جميع الحافلات بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'buses');
    }
  };

  const handleDeleteAllWorkers = async () => {
    if (workers.length === 0) {
      alert('لا توجد بيانات عمال لحذفها حالياً.');
      return;
    }

    try {
      const batch = writeBatch(db);
      workers.forEach(worker => {
        batch.delete(doc(db, 'workers', worker.id));
      });
      await batch.commit();
      alert('تم حذف جميع بيانات العمال بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'workers');
    }
  };

  const handleRenumberWorkers = async () => {
    if (workers.length === 0) {
      alert('لا توجد بيانات عمال لإعادة ترقيمها.');
      return;
    }

    const confirmRenumber = window.confirm(
      'هل أنت متأكد من رغبتك في إعادة ترقيم جميع العمال الحاليين بشكل متسلسل وتحديث كافة سجلات الرواتب المرتبطة بهم؟ لا يمكن التراجع عن هذه العملية.'
    );
    if (!confirmRenumber) return;

    try {
      // Sort workers to preserve order as much as possible (numerical sorting first, name fallback)
      const sortedWorkers = [...workers].sort((a, b) => {
        const numA = parseInt(a.workerNumber, 10);
        const numB = parseInt(b.workerNumber, 10);
        const isNumA = !isNaN(numA) && isFinite(numA);
        const isNumB = !isNaN(numB) && isFinite(numB);
        
        if (isNumA && isNumB) {
          if (numA !== numB) return numA - numB;
          return (a.name || '').localeCompare(b.name || '');
        }
        if (isNumA) return -1;
        if (isNumB) return 1;
        return (a.name || '').localeCompare(b.name || '');
      });

      const updates: { ref: any; data: any }[] = [];
      let index = 1;

      for (const worker of sortedWorkers) {
        const newNum = String(index);
        
        // Unconditionally update to ensure perfect sequential numbering and no skipped duplicates
        updates.push({
          ref: doc(db, 'workers', worker.id),
          data: {
            workerNumber: newNum,
            updatedAt: serverTimestamp()
          }
        });

        // Find and update all associated salary records in Firestore to match
        const assocSalaries = salaries.filter(s => s.workerId === worker.id);
        assocSalaries.forEach(salary => {
          updates.push({
            ref: doc(db, 'salaries', salary.id),
            data: {
              workerNumber: newNum,
              updatedAt: serverTimestamp()
            }
          });
        });

        index++;
      }

      if (updates.length > 0) {
        // Execute updates in chunks of 250 to comply with Firestore transaction/batch limits safely
        const CHUNK_SIZE = 250;
        for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
          const chunk = updates.slice(i, i + CHUNK_SIZE);
          const chunkBatch = writeBatch(db);
          for (const item of chunk) {
            chunkBatch.update(item.ref, item.data);
          }
          await chunkBatch.commit();
        }
        alert(`تمت إعادة ترقيم العمال بنجاح وتحديث كافة سجلات الرواتب التابعة لهم. (تم تحديث إجمالي ${updates.length} مستنداً)`);
      } else {
        alert('جميع العمال مرتبون تسلسلياً بالفعل، لا توجد تغييرات مطلوبة.');
      }
    } catch (error) {
      console.error('Error renumbering workers:', error);
      alert('حدث خطأ أثناء إعادة الترقيم: ' + (error instanceof Error ? error.message : String(error)));
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { parseExcel } = await import('./lib/excelService');
      const data = await parseExcel(file);
      let added = 0;
      let updated = 0;
      
      // Process in chunks of 500 for Firestore batch limits
      const chunkSize = 500;
      for (let i = 0; i < data.length; i += chunkSize) {
        const chunk = data.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        
        for (const busData of chunk) {
          const cleaned = cleanData(busData);
          // Match by operationalNumber OR plateNumber
          const existingBus = buses.find(b => 
            (cleaned.operationalNumber && b.operationalNumber === cleaned.operationalNumber) || 
            (cleaned.plateNumber && b.plateNumber === cleaned.plateNumber)
          );

          if (existingBus) {
            batch.update(doc(db, 'buses', existingBus.id), {
              ...cleaned,
              updatedAt: serverTimestamp()
            });
            updated++;
          } else {
            const newDocRef = doc(collection(db, 'buses'));
            batch.set(newDocRef, {
              ...cleaned,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: user.uid
            });
            added++;
          }
        }
        await batch.commit();
      }
      
      alert(`تمت العملية بنجاح: إضافة ${added} حافلة جديدة وتحديث ${updated} حافلة موجودة`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'buses');
    }
  };

  const handleImportWorkersExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { parseWorkersExcel } = await import('./lib/excelService');
      const data = await parseWorkersExcel(file);
      let added = 0;
      let updated = 0;

      // Keep track of maximum worker number to assign new ones sequentially
      let currentMaxNum = workers.reduce((max, w) => {
        const val = parseInt(w.workerNumber, 10);
        return (!isNaN(val) && val > max) ? val : max;
      }, 0);

      // Keep track of all workers dynamically during import to prevent duplicates
      let importedWorkersTracker = [...workers];

      const chunkSize = 500;
      for (let i = 0; i < data.length; i += chunkSize) {
        const chunk = data.slice(i, i + chunkSize);
        const batch = writeBatch(db);

        for (const workerData of chunk) {
          const cleaned = cleanData(workerData);
          
          // Resolve bus ID if operational number is provided
          if (cleaned.assignedBusOperationalNumber && cleaned.assignedBusOperationalNumber !== 'غير مرتبط') {
            const bus = buses.find(b => b.operationalNumber === cleaned.assignedBusOperationalNumber);
            if (bus) {
              cleaned.assignedBusId = bus.id;
            }
          }

          const cleanIqama = cleaned.iqamaNumber ? String(cleaned.iqamaNumber).trim() : '';
          const cleanNationalId = cleaned.nationalId ? String(cleaned.nationalId).trim() : '';
          const cleanWorkerNum = cleaned.workerNumber ? String(cleaned.workerNumber).trim() : '';

          // Match by iqamaNumber OR nationalId OR workerNumber in our dynamic tracker
          const existingWorkerIndex = importedWorkersTracker.findIndex(w => {
            const wIqama = w.iqamaNumber ? String(w.iqamaNumber).trim() : '';
            const wNational = w.nationalId ? String(w.nationalId).trim() : '';
            const wNum = w.workerNumber ? String(w.workerNumber).trim() : '';

            if (cleanIqama && (wIqama === cleanIqama || wNational === cleanIqama)) return true;
            if (cleanNationalId && (wIqama === cleanNationalId || wNational === cleanNationalId)) return true;
            if (cleanWorkerNum && wNum === cleanWorkerNum) return true;

            return false;
          });

          if (existingWorkerIndex !== -1) {
            const existingWorker = importedWorkersTracker[existingWorkerIndex];
            const resolvedWorkerNumber = existingWorker.workerNumber || String(++currentMaxNum);
            
            batch.update(doc(db, 'workers', existingWorker.id), {
              ...cleaned,
              workerNumber: resolvedWorkerNumber,
              updatedAt: serverTimestamp()
            });

            // Update our tracker
            importedWorkersTracker[existingWorkerIndex] = {
              ...existingWorker,
              ...cleaned,
              workerNumber: resolvedWorkerNumber
            };
            updated++;
          } else {
            const nextNum = String(++currentMaxNum);
            const newDocRef = doc(collection(db, 'workers'));
            batch.set(newDocRef, {
              ...cleaned,
              workerNumber: nextNum,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: user.uid
            });

            // Add to tracker
            importedWorkersTracker.push({
              id: newDocRef.id,
              ...cleaned,
              workerNumber: nextNum
            } as any);
            added++;
          }
        }
        await batch.commit();
      }
      
      alert(`تمت العملية بنجاح: إضافة ${added} عامل جديد وتحديث ${updated} عامل موجود`);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'workers');
    }
  };

  const handleSaveCompanyDriver = async (
    data: Partial<CompanyDriver>,
    busReassignment?: { oldBusNumber?: string; replacedBusLocation?: string }
  ) => {
    try {
      if (editingCompanyDriver && editingCompanyDriver.driverClassification === 'خروج نهائي') {
        throw new Error('لا يمكن إجراء أي تعديل على هذا السائق بعد تصنيفه كـ "خروج نهائي".');
      }

      const cleaned = cleanData(data);
      const cleanIqama = cleaned.iqamaNumber ? String(cleaned.iqamaNumber).trim() : '';
      const cleanBorder = cleaned.borderNumber ? String(cleaned.borderNumber).trim() : '';

      if (cleanIqama) {
        const dup = companyDrivers.find(d => 
          d.id !== editingCompanyDriver?.id && 
          d.iqamaNumber && 
          String(d.iqamaNumber).trim() === cleanIqama
        );
        if (dup) {
          throw new Error(`رقم الإقامة (${cleanIqama}) مسجل مسبقاً للسائق: "${dup.fullName}" ولا يمكن تكراره.`);
        }
      }

      if (cleanBorder) {
        const dup = companyDrivers.find(d => 
          d.id !== editingCompanyDriver?.id && 
          d.borderNumber && 
          String(d.borderNumber).trim() === cleanBorder
        );
        if (dup) {
          throw new Error(`رقم الحدود (${cleanBorder}) مسجل مسبقاً للسائق: "${dup.fullName}" ولا يمكن تكراره.`);
        }
      }

      const nowIso = new Date().toISOString();
      const finalStatus = cleaned.status || 'نشط';
      const finalStatusDate = cleaned.statusUpdatedAt || nowIso;

      // Auto classify based on monitoring match and operational location (School Transport vs Labor Transport vs Syria/Yemen/Umrah)
      const finalClassification = getDriverClassification({
        iqamaNumber: cleanIqama,
        driverClassification: cleaned.driverClassification,
        workplace: cleaned.workplace,
        responseType: cleaned.responseType,
        notes: cleaned.notes
      }, workers);

      const finalWorkplace = cleaned.workplace || (finalClassification === 'النقل المدرسي' ? 'النقل المدرسي (ينبع / محايل عسير / القصيم)' : finalClassification);

      if (editingCompanyDriver) {
        const targetId = editingCompanyDriver.id;
        const previousSnapshot: Record<string, any> = {
          fullName: editingCompanyDriver.fullName || '',
          iqamaNumber: editingCompanyDriver.iqamaNumber || '',
          borderNumber: editingCompanyDriver.borderNumber || '',
          mobileNumber: editingCompanyDriver.mobileNumber || '',
          nationality: editingCompanyDriver.nationality || '',
          driverType: editingCompanyDriver.driverType || 'مقيم',
          driverClassification: editingCompanyDriver.driverClassification || 'نقل عمال',
          workplace: editingCompanyDriver.workplace || '',
          busNumber: editingCompanyDriver.busNumber || '',
          status: editingCompanyDriver.status || 'نشط',
          statusUpdatedAt: editingCompanyDriver.statusUpdatedAt || finalStatusDate,
          notes: editingCompanyDriver.notes || '',
          exitReentryVisa: Boolean(editingCompanyDriver.exitReentryVisa),
          exitReentryVisaExpiry: editingCompanyDriver.exitReentryVisaExpiry || '',
          exitReentryVisaNotes: editingCompanyDriver.exitReentryVisaNotes || ''
        };

        const visaChanged = (
          focusDriverVisaOnOpen ||
          Boolean(cleaned.exitReentryVisa) !== Boolean(editingCompanyDriver.exitReentryVisa) ||
          (cleaned.exitReentryVisaExpiry || '') !== (editingCompanyDriver.exitReentryVisaExpiry || '') ||
          (cleaned.exitReentryVisaNotes || '') !== (editingCompanyDriver.exitReentryVisaNotes || '')
        );

        await updateDoc(doc(db, 'company_drivers', targetId), {
          ...cleaned,
          driverClassification: finalClassification,
          workplace: finalWorkplace,
          serialNumber: editingCompanyDriver.serialNumber || (companyDrivers.findIndex(d => d.id === targetId) + 1),
          status: finalStatus,
          statusUpdatedAt: finalStatusDate,
          updatedAt: serverTimestamp()
        });

        const oldBusOp = (busReassignment?.oldBusNumber || '').trim();
        const destLoc = (busReassignment?.replacedBusLocation || '').trim();
        let movedBusRecord: { id: string; previousLocation: string; previousNotes: string } | null = null;
        if (oldBusOp && destLoc) {
          const oldBus = buses.find(b => b.operationalNumber.trim() === oldBusOp);
          if (oldBus) {
            movedBusRecord = {
              id: oldBus.id,
              previousLocation: oldBus.location || '',
              previousNotes: oldBus.notes || ''
            };
            let oldBusNotes = oldBus.notes || '';
            if (oldBus.location !== destLoc) {
              const today = new Date();
              const dateStr = today.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
              const historyHeader = "--- سجل المواقع السابقة ---";
              let nextIndex = 1;
              if (oldBusNotes.includes(historyHeader)) {
                const historyPart = oldBusNotes.split(historyHeader)[1];
                const matches = historyPart.match(/\d+-\s/g);
                if (matches) nextIndex = matches.length + 1;
              }
              const logEntry = `${nextIndex}- تم تغيير الموقع في ${dateStr} من: ${oldBus.location || 'في الشركة'} (نُقلت إلى ${destLoc} بعد استبدال حافلة السائق ${cleaned.fullName || editingCompanyDriver.fullName})`;
              if (!oldBusNotes.includes(historyHeader)) {
                oldBusNotes = oldBusNotes ? `${oldBusNotes}\n\n${historyHeader}\n${logEntry}` : `${historyHeader}\n${logEntry}`;
              } else {
                oldBusNotes = `${oldBusNotes}\n${logEntry}`;
              }
            }
            await updateDoc(doc(db, 'buses', oldBus.id), {
              location: destLoc,
              notes: oldBusNotes,
              updatedAt: serverTimestamp()
            });
          }
        }

        showToast({
          message: visaChanged ? 'تم حفظ التأشيرة' : 'تم تحديث بيانات السائق',
          onUndo: async () => {
            await updateDoc(doc(db, 'company_drivers', targetId), {
              ...previousSnapshot,
              updatedAt: serverTimestamp()
            });
            if (movedBusRecord) {
              await updateDoc(doc(db, 'buses', movedBusRecord.id), {
                location: movedBusRecord.previousLocation,
                notes: movedBusRecord.previousNotes,
                updatedAt: serverTimestamp()
              });
            }
          }
        });
      } else {
        // Find highest existing serialNumber to assign the next sequential non-repeating number starting from 1
        const serials = companyDrivers
          .map(d => Number(d.serialNumber))
          .filter(n => !isNaN(n) && isFinite(n) && n > 0);
        const maxSerial = serials.length > 0 ? Math.max(...serials) : 0;
        const nextSerial = maxSerial + 1;

        const createdRef = await addDoc(collection(db, 'company_drivers'), {
          ...cleaned,
          driverClassification: finalClassification,
          workplace: finalWorkplace,
          serialNumber: nextSerial,
          status: finalStatus,
          statusUpdatedAt: finalStatusDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid
        });

        showToast({
          message: cleaned.exitReentryVisa ? 'تم حفظ التأشيرة' : 'تم تحديث بيانات السائق',
          onUndo: async () => {
            await deleteDoc(doc(db, 'company_drivers', createdRef.id));
          }
        });
      }
      setIsCompanyDriverFormOpen(false);
      setEditingCompanyDriver(null);
      setFocusDriverVisaOnOpen(false);
    } catch (error) {
      if (error instanceof Error && (error.message.includes('مسجل مسبقاً') || error.message.includes('خروج نهائي'))) {
        throw error;
      }
      showToast({
        message: 'تعذّر الحفظ، حاول مرة أخرى',
        variant: 'error',
        onRetry: () => handleSaveCompanyDriver(data)
      });
      handleFirestoreError(error, OperationType.WRITE, 'company_drivers');
    }
  };

  const handleSyncCompanyDriversWithMonitoring = async () => {
    try {
      if (!companyDrivers.length || !workers.length) {
        alert('لا توجد بيانات كافية للمزامنة (تأكد من وجود سجلات للسائقين وسجلات في الرقابة والمتابعة).');
        return;
      }

      let updatedCount = 0;
      let schoolCount = 0;
      let laborCount = 0;
      let umrahCount = 0;
      const today = new Date().toISOString().split('T')[0];
      const updates: Array<{ id: string; data: Record<string, any> }> = [];

      for (const driver of companyDrivers) {
        // السائق المصنف خروج نهائي مقفل ومستثنى من المزامنة
        if (driver.driverClassification === 'خروج نهائي') continue;

        const matchedWorker = getMatchingWorkerByIqama<Worker>(driver, workers);
        const resolvedClass = getDriverClassification(driver, workers, today);
        
        let driverChanged = false;
        const driverUpdates: Record<string, any> = {};

        // 1. Classification update (عمرة if work ended, نقل مدرسي vs نقل عمال vs دولي)
        if (driver.driverClassification !== resolvedClass) {
          driverUpdates.driverClassification = resolvedClass;
          driverChanged = true;
        }

        // 2. Monitoring worker specific updates if matched
        if (matchedWorker) {
          const isEnded = Boolean(matchedWorker.endDate && matchedWorker.endDate.trim() && matchedWorker.endDate < today);
          const targetWp = isEnded ? 'عمرة' : (matchedWorker.workplace || resolvedClass);
          if (driver.workplace !== targetWp) {
            driverUpdates.workplace = targetWp;
            driverChanged = true;
          }
          const busNum = matchedWorker.assignedBusOperationalNumber || matchedWorker.assignedBusPlateNumber;
          if (busNum && !driver.busNumber) {
            driverUpdates.busNumber = busNum;
            driverChanged = true;
          }
          if (matchedWorker.mobileNumber && !driver.mobileNumber) {
            driverUpdates.mobileNumber = matchedWorker.mobileNumber;
            driverChanged = true;
          }
        } else {
          // For drivers not in monitoring but located in School Transport areas
          if (isSchoolTransportLocation(driver.workplace) || isSchoolTransportLocation(driver.notes)) {
            if (driver.driverClassification !== 'النقل المدرسي') {
              driverUpdates.driverClassification = 'النقل المدرسي';
              driverChanged = true;
            }
          }
        }

        if (driverChanged) {
          driverUpdates.updatedAt = serverTimestamp();
          updates.push({ id: driver.id, data: driverUpdates });
          if (resolvedClass === 'النقل المدرسي') schoolCount++;
          else if (resolvedClass === 'نقل عمال') laborCount++;
          else if (resolvedClass === 'عمرة') umrahCount++;
          updatedCount++;
        }
      }

      if (updates.length > 0) {
        const CHUNK_SIZE = 250;
        for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
          const chunk = updates.slice(i, i + CHUNK_SIZE);
          const chunkBatch = writeBatch(db);
          for (const item of chunk) {
            chunkBatch.update(doc(db, 'company_drivers', item.id), item.data);
          }
          await chunkBatch.commit();
        }
        alert(`تمت مزامنة وتحديث بيانات السائقين بنجاح!
• إجمالي السائقين المحدثين: ${updatedCount} سائق
• تصنيف العمرة (منتهي عمله بالرقابة / عمرة): ${umrahCount}
• تصنيف النقل المدرسي (ينبع - محايل عسير - القصيم): ${schoolCount}
• تصنيف نقل العمال: ${laborCount}`);
      } else {
        alert('كافة بيانات السائقين متزامنة ومطابقة تماماً لسجلات الرقابة والمتابعة ومواقع النقل المدرسي، لا توجد تحديثات جديدة مطلوبة.');
      }
    } catch (error) {
      console.error('Error syncing company drivers with monitoring:', error);
      alert('حدث خطأ أثناء مزامنة السائقين مع الرقابة والمتابعة: ' + (error instanceof Error ? error.message : String(error)));
    }
  };

  const handleSaveDriverResponse = async (data: Omit<DriverResponse, 'id'>) => {
    try {
      const targetDriver = companyDrivers.find(d => d.id === data.driverId || d.serialNumber === data.driverSerialNumber);
      if (targetDriver && targetDriver.driverClassification === 'خروج نهائي') {
        alert('لا يمكن تسجيل رد لسائق مصنف كـ "خروج نهائي". الحساب مقفل ومستبعد من العمليات التشغيلية.');
        return;
      }

      const cleaned = cleanData(data);
      await addDoc(collection(db, 'driver_responses'), {
        ...cleaned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user?.uid
      });

      // Background sync to Google Sheet if configured
      getGoogleSheetSettings().then(settings => {
        if (settings.webhookUrl) {
          syncResponseToGoogleSheet(settings.webhookUrl, {
            driverSerialNumber: cleaned.driverSerialNumber,
            driverName: cleaned.driverName,
            busNumber: cleaned.busNumber,
            responseType: cleaned.responseType,
            notes: cleaned.notes,
            createdDate: cleaned.createdDate
          }).catch(e => console.warn('Background Google Sheet sync warning:', e));
        }
      }).catch(() => {});

      alert('تم تسجيل الرد وتنزيله في بطاقة السائق بنجاح.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'driver_responses');
    }
  };

  const handleDeleteDriverResponse = async (id: string) => {
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId) {
      const invalidIdErr = new Error('معرّف الرد غير صالح أو مفقود');
      console.error('Error deleting driver response:', invalidIdErr);
      throw invalidIdErr;
    }

    const deletedResponse = driverResponses.find(r => r.id === cleanId);

    try {
      await deleteDoc(doc(db, 'driver_responses', cleanId));
      setDriverResponses(prev => prev.filter(r => r.id !== cleanId));

      showToast({
        message: 'تم حذف الرد',
        onUndo: deletedResponse
          ? async () => {
              const { id: _ignored, ...rest } = deletedResponse;
              await setDoc(doc(db, 'driver_responses', cleanId), cleanData(rest));
              setDriverResponses(prev => {
                if (prev.some(r => r.id === cleanId)) return prev;
                const next = [deletedResponse, ...prev];
                next.sort((a, b) => {
                  const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || a.createdDate || 0).getTime();
                  const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || b.createdDate || 0).getTime();
                  return timeB - timeA;
                });
                return next;
              });
            }
          : undefined
      });
    } catch (error) {
      console.error('Failed to delete driver response:', error);
      handleFirestoreError(error, OperationType.DELETE, `driver_responses/${cleanId}`);
    }
  };

  const handleUpdateCompanyDriverStatus = async (id: string, newStatus: DriverStatus, reason?: string) => {
    const prevDriver = companyDrivers.find(d => d.id === id);
    const previousSnapshot: Record<string, any> = prevDriver
      ? {
          status: prevDriver.status || 'نشط',
          statusReason: prevDriver.statusReason || '',
          driverClassification: prevDriver.driverClassification || 'نقل عمال',
          workplace: prevDriver.workplace || '',
          busNumber: prevDriver.busNumber || '',
          finalExitReason: prevDriver.finalExitReason || '',
          finalExitDate: prevDriver.finalExitDate || '',
          statusUpdatedAt: prevDriver.statusUpdatedAt || new Date().toISOString()
        }
      : { status: 'نشط' };

    try {
      const isFinal = newStatus === 'خروج نهائي' || newStatus === 'مستبعد';
      const updateData: any = {
        status: isFinal ? 'خروج نهائي' : newStatus,
        statusUpdatedAt: new Date().toISOString(),
        updatedAt: serverTimestamp()
      };
      if (reason !== undefined) {
        updateData.statusReason = reason;
      }
      if (isFinal) {
        updateData.driverClassification = 'خروج نهائي';
        updateData.workplace = 'خروج نهائي';
        updateData.busNumber = '';
        if (reason) {
          updateData.finalExitReason = reason;
        }
        updateData.finalExitDate = new Date().toISOString();
      }
      await updateDoc(doc(db, 'company_drivers', id), updateData);

      showToast({
        message: 'تم حفظ الحالة',
        onUndo: async () => {
          await updateDoc(doc(db, 'company_drivers', id), {
            ...previousSnapshot,
            updatedAt: serverTimestamp()
          });
        }
      });
    } catch (error) {
      showToast({
        message: 'تعذّر الحفظ، حاول مرة أخرى',
        variant: 'error',
        onRetry: () => handleUpdateCompanyDriverStatus(id, newStatus, reason)
      });
      handleFirestoreError(error, OperationType.UPDATE, 'company_drivers');
    }
  };

  const handleDeleteCompanyDriver = async (id: string) => {
    setPendingDeletedDriverIds(prev => (prev.includes(id) ? prev : [...prev, id]));

    showToast({
      message: 'تم نقل السائق إلى الأرشيف',
      onUndo: () => {
        setPendingDeletedDriverIds(prev => prev.filter(x => x !== id));
      },
      onExpire: async () => {
        try {
          await deleteDoc(doc(db, 'company_drivers', id));
        } catch (error) {
          setPendingDeletedDriverIds(prev => prev.filter(x => x !== id));
          showToast({
            message: 'تعذّر الحفظ، حاول مرة أخرى',
            variant: 'error',
            onRetry: async () => {
              await deleteDoc(doc(db, 'company_drivers', id));
            }
          });
          handleFirestoreError(error, OperationType.DELETE, 'company_drivers');
        } finally {
          setPendingDeletedDriverIds(prev => prev.filter(x => x !== id));
        }
      }
    });
  };

  const handleDeleteAllCompanyDrivers = async () => {
    try {
      const chunkSize = 500;
      for (let i = 0; i < companyDrivers.length; i += chunkSize) {
        const chunk = companyDrivers.slice(i, i + chunkSize);
        const batch = writeBatch(db);
        for (const driver of chunk) {
          batch.delete(doc(db, 'company_drivers', driver.id));
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'company_drivers');
    }
  };

  const handleImportCompanyDriversExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { parseCompanyDriversExcel } = await import('./lib/excelService');
      const data = await parseCompanyDriversExcel(file, workers);
      let added = 0;
      let updated = 0;

      let importedDriversTracker = [...companyDrivers];
      let currentMaxSerial = companyDrivers.reduce((max, d) => Math.max(max, Number(d.serialNumber) || 0), 0);
      const chunkSize = 500;
      for (let i = 0; i < data.length; i += chunkSize) {
        const chunk = data.slice(i, i + chunkSize);
        const batch = writeBatch(db);

        for (const driverData of chunk) {
          const cleaned = cleanData(driverData);
          const cleanIqama = cleaned.iqamaNumber ? String(cleaned.iqamaNumber).trim() : '';
          const cleanBorder = cleaned.borderNumber ? String(cleaned.borderNumber).trim() : '';
          const cleanName = cleaned.fullName ? String(cleaned.fullName).trim() : '';

          const existingIndex = importedDriversTracker.findIndex(d => {
            const dIqama = d.iqamaNumber ? String(d.iqamaNumber).trim() : '';
            const dBorder = d.borderNumber ? String(d.borderNumber).trim() : '';
            const dName = d.fullName ? String(d.fullName).trim() : '';

            if (cleanIqama && dIqama && dIqama === cleanIqama) return true;
            if (cleanBorder && dBorder && dBorder === cleanBorder) return true;
            if (cleanName && dName && dName === cleanName) return true;
            return false;
          });

          if (existingIndex !== -1) {
            const existingDriver = importedDriversTracker[existingIndex];
            const resolvedSerial = existingDriver.serialNumber || ++currentMaxSerial;
            batch.update(doc(db, 'company_drivers', existingDriver.id), {
              ...cleaned,
              serialNumber: resolvedSerial,
              updatedAt: serverTimestamp()
            });
            importedDriversTracker[existingIndex] = {
              ...existingDriver,
              ...cleaned,
              serialNumber: resolvedSerial
            };
            updated++;
          } else {
            const nextSerial = ++currentMaxSerial;
            const newDocRef = doc(collection(db, 'company_drivers'));
            batch.set(newDocRef, {
              ...cleaned,
              serialNumber: nextSerial,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: user.uid
            });
            importedDriversTracker.push({
              id: newDocRef.id,
              ...cleaned,
              serialNumber: nextSerial
            } as any);
            added++;
          }
        }
        await batch.commit();
      }

      alert(`تم استيراد سائقي الشركة بنجاح: إضافة ${added} سائق جديد وتحديث ${updated} سائق موجود.`);
      e.target.value = '';
    } catch (error) {
      console.error('Error importing company drivers:', error);
      alert('حدث خطأ أثناء استيراد ملف إكسل للسائقين: ' + (error instanceof Error ? error.message : String(error)));
    }
  };

  const handleGeneratePdf = async (title: string, data: Bus[]) => {
    const locationCounts = data.reduce((acc: any, b) => {
      acc[b.location] = (acc[b.location] || 0) + 1;
      return acc;
    }, {});

    setReportConfig({
      title,
      buses: data,
      stats: {
        'إجمالي الحافلات': data.length,
        'عدد المواقع': Object.keys(locationCounts).length,
        'أحدث موديل': Math.max(...data.map(b => Number(b.model) || 0)),
        'بانتظار الصيانة': data.filter(b => b.technicalStatus?.includes('صيانة')).length
      }
    });

    // Wait for state to reflect in hidden element
    setTimeout(async () => {
      const { generatePdf } = await import('./lib/pdfService');
      await generatePdf('pdf-report', `${title}.pdf`);
    }, 500);
  };

  const handleGenerateWorkerPdf = async (title: string, data: Worker[]) => {
    const today = new Date().toISOString().split('T')[0];
    const activeData = data.filter(w => !w.endDate || w.endDate >= today);
    
    const clientCounts = activeData.reduce((acc: any, w) => {
      acc[w.clientName] = (acc[w.clientName] || 0) + 1;
      return acc;
    }, {});

    setReportConfig({
      title,
      workers: data, // Keep all data for the list
      stats: {
        'إجمالي العمال (النشطين)': activeData.length,
        'عدد العملاء النشطين': Object.keys(clientCounts).length,
        'مواقع العمل النشطة': Array.from(new Set(activeData.map(w => w.workplace))).length,
        'شركات الاستقدام النشطة': Array.from(new Set(activeData.map(w => w.recruitmentCompany))).length
      }
    });

    setTimeout(async () => {
      const { generatePdf } = await import('./lib/pdfService');
      await generatePdf('pdf-report', `${title}.pdf`);
    }, 500);
  };

  const handleGenerateSalaryPdf = async (config: { title: string; subtitle?: string; fileName?: string; salaries: SalaryRecord[]; stats: any }) => {
    setReportConfig({
      title: config.title,
      subtitle: config.subtitle,
      salaries: config.salaries,
      stats: config.stats
    });

    setTimeout(async () => {
      const { generatePdf } = await import('./lib/pdfService');
      await generatePdf('pdf-report', config.fileName || `${config.title}.pdf`);
    }, 500);
  };

  return (
    <Layout activeTab={activeTab} setActiveTab={setActiveTab} alerts={headerAlerts} driversVisaAlertCount={driversVisaAttentionCount}>
      <AnimatePresence mode="wait">
        <motion.div
           key={activeTab}
           initial={{ opacity: 0, x: 20 }}
           animate={{ opacity: 1, x: 0 }}
           exit={{ opacity: 0, x: -20 }}
           transition={{ duration: 0.2, ease: "easeInOut" }}
           className="w-full h-full"
        >
          {activeTab === 'dashboard' && (
            <Dashboard 
              buses={buses} 
              workers={workers} 
              profile={profile} 
              workersCount={activeWorkersCount}
              driverResponses={driverResponses}
              companyDrivers={visibleCompanyDrivers}
              reminderDays={visaReminderDays}
              isLoading={!busesLoaded || !workersLoaded}
              onOpenResponsePage={onOpenPublicResponsePage}
              onOpenAnnouncement={() => setIsAnnouncementModalOpen(true)}
              onNavigateToDrivers={() => setActiveTab('drivers')}
              onNavigateToExpiringVisas={isSuperAdmin ? () => {
                setDriversVisaFilterActive(true);
                setActiveTab('drivers');
              } : undefined}
              onNavigateToFleet={() => setActiveTab('fleet')}
              onNavigateToReports={isSuperAdmin ? () => setActiveTab('reports') : undefined}
              onNavigateToLocations={() => { setSelectedLocationForView(null); setActiveTab('locations'); }}
              onNavigateToLocation={(locName) => { setSelectedLocationForView(locName); setActiveTab('locations'); }}
            />
          )}
          {activeTab === 'locations' && (
            <WorkLocationsDashboard
              buses={buses}
              workers={workers}
              companyDrivers={visibleCompanyDrivers}
              isAdmin={isSuperAdmin}
              canEdit={canEdit}
              initialSelectedLocation={selectedLocationForView}
              onClearInitialLocation={() => setSelectedLocationForView(null)}
              onAddBus={canEdit ? () => { setEditingBus(null); setIsFormOpen(true); } : undefined}
              onEditBus={canEdit ? (bus) => { setEditingBus(bus); setIsFormOpen(true); } : undefined}
              onNavigateToFleet={() => setActiveTab('fleet')}
              onNavigateToDrivers={() => setActiveTab('drivers')}
            />
          )}
          {activeTab === 'fleet' && (
            <FleetList 
              buses={buses} 
              isAdmin={isSuperAdmin} 
              isSystemAdmin={isSuperAdmin}
              canEdit={canEdit}
              onAdd={canEdit ? () => { setEditingBus(null); setIsFormOpen(true); } : undefined}
              onEdit={canEdit ? (bus) => { setEditingBus(bus); setIsFormOpen(true); } : undefined}
              onDelete={isSuperAdmin ? handleDeleteBus : undefined}
              onDeleteAll={isSuperAdmin ? handleDeleteAllBuses : undefined}
              onImport={canEdit ? handleImportExcel : undefined}
              onExport={(data) => { void import('./lib/excelService').then(m => m.exportToExcel(data)); }}
              onGenerateFullPdf={(data) => handleGeneratePdf('تقرير أسطول الحافلات الشامل', data)}
              onGenerateFilteredPdf={(filtered) => handleGeneratePdf('تقرير أسطول الحافلات (بناءً على الفلترة)', filtered)}
              onGenerateBusPdf={(bus) => handleGeneratePdf(`تقرير تفصيلي للحافلة - ${bus.operationalNumber}`, [bus])}
            />
          )}
          {activeTab === 'salaries' && canEdit && (
            <SalaryList 
              workers={workers}
              salaries={salaries}
              companyDrivers={visibleCompanyDrivers}
              isAdmin={isSuperAdmin}
              onSaveSalary={handleSaveSalary}
              onUpdateSalary={handleUpdateSalary}
              onDeleteSalary={handleDeleteSalary}
              onBulkSalaryStatus={handleBulkSalaryStatus}
              onUndoBulkSalaryStatus={handleUndoBulkSalaryStatus}
              onExportExcel={(data, options?: SalaryExportOptions) => { void import('./lib/excelService').then(m => m.exportSalariesToExcel(data, options)); }}
              onGeneratePDF={handleGenerateSalaryPdf}
              onEditWorkerArchive={(targetWorker, historyId) => {
                setEditingWorker(targetWorker);
                setWorkerFormInitialTab('archive');
                setWorkerFormEditHistoryId(historyId || null);
                setIsWorkerFormOpen(true);
              }}
            />
          )}
          {activeTab === 'admin' && isSuperAdmin && <AdminPanel />}

          {activeTab === 'reports' && isSuperAdmin && (
            <AdministrativeReports 
              buses={buses}
              companyDrivers={visibleCompanyDrivers}
              workers={workers}
              driverResponses={driverResponses}
              profile={profile}
              isAdmin={isSuperAdmin}
              onNavigateToTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'drivers' && isSuperAdmin && (
            <CompanyDriversList 
              drivers={visibleCompanyDrivers}
              workers={workers}
              isAdmin={isSuperAdmin}
              isLoading={!driversLoaded}
              reminderDays={visaReminderDays}
              visaExpiringFilterActive={driversVisaFilterActive}
              onVisaExpiringFilterChange={setDriversVisaFilterActive}
              driverResponses={driverResponses}
              onOpenDriverResponse={(driver) => {
                setPrefilledResponseDriver(driver || null);
                setIsDriverResponseModalOpen(true);
              }}
              onOpenPublicResponsePage={onOpenPublicResponsePage}
              onDeleteDriverResponse={handleDeleteDriverResponse}
              onAdd={() => { setEditingCompanyDriver(null); setFocusDriverVisaOnOpen(false); setIsCompanyDriverFormOpen(true); }}
              onEdit={(driver) => { setEditingCompanyDriver(driver); setFocusDriverVisaOnOpen(false); setIsCompanyDriverFormOpen(true); }}
              onEditVisa={(driver) => { setEditingCompanyDriver(driver); setFocusDriverVisaOnOpen(true); setIsCompanyDriverFormOpen(true); }}
              onDelete={handleDeleteCompanyDriver}
              onDeleteAll={handleDeleteAllCompanyDrivers}
              onStatusChange={handleUpdateCompanyDriverStatus}
              onImport={handleImportCompanyDriversExcel}
              onExport={(data) => { void import('./lib/excelService').then(m => m.exportCompanyDriversToExcel(data, workers)); }}
              onSyncWithMonitoring={handleSyncCompanyDriversWithMonitoring}
            />
          )}

          {activeTab === 'monitoring' && (
            <WorkerList 
              workers={workers}
              isAdmin={isSuperAdmin}
              canEdit={canEdit}
              onAdd={canEdit ? () => { setEditingWorker(null); setIsWorkerFormOpen(true); } : undefined}
              onEdit={canEdit ? (w) => { setEditingWorker(w); setIsWorkerFormOpen(true); } : undefined}
              onDelete={isSuperAdmin ? handleDeleteWorker : undefined}
              onDeleteAll={isSuperAdmin ? handleDeleteAllWorkers : undefined}
              onImport={canEdit ? handleImportWorkersExcel : undefined}
              onExportExcel={(data) => { void import('./lib/excelService').then(m => m.exportWorkersToExcel(data)); }}
              onExportPdf={(data) => handleGenerateWorkerPdf('تقرير الرقابة والمتابعة - العمال', data)}
              onRenumberWorkers={isSuperAdmin ? handleRenumberWorkers : undefined}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {isFormOpen && (
        <BusForm 
          bus={editingBus} 
          onSave={handleSaveBus} 
          onClose={() => { setIsFormOpen(false); setEditingBus(null); }} 
        />
      )}

      {isWorkerFormOpen && (
        <WorkerForm 
          worker={editingWorker}
          allWorkers={workers}
          buses={buses}
          companyDrivers={companyDrivers}
          salaries={salaries}
          initialTab={workerFormInitialTab}
          initialEditHistoryId={workerFormEditHistoryId}
          onSave={handleSaveWorker}
          onClose={() => {
            setIsWorkerFormOpen(false);
            setEditingWorker(null);
            setWorkerFormInitialTab(undefined);
            setWorkerFormEditHistoryId(null);
          }}
        />
      )}

      {isCompanyDriverFormOpen && (
        <CompanyDriverFormModal 
          driver={editingCompanyDriver}
          existingDrivers={companyDrivers}
          buses={buses}
          workers={workers}
          isOpen={isCompanyDriverFormOpen}
          focusVisaField={focusDriverVisaOnOpen}
          onSave={handleSaveCompanyDriver}
          onClose={() => { setIsCompanyDriverFormOpen(false); setEditingCompanyDriver(null); setFocusDriverVisaOnOpen(false); }}
        />
      )}

      {isDriverResponseModalOpen && (
        <DriverResponseModal
          isOpen={isDriverResponseModalOpen}
          onClose={() => {
            setIsDriverResponseModalOpen(false);
            setPrefilledResponseDriver(null);
          }}
          drivers={companyDrivers}
          buses={buses}
          prefilledDriver={prefilledResponseDriver}
          onSave={handleSaveDriverResponse}
        />
      )}

      {/* Hidden report template for PDF generation */}
      <div style={{ position: 'absolute', left: '-9999px', top: 0 }}>
        {reportConfig && (
          <ReportTemplate 
            title={reportConfig.title} 
            subtitle={reportConfig.subtitle}
            buses={reportConfig.buses} 
            workers={reportConfig.workers}
            salaries={reportConfig.salaries}
            generatedBy={profile.displayName || 'مستخدم النظام'}
            stats={reportConfig.stats}
          />
        )}
      </div>

      {/* First-visit & On-demand Welcome Announcement Modal */}
      <WelcomeAnnouncementModal 
        forceOpen={isAnnouncementModalOpen}
        onClose={() => setIsAnnouncementModalOpen(false)}
      />
    </Layout>
  );
}

function isPublicResponseUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const urlParams = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  const pathname = window.location.pathname;
  return (
    urlParams.get('action') === 'driver-response' ||
    urlParams.get('action') === 'response' ||
    urlParams.get('mode') === 'response' ||
    urlParams.get('view') === 'response' ||
    urlParams.get('page') === 'response' ||
    hash === '#driver-response' ||
    hash === '#response' ||
    pathname.endsWith('/response')
  );
}

export default function App() {
  const [showPublicResponse, setShowPublicResponse] = useState(isPublicResponseUrl);

  useEffect(() => {
    const handleUrl = () => setShowPublicResponse(isPublicResponseUrl());
    window.addEventListener('popstate', handleUrl);
    window.addEventListener('hashchange', handleUrl);
    return () => {
      window.removeEventListener('popstate', handleUrl);
      window.removeEventListener('hashchange', handleUrl);
    };
  }, []);

  if (showPublicResponse) {
    return (
      <LogoProvider>
        <PublicDriverResponsePage 
          onBackToDashboard={() => {
            setShowPublicResponse(false);
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('action');
              url.searchParams.delete('mode');
              url.searchParams.delete('view');
              url.searchParams.delete('page');
              url.hash = '';
              window.history.pushState({}, '', url.pathname + (url.search ? url.search : ''));
            } catch {
              // ignore
            }
          }} 
        />
        <WelcomeAnnouncementModal />
      </LogoProvider>
    );
  }

  return (
    <ToastProvider>
      <AuthProvider>
        <LogoProvider>
          <AppContent 
            onOpenPublicResponsePage={() => {
              setShowPublicResponse(true);
              try {
                const url = new URL(window.location.href);
                url.searchParams.set('action', 'driver-response');
                window.history.pushState({}, '', url.pathname + '?' + url.searchParams.toString());
              } catch {
                // ignore
              }
            }} 
          />
        </LogoProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
