import React, { useState, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  Filter, 
  Plus, 
  FileDown, 
  Upload, 
  Download, 
  MoreHorizontal,
  Edit,
  Trash2,
  X,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Wrench,
  XCircle,
  MinusCircle,
  Copy,
  Check
} from 'lucide-react';
import type { Bus } from '../types';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { normalizeBusLocation } from '../lib/locationUtils';
import { useDebounce } from '../lib/useDebounce';
import { EmptyState } from './EmptyState';

interface FleetListProps {
  buses: Bus[];
  isAdmin: boolean;
  isSystemAdmin?: boolean;
  canEdit?: boolean;
  onAdd?: () => void;
  onEdit?: (bus: Bus) => void;
  onDelete?: (id: string) => void;
  onDeleteAll?: () => void;
  onImport?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onExport: (data: Bus[]) => void;
  onGenerateFullPdf: (data: Bus[]) => void;
  onGenerateFilteredPdf: (buses: Bus[]) => void;
  onGenerateBusPdf: (bus: Bus) => void;
}

export const FleetList: React.FC<FleetListProps> = ({ 
  buses, 
  isAdmin, 
  isSystemAdmin,
  canEdit = isAdmin,
  onAdd, 
  onEdit, 
  onDelete, 
  onDeleteAll,
  onImport, 
  onExport,
  onGenerateFullPdf,
  onGenerateFilteredPdf,
  onGenerateBusPdf
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const [filters, setFilters] = useState({
    location: '',
    model: '',
    category: '',
    technicalStatus: '',
    color: '',
    seatsCount: ''
  });
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const locations = useMemo(() => Array.from(new Set(buses.map(b => normalizeBusLocation(b.location)))).filter(Boolean), [buses]);
  const categories = useMemo(() => Array.from(new Set(buses.map(b => b.category))).filter(Boolean), [buses]);
  const models = useMemo(() => Array.from(new Set(buses.map(b => b.model))).filter(Boolean).sort(), [buses]);
  const technicalStatuses = useMemo(() => Array.from(new Set(buses.map(b => b.technicalStatus))).filter(Boolean).sort(), [buses]);
  const busColors = useMemo(() => Array.from(new Set(buses.map(b => b.color))).filter(Boolean).sort(), [buses]);
  const seatsCounts = useMemo(() => Array.from(new Set(buses.map(b => b.seatsCount))).filter((s): s is number => s !== undefined && s !== null).sort((a, b) => a - b), [buses]);

  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    id: string | null;
    name?: string;
    isAll: boolean;
  }>({
    isOpen: false,
    id: null,
    isAll: false
  });
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimeoutRef = useRef<number | null>(null);

  React.useEffect(() => {
    if (!openMenuId) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('[data-bus-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  React.useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyValue = async (value: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedKey(key);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      setCopiedKey(null);
    }
  };

  const filteredBuses = useMemo(() => {
    const searchLower = debouncedSearchTerm.toLowerCase();
    return buses.filter(bus => {
      const busLoc = normalizeBusLocation(bus.location);
      const matchesSearch = 
        bus.operationalNumber.toLowerCase().includes(searchLower) ||
        bus.plateNumber.toLowerCase().includes(searchLower) ||
        (bus.serialNumber || '').toLowerCase().includes(searchLower) ||
        (bus.chassisNumber || '').toLowerCase().includes(searchLower) ||
        busLoc.toLowerCase().includes(searchLower) ||
        (bus.category || '').toLowerCase().includes(searchLower);
      
      const matchesLocation = !filters.location || busLoc === filters.location;
      const matchesModel = !filters.model || bus.model === filters.model;
      const matchesCategory = !filters.category || bus.category === filters.category;
      const matchesStatus = !filters.technicalStatus || bus.technicalStatus === filters.technicalStatus;
      const matchesColor = !filters.color || bus.color === filters.color;
      const matchesSeats = !filters.seatsCount || String(bus.seatsCount) === filters.seatsCount;

      return matchesSearch && matchesLocation && matchesModel && matchesCategory && matchesStatus && matchesColor && matchesSeats;
    });
  }, [buses, debouncedSearchTerm, filters]);

  // Reset to page 1 when search or filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearchTerm, filters]);

  const totalPages = Math.ceil(filteredBuses.length / itemsPerPage);

  const paginatedBuses = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredBuses.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredBuses, currentPage]);

  const getBusColorHex = (colorName: string) => {
    const c = (colorName || '').toLowerCase();
    if (c.includes('أحمر') || c.includes('احمر')) return '#ef4444'; // red-500
    if (c.includes('أزرق') || c.includes('ازرق')) return '#3b82f6'; // blue-500
    if (c.includes('أخضر') || c.includes('اخضر')) return '#22c55e'; // green-500
    if (c.includes('أصفر') || c.includes('اصفر')) return '#eab308'; // yellow-500
    if (c.includes('برتقالي')) return '#f97316'; // orange-500
    if (c.includes('رمادي')) return '#64748b'; // slate-500
    if (c.includes('أسود') || c.includes('اسود')) return '#0f172a'; // slate-900
    if (c.includes('أبيض') || c.includes('ابيض')) return '#f8fafc'; // slate-50
    if (c.includes('ذهبي')) return '#fbbf24'; // amber-400
    if (c.includes('فضي')) return '#94a3b8'; // slate-400
    if (c.includes('بني')) return '#78350f'; // amber-900
    if (c.includes('كحلي')) return '#1e3a8a'; // blue-900
    if (c.includes('نبيتي') || c.includes('خمري')) return '#7f1d1d'; // red-950
    if (c.includes('بنفسجي')) return '#a855f7'; // purple-500
    if (c.includes('وردي')) return '#ec4899'; // pink-500
    return null;
  };

  const getStatusMeta = (status: string) => {
    const s = (status || '').trim();
    if (!s || s === 'غير محدد') {
      return {
        hasStatus: false,
        barClass: 'bg-slate-200 dark:bg-slate-700',
        className: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        icon: <MinusCircle className="w-3 h-3 shrink-0" />,
        label: ''
      };
    }
    if (s.includes('ممتاز') || s.includes('جديد')) {
      return {
        hasStatus: true,
        barClass: 'bg-emerald-500',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
        icon: <CheckCircle2 className="w-3 h-3 shrink-0" />,
        label: s
      };
    }
    if (s.includes('جيد')) {
      return {
        hasStatus: true,
        barClass: 'bg-amber-500',
        className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
        icon: <AlertCircle className="w-3 h-3 shrink-0" />,
        label: s
      };
    }
    if (s.includes('صيانة')) {
      return {
        hasStatus: true,
        barClass: 'bg-orange-500',
        className: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
        icon: <Wrench className="w-3 h-3 shrink-0" />,
        label: s
      };
    }
    if (s.includes('متوقف') || s.includes('عطل')) {
      return {
        hasStatus: true,
        barClass: 'bg-red-500',
        className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
        icon: <XCircle className="w-3 h-3 shrink-0" />,
        label: s
      };
    }
    return {
      hasStatus: true,
      barClass: 'bg-slate-400 dark:bg-slate-500',
      className: 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
      icon: <MinusCircle className="w-3 h-3 shrink-0" />,
      label: s
    };
  };

  const getPlateTokens = (plate: string) => {
    const cleaned = (plate || '').trim().replace(/\s+/g, ' ');
    if (!cleaned) return [];
    const spaced = cleaned
      .replace(/([\u0621-\u064A])(\d)/g, '$1 $2')
      .replace(/(\d)([\u0621-\u064A])/g, '$1 $2')
      .replace(/([A-Za-z])(\d)/g, '$1 $2')
      .replace(/(\d)([A-Za-z])/g, '$1 $2')
      .replace(/(^|\s)([\u0621-\u064A]{2,3})(?=\s|$)/g, (_, lead: string, letters: string) => {
        return `${lead}${letters.split('').join(' ')}`;
      });
    return spaced.split(' ').filter(Boolean);
  };

  return (
    <div className="space-y-6 text-right" dir="rtl">
      {/* Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <span>سجل وإدارة</span>
            <span className="text-primary font-bold">أسطول الحافلات</span>
          </h2>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
              إجمالي الأسطول: <span className="text-emerald-700 dark:text-emerald-400 font-bold">{filteredBuses.length}</span> حافلة مسجلة
            </p>
            {totalPages > 1 && (
              <span className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 px-2.5 py-0.5 rounded-full font-bold">
                الصفحة {currentPage} من {totalPages}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && onImport && (
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2 bg-surface border border-border text-slate-900 dark:text-white rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
             >
              <Upload className="w-4 h-4 text-blue-600" />
              <span>استيراد Excel</span>
              <input type="file" ref={fileInputRef} onChange={onImport} className="hidden" accept=".xlsx, .xls, .csv" />
            </button>
          )}

          <button 
            onClick={() => onExport(filteredBuses)}
            className="flex items-center gap-2 px-4 py-2 bg-surface border border-border text-slate-900 dark:text-white rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
           >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>تصدير Excel</span>
          </button>

          <button 
            onClick={() => onGenerateFullPdf(filteredBuses)}
            className="flex items-center gap-2 px-4 py-2 bg-surface border border-border text-slate-900 dark:text-white rounded-xl text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
           >
            <FileDown className="w-4 h-4 text-red-600" />
            <span>تصدير PDF</span>
          </button>

          {canEdit && onAdd && (
            <button 
              onClick={onAdd}
              className="flex items-center gap-2 px-5 py-2 bg-primary text-white rounded-xl text-xs font-bold hover:bg-primary-hover transition-all shadow-sm shadow-primary/20 cursor-pointer"
             >
              <Plus className="w-4 h-4" />
              <span>إضافة حافلة جديدة</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-surface p-4 rounded-xl border border-border shadow-sm flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <div className="relative flex-1 group">
              <Search className={`absolute right-3 top-1/2 -translate-y-1/2 transition-colors w-4 h-4 ${searchTerm ? 'text-primary' : 'text-text-muted'}`} />
              <input 
                type="text" 
                placeholder="ابحث عن حافلة..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pr-10 pl-4 py-2.5 bg-background border border-border focus:border-primary rounded-lg outline-none transition-all text-sm font-medium shadow-sm"
              />
              {searchTerm && (
                <button 
                  onClick={() => setSearchTerm('')}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-red-500 transition-colors p-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button 
              onClick={() => setShowFilters(!showFilters)}
              className={`p-2.5 rounded-lg transition-all border flex items-center gap-2 ${showFilters ? 'bg-primary text-white border-primary shadow-sm' : 'bg-surface text-text-muted border-border hover:bg-background'}`}
            >
              <Filter className="w-5 h-5" />
              <span className="text-xs font-bold hidden md:block">الفلاتر المتقدمة</span>
            </button>
          </div>
          
          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-[13px] font-bold text-slate-600 dark:text-slate-300">مجال البحث:</span>
            <div className="flex flex-wrap gap-1.5">
              {['رقم التشغيل', 'رقم اللوحة', 'الرقم التسلسلي', 'رقم الهيكل', 'الموقع', 'الفئة'].map((field) => (
                <span 
                  key={field}
                  className={`text-[13px] px-2 py-0.5 rounded-full border transition-all ${
                    searchTerm ? 'bg-primary/10 text-primary border-primary/25 font-bold' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 font-medium'
                  }`}
                >
                  {field}
                </span>
              ))}
            </div>
          </div>
        </div>

        <AnimatePresence>
          {showFilters && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-border pt-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">موقع العمل</label>
                  <select 
                    value={filters.location}
                    onChange={(e) => setFilters(f => ({ ...f, location: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {locations.map(loc => <option key={loc} value={loc}>{loc}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">الموديل</label>
                  <select 
                    value={filters.model}
                    onChange={(e) => setFilters(f => ({ ...f, model: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {models.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">فئة الحافلة</label>
                  <select 
                    value={filters.category}
                    onChange={(e) => setFilters(f => ({ ...f, category: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">الحالة الفنية</label>
                  <select 
                    value={filters.technicalStatus}
                    onChange={(e) => setFilters(f => ({ ...f, technicalStatus: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {technicalStatuses.map(status => <option key={status} value={status}>{status}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">اللون</label>
                  <select 
                    value={filters.color}
                    onChange={(e) => setFilters(f => ({ ...f, color: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {busColors.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-text-muted mr-1">عدد المقاعد</label>
                  <select 
                    value={filters.seatsCount}
                    onChange={(e) => setFilters(f => ({ ...f, seatsCount: e.target.value }))}
                    className="w-full p-2 bg-background border border-border rounded-lg outline-none focus:border-primary text-sm shadow-sm"
                  >
                    <option value="">الكل</option>
                    {seatsCounts.map(count => <option key={count} value={String(count)}>{count} مقعد</option>)}
                  </select>
                </div>
              </div>
              <div className="flex justify-end mt-4">
                <button 
                  onClick={() => setFilters({ location: '', model: '', category: '', technicalStatus: '', color: '', seatsCount: '' })}
                  className="text-[11px] font-bold text-primary hover:underline"
                >
                  إعادة ضبط الفلاتر
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Cards Grid Section */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <AnimatePresence>
          {paginatedBuses.map((bus, index) => {
            const statusMeta = getStatusMeta(bus.technicalStatus);
            const busColorHex = getBusColorHex(bus.color);
            const plateTokens = getPlateTokens(bus.plateNumber);
            const serialValue = bus.serialNumber?.trim() || '';
            const chassisValue = bus.chassisNumber?.trim() || '';
            const serialCopyKey = `${bus.id}-serial`;
            const chassisCopyKey = `${bus.id}-chassis`;
            const isMenuOpen = openMenuId === bus.id;
            const metaItems: Array<{ key: string; content: React.ReactNode }> = [];
            if (bus.model?.trim()) {
              metaItems.push({ key: 'model', content: bus.model.trim() });
            }
            if (bus.category?.trim()) {
              metaItems.push({ key: 'category', content: bus.category.trim() });
            }
            if (bus.color?.trim()) {
              metaItems.push({
                key: 'color',
                content: (
                  <span className="inline-flex items-center gap-1.5">
                    {busColorHex && (
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                        style={{ backgroundColor: busColorHex }}
                      />
                    )}
                    <span>{bus.color.trim()}</span>
                  </span>
                )
              });
            }
            if (bus.seatsCount !== undefined && bus.seatsCount !== null) {
              metaItems.push({
                key: 'seats',
                content: <span className="tabular-nums">{bus.seatsCount} مقعد</span>
              });
            }

            return (
              <motion.div
                key={bus.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.16, delay: Math.min(index * 0.012, 0.15) }}
                className="group bg-surface rounded-2xl border border-border hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-md transition-all flex flex-col relative"
              >
                {/* Technical Status Top Strip */}
                <div
                  aria-hidden="true"
                  className={`h-1.5 w-full rounded-t-[15px] shrink-0 ${statusMeta.barClass}`}
                />

                {/* Card Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                  {/* Header: Operational Number + Larger Spaced Plate Number */}
                  <div className="flex items-baseline justify-between gap-3">
                    <h3
                      className="text-[28px] font-extrabold text-slate-900 dark:text-white group-hover:text-primary transition-colors leading-none tracking-tight tabular-nums shrink-0"
                      title={`رقم التشغيل: ${bus.operationalNumber}`}
                    >
                      {bus.operationalNumber}
                    </h3>

                    <div
                      className="flex flex-wrap items-baseline justify-end gap-x-2 text-lg font-bold text-slate-800 dark:text-slate-100 leading-tight min-w-0"
                      title={`رقم اللوحة: ${bus.plateNumber || '—'}`}
                    >
                      {plateTokens.length > 0 ? (
                        plateTokens.map((token, tokenIdx) => {
                          const isAscii = /^[\x00-\x7F]+$/.test(token);
                          return (
                            <span
                              key={`${bus.id}-plate-${tokenIdx}`}
                              dir={isAscii ? 'ltr' : undefined}
                              className={isAscii ? 'font-mono tracking-[0.14em] tabular-nums' : 'tracking-normal'}
                            >
                              {token}
                            </span>
                          );
                        })
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                  </div>

                  {/* Field Location + Conditional Technical Status Badge */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800 dark:text-slate-100 min-w-0">
                      <MapPin className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span className="truncate">{normalizeBusLocation(bus.location)}</span>
                    </div>

                    {statusMeta.hasStatus && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[13px] font-bold border whitespace-nowrap shrink-0 ${statusMeta.className}`}
                      >
                        {statusMeta.icon}
                        <span>{statusMeta.label}</span>
                      </span>
                    )}
                  </div>

                  {/* Serial & Chassis Row with Copy Buttons */}
                  <div className="grid grid-cols-2 gap-4 pt-3 border-t border-border/60">
                    <div className="min-w-0">
                      <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-0.5">الرقم التسلسلي</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          dir="ltr"
                          title={serialValue || '—'}
                          className="text-[13px] font-semibold text-slate-900 dark:text-white font-mono tabular-nums truncate min-w-0"
                        >
                          {serialValue || '—'}
                        </span>
                        {serialValue && (
                          <button
                            type="button"
                            onClick={() => handleCopyValue(serialValue, serialCopyKey)}
                            title={copiedKey === serialCopyKey ? 'تم النسخ' : 'نسخ الرقم التسلسلي'}
                            aria-label="نسخ الرقم التسلسلي"
                            className="p-1 rounded text-slate-500 hover:text-primary hover:bg-primary/10 transition-colors shrink-0 cursor-pointer"
                          >
                            {copiedKey === serialCopyKey ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-0.5">رقم الهيكل</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          dir="ltr"
                          title={chassisValue || '—'}
                          className="text-[13px] font-semibold text-slate-900 dark:text-white font-mono tabular-nums truncate min-w-0"
                        >
                          {chassisValue || '—'}
                        </span>
                        {chassisValue && (
                          <button
                            type="button"
                            onClick={() => handleCopyValue(chassisValue, chassisCopyKey)}
                            title={copiedKey === chassisCopyKey ? 'تم النسخ' : 'نسخ رقم الهيكل'}
                            aria-label="نسخ رقم الهيكل"
                            className="p-1 rounded text-slate-500 hover:text-primary hover:bg-primary/10 transition-colors shrink-0 cursor-pointer"
                          >
                            {copiedKey === chassisCopyKey ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Single Compact Metadata Row: Model · Category · Color · Seats */}
                  {metaItems.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 pt-1.5">
                      {metaItems.map((item, idx) => (
                        <React.Fragment key={item.key}>
                          {idx > 0 && (
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                          )}
                          <span className="whitespace-nowrap">{item.content}</span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>

                {/* Compact Card Footer */}
                <div className="px-4 sm:px-5 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 border-t border-border/60 rounded-b-[15px] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onGenerateBusPdf(bus)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-surface text-primary border border-primary/20 rounded-lg hover:bg-primary hover:text-white transition-colors text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>تقرير PDF</span>
                  </button>

                  {((canEdit && onEdit) || (isAdmin && onDelete)) && (
                    <div className="flex items-center gap-1">
                      {canEdit && onEdit && (
                        <button
                          type="button"
                          onClick={() => onEdit(bus)}
                          className="p-2 text-text-muted hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors cursor-pointer"
                          title="تعديل"
                          aria-label="تعديل الحافلة"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                      )}

                      {isAdmin && onDelete && (
                        <div className="relative" data-bus-menu>
                          <button
                            type="button"
                            onClick={() => setOpenMenuId(isMenuOpen ? null : bus.id)}
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label="خيارات أخرى"
                            title="المزيد"
                            className={`p-2 rounded-lg transition-colors cursor-pointer ${
                              isMenuOpen
                                ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                                : 'text-text-muted hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              className="absolute left-0 bottom-full mb-1.5 min-w-[140px] bg-surface border border-border rounded-xl shadow-lg py-1 z-30"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setDeleteModal({ isOpen: true, id: bus.id, name: bus.operationalNumber, isAll: false });
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>حذف الحافلة</span>
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {filteredBuses.length === 0 && (
        <EmptyState
          icon={Search}
          title="لا توجد حافلات مطابقة"
          description="جرّب تغيير الفلاتر أو كلمة البحث."
          actionLabel={(searchTerm || Object.values(filters).some(Boolean)) ? 'مسح الفلاتر' : undefined}
          onAction={() => {
            setSearchTerm('');
            setFilters({
              location: '',
              model: '',
              category: '',
              technicalStatus: '',
              color: '',
              seatsCount: ''
            });
          }}
        />
      )}

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between bg-surface p-4 rounded-xl border border-border shadow-sm">
          <div className="text-xs font-bold text-text-muted">
            عرض {Math.min((currentPage * itemsPerPage), filteredBuses.length)} من أصل {filteredBuses.length}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 text-text-muted hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <div className="rotate-180">
                <Download className="w-5 h-5 rotate-90" />
              </div>
            </button>
            
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum = currentPage;
                if (currentPage <= 3) pageNum = i + 1;
                else if (currentPage >= totalPages - 2) pageNum = totalPages - 4 + i;
                else pageNum = currentPage - 2 + i;
                
                if (pageNum <= 0 || pageNum > totalPages) return null;

                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`w-8 h-8 rounded-lg text-xs font-black transition-all ${
                      currentPage === pageNum 
                        ? 'bg-primary text-white shadow-md shadow-primary/20' 
                        : 'bg-background text-text-muted hover:bg-slate-100'
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-2 text-text-muted hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <Download className="w-5 h-5 -rotate-90" />
            </button>
          </div>
        </div>
      )}

      <DeleteConfirmModal 
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ ...deleteModal, isOpen: false })}
        onConfirm={() => {
          if (deleteModal.isAll) {
            onDeleteAll();
          } else if (deleteModal.id) {
            onDelete(deleteModal.id);
          }
        }}
        title={deleteModal.isAll ? "حذف جميع الحافلات" : "حذف حافلة"}
        message={deleteModal.isAll 
          ? "هل أنت متأكد من رغبتك في مسح كافة الحافلات من النظام؟" 
          : "هل أنت متأكد من حذف الحافلة رقم:"
        }
        itemName={deleteModal.name}
      />
    </div>
  );
};
