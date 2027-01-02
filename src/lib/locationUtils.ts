import type { Bus, CompanyDriver, DriverResponse } from '../types';

/**
 * Normalizes bus or worker location so that empty, 'غير محدد', or '( غير محدد )' becomes 'في الشركة'
 */
export const normalizeBusLocation = (loc?: string): string => {
  const trimmed = (loc || '').trim();
  if (
    !trimmed ||
    trimmed === 'غير محدد' ||
    trimmed === '( غير محدد )' ||
    trimmed === '(غير محدد)' ||
    trimmed === 'غير محددة' ||
    trimmed === '(غير محددة)' ||
    trimmed === '( غير محددة )' ||
    trimmed === '—' ||
    trimmed === '-' ||
    trimmed === 'لا يوجد' ||
    trimmed === '(لا يوجد)'
  ) {
    return 'في الشركة';
  }
  return trimmed;
};

/**
 * Determines whether a bus is currently in maintenance or out of service.
 */
export const isBusInMaintenance = (technicalStatus?: string): boolean => {
  const status = (technicalStatus || '').trim();
  return status.includes('صيانة') || status.includes('متوقف') || status.includes('عطل');
};

/**
 * Calculates technical readiness rate with one decimal place.
 * Never rounds up to 100% when at least one bus is in maintenance.
 */
export const calculateReadinessRate = (totalBuses: number, maintenanceBuses: number): number => {
  if (totalBuses <= 0) return 0;
  const ready = Math.max(0, totalBuses - maintenanceBuses);
  if (ready >= totalBuses) return 100;
  const raw = (ready / totalBuses) * 100;
  return Math.min(99.9, Math.round(raw * 10) / 10);
};

/**
 * Formats technical readiness percentage consistently across Dashboard and Reports.
 */
export const formatReadinessRate = (rate: number): string => {
  return rate >= 100 ? '100' : rate.toFixed(1);
};

/**
 * Computes the single canonical location distribution from fleet buses.
 * Used identically by both Dashboard and Operational Reports so location counts never diverge.
 */
export const getUnifiedBusLocationCounts = (buses: Bus[]): Record<string, number> => {
  return buses.reduce<Record<string, number>>((acc, bus) => {
    const loc = normalizeBusLocation(bus.location);
    acc[loc] = (acc[loc] || 0) + 1;
    return acc;
  }, {});
};

export const getUnifiedBusLocations = (
  buses: Bus[]
): Array<{ name: string; count: number; percentage: number }> => {
  const total = buses.length;
  const counts = getUnifiedBusLocationCounts(buses);
  return Object.entries(counts)
    .map(([name, count]) => ({
      name,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0
    }))
    .sort((a, b) => b.count - a.count);
};

/**
 * Copies Driver Responses to clipboard in TSV (Tab Separated Values) format
 * so that it can be directly pasted (Ctrl+V) into any Google Sheet with columns preserved.
 */
export const copyDriverResponsesToGoogleSheetsClipboard = (
  responses: DriverResponse[],
  drivers: CompanyDriver[] = []
): boolean => {
  try {
    const driverById = new Map<string, CompanyDriver>();
    const driverBySerial = new Map<number, CompanyDriver>();
    drivers.forEach(d => {
      if (d.id) driverById.set(d.id, d);
      if (d.serialNumber) driverBySerial.set(d.serialNumber, d);
    });

    const headers = [
      'الرقم المتسلسل',
      'اسم السائق',
      'رقم الإقامة',
      'رقم الحدود',
      'رقم الحافلة',
      'نوع الرد / الوجهة',
      'تاريخ ووقت التسجيل',
      'المسؤول عن التسجيل',
      'ملاحظات'
    ];

    const rows = responses.map(r => {
      const matchedDriver =
        (r.driverId && driverById.get(r.driverId)) ||
        (r.driverSerialNumber && driverBySerial.get(r.driverSerialNumber));
      const iqamaNumber = matchedDriver?.iqamaNumber || '';
      const borderNumber = matchedDriver?.borderNumber || '';

      let formattedDate = r.createdDate || '';
      if (!formattedDate && r.createdAt) {
        try {
          const d = r.createdAt?.toDate ? r.createdAt.toDate() : new Date(r.createdAt);
          formattedDate = d.toLocaleString('ar-SA');
        } catch {
          formattedDate = String(r.createdAt);
        }
      }
      return [
        r.driverSerialNumber,
        (r.driverName || '').replace(/[\t\n]/g, ' '),
        iqamaNumber.replace(/[\t\n]/g, ' '),
        borderNumber.replace(/[\t\n]/g, ' '),
        (r.busNumber || '').replace(/[\t\n]/g, ' '),
        (r.responseType || '').replace(/[\t\n]/g, ' '),
        (formattedDate || '').replace(/[\t\n]/g, ' '),
        (r.recordedBy || r.createdBy || '').replace(/[\t\n]/g, ' '),
        (r.notes || '').replace(/[\t\n]/g, ' ')
      ].join('\t');
    });

    const tsvContent = [headers.join('\t'), ...rows].join('\n');
    navigator.clipboard.writeText(tsvContent);
    return true;
  } catch (err) {
    console.error('Failed to copy to clipboard:', err);
    return false;
  }
};
