export function wordTrim(text: string, maxChars: number): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxChars * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return base.replace(/[.,;:\-–—]+$/, '') + '…';
}

export function buildXIntentUrl(params: {
  kind: 'roast' | 'brief' | 'report';
  title: string;
  hook: string;
  url: string;
}): string {
  const cleanHook = wordTrim(params.hook, 110);
  const prefix =
    params.kind === 'roast'
      ? `🔥 ${params.title}\n\n"${cleanHook}"\n\nFull teardown on BLOCKING 👇`
      : params.kind === 'brief'
        ? `📊 Research Brief: ${params.title}\n\n${cleanHook}\n\nFull brief + risks:`
        : `📘 Deep Dive: ${params.title}\n\n${cleanHook}`;

  const intent = new URL('https://x.com/intent/tweet');
  intent.searchParams.set('text', prefix);
  intent.searchParams.set('url', params.url);
  intent.searchParams.set('via', 'blocking_net');
  return intent.toString();
}
