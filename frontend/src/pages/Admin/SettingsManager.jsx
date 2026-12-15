import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { secureFetch } from '../../Auth/authApi';

const defaults = {
  marketplaceName: 'Huduma Quantum Market',
  currency: 'KES',
  taxRate: 0,
  shippingFee: 0,
  announcement: '',
  homeBannerTitle: '',
  homeBannerDescription: '',
  logoUrl: '',
  maintenanceMode: false,
  marketplaceAvailable: true,
  commissionRate: 5,
  commissionBasis: 'sale_excluding_discount',
};

async function readJson(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The settings request failed.');
  return data;
}

export default function SettingsManager() {
  const [settings, setSettings] = useState(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadSettings = useCallback(async () => {
    setError('');
    try {
      const data = await readJson(await secureFetch('/api/auth/admin/settings'));
      setSettings({ ...defaults, ...(data.settings || {}) });
    } catch (loadError) {
      setError(loadError.message || 'Unable to load marketplace settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadSettings, 0);
    return () => window.clearTimeout(timer);
  }, [loadSettings]);

  const update = (field, value) => setSettings((current) => ({ ...current, [field]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const data = await readJson(await secureFetch('/api/auth/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          marketplaceName: settings.marketplaceName,
          currency: settings.currency,
          taxRate: Number(settings.taxRate),
          shippingFee: Number(settings.shippingFee),
          announcement: settings.announcement,
          homeBannerTitle: settings.homeBannerTitle,
          homeBannerDescription: settings.homeBannerDescription,
          logoUrl: settings.logoUrl,
          maintenanceMode: settings.maintenanceMode,
          marketplaceAvailable: settings.marketplaceAvailable,
          commissionRate: Number(settings.commissionRate),
          commissionBasis: settings.commissionBasis,
        }),
      }));
      setSettings({ ...defaults, ...(data.settings || {}) });
      setNotice('Marketplace settings saved.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save marketplace settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <section className="panel"><div className="empty">Loading marketplace settings…</div></section>;

  return (
    <section className="panel settings-manager">
      <div className="panel-head"><div><h2>Marketplace settings</h2><p>Changes are stored in MongoDB. Secret payment credentials are not exposed here. Tax and shipping values are saved for future use; the current checkout does not apply them.</p></div></div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="note" role="status">{notice}</div>}
      <form className="settings-form" onSubmit={save}>
        <label>Marketplace name<input maxLength={100} required value={settings.marketplaceName} onChange={(event) => update('marketplaceName', event.target.value)} /></label>
        <label>Currency<select value={settings.currency} onChange={(event) => update('currency', event.target.value)}><option value="KES">KES — Kenyan Shilling</option></select></label>
        <label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={settings.taxRate} onChange={(event) => update('taxRate', event.target.value)} /></label>
        <label>Platform commission (%)<input type="number" min="0" max="100" step="0.01" value={settings.commissionRate} onChange={(event) => update('commissionRate', event.target.value)} /></label>
        <label>Commission basis<select value={settings.commissionBasis} onChange={(event) => update('commissionBasis', event.target.value)}><option value="sale_excluding_discount">Sale value excluding discounts</option><option value="sale">Gross sale value</option></select></label>
        <label>Shipping fee (KES)<input type="number" min="0" step="0.01" value={settings.shippingFee} onChange={(event) => update('shippingFee', event.target.value)} /></label>
        <label>Logo URL<input type="url" maxLength={2048} value={settings.logoUrl} onChange={(event) => update('logoUrl', event.target.value)} /></label>
        <label>Homepage banner title<input maxLength={160} value={settings.homeBannerTitle} onChange={(event) => update('homeBannerTitle', event.target.value)} /></label>
        <label className="settings-wide">Homepage banner description<textarea rows={3} maxLength={1000} value={settings.homeBannerDescription} onChange={(event) => update('homeBannerDescription', event.target.value)} /></label>
        <label className="settings-wide">Marketplace announcement<textarea rows={2} maxLength={500} value={settings.announcement} onChange={(event) => update('announcement', event.target.value)} /></label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.marketplaceAvailable} onChange={(event) => update('marketplaceAvailable', event.target.checked)} /> Marketplace available</label>
        <label className="settings-toggle"><input type="checkbox" checked={settings.maintenanceMode} onChange={(event) => update('maintenanceMode', event.target.checked)} /> Maintenance mode</label>
        <button className="primary" type="submit" disabled={saving}><Save size={15} />{saving ? 'Saving…' : 'Save settings'}</button>
      </form>
      <style>{`
        .settings-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; padding:18px; }
        .settings-form label { display:grid; gap:7px; color:var(--text-muted); font-size:13px; }
        .settings-form input:not([type=checkbox]), .settings-form select, .settings-form textarea { width:100%; padding:10px 12px; color:var(--text-main); background:var(--input-bg); border:1px solid var(--input-border); border-radius:9px; font:inherit; }
        .settings-form .settings-wide { grid-column:1/-1; }
        .settings-form .settings-toggle { display:flex; align-items:center; gap:9px; }
        .settings-form .primary { display:flex; align-items:center; justify-content:center; gap:8px; grid-column:1/-1; }
        @media(max-width:650px) { .settings-form { grid-template-columns:1fr; } .settings-form .settings-wide { grid-column:auto; } }
      `}</style>
    </section>
  );
}
