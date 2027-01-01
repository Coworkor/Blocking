export const LEGACY_SIGNAL_REDIRECTS: Readonly<Record<string, string>> = {
  'depin-gpu-farm-ohio-mac-minis': 'depin-registered-gpus-vs-infiniband-wall',
  'zk-toaster-l3-seed-round': 'zkml-70b-real-time-proof-theater',
};

export function resolveLegacySignalTarget(slug: string | undefined): string | null {
  if (!slug) return null;
  return LEGACY_SIGNAL_REDIRECTS[slug] ?? null;
}
