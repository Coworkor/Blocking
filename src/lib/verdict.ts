export function isPositiveVerdict(badge: string): boolean {
  const upper = String(badge || '').toUpperCase();
  return (
    upper.includes('SHIPPING') ||
    upper.includes('PMF') ||
    upper.includes('SUBSTANTIVE') ||
    upper.includes('PROCEED')
  );
}

export function verdictPillClass(badge: string): string {
  return isPositiveVerdict(badge) ? 'eth-pill-teal' : 'eth-pill-coral';
}

export function verdictBadgeDarkClass(badge: string): string {
  return isPositiveVerdict(badge)
    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
    : 'bg-[#ff4d00]/18 text-[#ffb499] border border-[#ff4d00]/40';
}
