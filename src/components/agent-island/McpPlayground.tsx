import { useState } from 'react';
import { Play, Terminal } from 'lucide-react';

const PRESETS = [
  {
    label: 'search_blocking_corpus',
    method: 'tools/call',
    name: 'search_blocking_corpus',
    params: { name: 'search_blocking_corpus', arguments: { query: 'EIP-7702', limit: 3 } },
  },
  {
    label: 'get_protocol_telemetry',
    method: 'tools/call',
    name: 'get_protocol_telemetry',
    params: { name: 'get_protocol_telemetry', arguments: { query: 'Bittensor vs Virtuals' } },
  },
  {
    label: 'lookup_glossary_term',
    method: 'tools/call',
    name: 'lookup_glossary_term',
    params: { name: 'lookup_glossary_term', arguments: { query: 'http-402' } },
  },
  {
    label: 'resources/templates/list',
    method: 'resources/templates/list',
    name: undefined,
    params: {},
  },
  {
    label: 'get_site_overview',
    method: 'tools/call',
    name: 'get_site_overview',
    params: { name: 'get_site_overview', arguments: {} },
  },
] as const;

export default function McpPlayground() {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [statusLine, setStatusLine] = useState('Ready · MCP 2026-07-28');
  const [output, setOutput] = useState('');

  const runPreset = async (idx: number) => {
    const preset = PRESETS[idx];
    setSelectedIdx(idx);
    setLoading(true);
    setStatusLine(`POST /api/mcp (${preset.label})...`);
    const started = performance.now();

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': preset.method,
      };
      if (preset.name) headers['Mcp-Name'] = preset.name;

      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: preset.method,
          params: {
            ...preset.params,
            _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' },
          },
        }),
      });
      const elapsed = Math.round(performance.now() - started);
      const json = await res.json();
      setStatusLine(`HTTP ${res.status} · ${elapsed}ms`);
      setOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setStatusLine('Network error');
      setOutput(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="lg:col-span-4 border-t lg:border-t-0 lg:border-s border-white/10 bg-[#0d0d10] flex flex-col">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-mono text-xs text-white font-semibold">
          <Terminal className="size-3.5 text-[#38bdf8]" aria-hidden="true" />
          <span>Live MCP 2026-07-28 Playground</span>
        </div>
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col">
        <p className="font-mono text-[11px] text-zinc-400 leading-relaxed">
          Execute real stateless JSON-RPC 2.0 calls against <code className="text-zinc-200">/api/mcp</code> with header-parity enforcement.
        </p>

        <div className="space-y-1.5">
          {PRESETS.map((p, idx) => (
            <button
              key={p.label}
              type="button"
              disabled={loading}
              onClick={() => void runPreset(idx)}
              className={`w-full min-h-[34px] px-3 rounded-[2px] border flex items-center justify-between gap-2 font-mono text-[11px] cursor-pointer transition-colors disabled:opacity-50 ${
                selectedIdx === idx && output
                  ? 'border-[#38bdf8]/60 bg-[#38bdf8]/12 text-white'
                  : 'border-white/15 bg-white/[0.03] text-zinc-300 hover:bg-white/10'
              }`}
            >
              <span className="truncate">{p.label}</span>
              <Play className="size-3 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>

        <div className="flex-1 flex flex-col min-h-[200px] border border-white/15 bg-[#09090b] rounded-[2px] overflow-hidden">
          <div className="px-3 py-1.5 border-b border-white/10 font-mono text-[10px] text-zinc-400 flex items-center justify-between">
            <span>JSON-RPC RESPONSE</span>
            <span className="text-[#7dd3fc] tabular-nums">{statusLine}</span>
          </div>
          <pre className="p-3 overflow-auto font-mono text-[10px] leading-relaxed text-zinc-300 flex-1 max-h-[340px]">
            <code>{output || '// Click any preset tool above to execute live.'}</code>
          </pre>
        </div>
      </div>
    </aside>
  );
}
