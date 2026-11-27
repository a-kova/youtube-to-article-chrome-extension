import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '../../assets/app.css';
import { GEMINI_MODEL } from '../../lib/constants';
import { getLedgerTotals, type LedgerTotals } from '../../lib/db';
import { PRICE_TABLE, PRICING_LAST_UPDATED } from '../../lib/pricing';
import { formatUsd } from '../../lib/pricing';
import { DEFAULT_SETTINGS, getSettings, LANGUAGE_OPTIONS, saveSettings } from '../../lib/settings';
import { PRESETS, type Preset, type Settings } from '../../lib/types';

function Options() {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [inp, setInp] = useState('');
  const [out, setOut] = useState('');
  const [saved, setSaved] = useState('');
  const [totals, setTotals] = useState<LedgerTotals>({ month: 0, allTime: 0 });

  useEffect(() => {
    getSettings().then((x) => {
      setS(x);
      setInp(x.priceOverride ? String(x.priceOverride.inputPer1M) : '');
      setOut(x.priceOverride ? String(x.priceOverride.outputPer1M) : '');
    });
    getLedgerTotals().then(setTotals).catch(() => {});
  }, []);

  const flash = (m: string) => {
    setSaved(m);
    setTimeout(() => setSaved(''), 2000);
  };

  const save = async () => {
    const i = parseFloat(inp);
    const o = parseFloat(out);
    const override = inp.trim() && out.trim() && i >= 0 && o >= 0 ? { inputPer1M: i, outputPer1M: o } : null;
    if ((inp.trim() || out.trim()) && !override) return flash('Enter both prices as non-negative numbers, or clear both.');
    await saveSettings({ ...s, apiKey: s.apiKey.trim(), priceOverride: override });
    flash('Saved');
  };

  return (
    <div class="options">
      <h1>YouTube to Article</h1>

      <label for="key">Gemini API key</label>
      <input id="key" type="password" style="width:100%" autocomplete="off" value={s.apiKey} placeholder="AIza…"
        onInput={(e) => setS({ ...s, apiKey: (e.target as HTMLInputElement).value })} />
      <p class="hint">Stored only in this browser (chrome.storage.local) and sent only to generativelanguage.googleapis.com. Get one at aistudio.google.com/apikey.</p>

      <label for="lang">Default article language</label>
      <select id="lang" value={s.language} onChange={(e) => setS({ ...s, language: (e.target as HTMLSelectElement).value })}>
        {LANGUAGE_OPTIONS.map((l) => <option value={l.code}>{l.label}</option>)}
      </select>
      <p class="hint">Used for new articles. You can pick a different language per video in the side panel.</p>

      <label for="preset">Default preset</label>
      <select id="preset" value={s.defaultPreset} onChange={(e) => setS({ ...s, defaultPreset: (e.target as HTMLSelectElement).value as Preset })}>
        {PRESETS.map((p) => <option value={p.id}>{p.label}</option>)}
      </select>

      <h2>Pricing</h2>
      <p class="hint">Model {GEMINI_MODEL}. Price table last updated {PRICING_LAST_UPDATED}. Cost of each call is frozen at generation time using the price in force that day.</p>
      <table>
        <thead><tr><th>Effective from</th><th>Input / 1M tokens</th><th>Output / 1M tokens</th></tr></thead>
        <tbody>
          {PRICE_TABLE.filter((r) => r.model === GEMINI_MODEL).map((r) => (
            <tr><td>{r.effectiveFrom}</td><td>${r.inputPer1M}</td><td>${r.outputPer1M}</td></tr>
          ))}
        </tbody>
      </table>
      <label>Override prices (USD per 1M tokens, applies to new generations)</label>
      <div class="row">
        <input type="number" step="0.01" min="0" placeholder="Input" value={inp} onInput={(e) => setInp((e.target as HTMLInputElement).value)} />
        <input type="number" step="0.01" min="0" placeholder="Output" value={out} onInput={(e) => setOut((e.target as HTMLInputElement).value)} />
      </div>
      <p class="hint">Leave both empty to use the table above.</p>

      <div class="row">
        <button class="primary" onClick={save}>Save</button>
        <span class="hint">{saved}</span>
      </div>

      <h2>Spend</h2>
      <p>This month <strong>{formatUsd(totals.month)}</strong> · All time <strong>{formatUsd(totals.allTime)}</strong></p>
    </div>
  );
}

render(<Options />, document.getElementById('root')!);
