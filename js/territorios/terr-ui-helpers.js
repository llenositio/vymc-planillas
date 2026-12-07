export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info') {
  if (typeof window.mostrarToast === 'function') {
    window.mostrarToast(message, type);
    return;
  }

  const existing = document.getElementById('terr-toast-container');
  let container = existing;
  if (!container) {
    container = document.createElement('div');
    container.id = 'terr-toast-container';
    container.className = 'fixed top-16 right-4 z-[120] flex flex-col gap-2 max-w-xs pointer-events-none';
    document.body.appendChild(container);
  }

  const colors = {
    success: 'bg-emerald-700 text-white border-emerald-500',
    error: 'bg-rose-700 text-white border-rose-500',
    warning: 'bg-amber-500 text-slate-950 border-amber-400',
    info: 'bg-slate-900 text-white border-slate-700'
  };

  const toast = document.createElement('div');
  toast.className = `px-4 py-2.5 rounded-xl shadow-lg border text-xs font-bold transition-opacity duration-300 ${
    colors[type] || colors.info
  }`;
  toast.textContent = String(message ?? '');
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

export function getDistanceMeters(lat1, lon1, lat2, lon2) {
  if (
    [lat1, lon1, lat2, lon2].some(
      (v) => typeof v !== 'number' || Number.isNaN(v)
    )
  ) {
    return Infinity;
  }
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function daysAgo(dateStr) {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startDate = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffMs = startToday.getTime() - startDate.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatRelativeDate(dateStr) {
  const days = daysAgo(dateStr);
  if (days === null) return 'Nunca hecha';
  if (days === 0) return 'Hecha hoy';
  if (days === 1) return 'Hace 1 día';
  return `Hace ${days} días`;
}
export async function fetchAllRows(queryBuilderFn, pageSize = 1000) {
  const allRows = [];
  let from = 0;

  while (true) {
    const { data, error } = await queryBuilderFn().range(from, from + pageSize - 1);
    if (error) {
      console.error('fetchAllRows error:', error);
      break;
    }
    const rows = data || [];
    allRows.push(...rows);
    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}
