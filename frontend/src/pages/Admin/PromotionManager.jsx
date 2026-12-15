import { useCallback, useEffect, useState } from 'react';
import { Check, Pencil, Plus, RefreshCw, Tag, X } from 'lucide-react';
import { secureFetch } from '../../Auth/authApi';

const emptyPromotion = {
  code: '',
  name: '',
  description: '',
  discountType: 'percentage',
  discountValue: '10',
  minOrderAmount: '0',
  maxDiscountAmount: '',
  expiresAt: '',
  usageLimit: '',
  perCustomerLimit: '1',
  isActive: true,
};

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const localDateTimeValue = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

async function responseData(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The promotion request failed.');
  return data;
}

export default function PromotionManager() {
  const [promotions, setPromotions] = useState([]);
  const [summary, setSummary] = useState({ promotionCount: 0, redemptionCount: 0, discountTotal: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [draft, setDraft] = useState(emptyPromotion);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPromotions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ search: search.trim(), status });
      const data = await responseData(await secureFetch(`/api/admin/promotions?${params}`));
      setPromotions(Array.isArray(data.data) ? data.data : []);
      setSummary(data.summary || { promotionCount: 0, redemptionCount: 0, discountTotal: 0 });
    } catch (loadError) {
      setError(loadError.message || 'Unable to load promotions.');
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    const timer = window.setTimeout(loadPromotions, search.trim() ? 200 : 0);
    return () => window.clearTimeout(timer);
  }, [loadPromotions, search]);

  const resetForm = () => {
    setDraft(emptyPromotion);
    setEditingId('');
  };

  const editPromotion = (promotion) => {
    const expired = new Date(promotion.expiresAt) <= new Date();
    setDraft({
      code: promotion.code || '',
      name: promotion.name || '',
      description: promotion.description || '',
      discountType: promotion.discountType || 'percentage',
      discountValue: String(promotion.discountValue ?? ''),
      minOrderAmount: String(promotion.minOrderAmount ?? 0),
      maxDiscountAmount: promotion.maxDiscountAmount == null ? '' : String(promotion.maxDiscountAmount),
      expiresAt: localDateTimeValue(promotion.expiresAt),
      usageLimit: promotion.usageLimit == null ? '' : String(promotion.usageLimit),
      perCustomerLimit: promotion.perCustomerLimit == null ? '' : String(promotion.perCustomerLimit),
      isActive: !expired && promotion.isActive !== false,
    });
    setEditingId(String(promotion._id));
    setError('');
    setNotice('');
  };

  const savePromotion = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...draft,
        code: draft.code.trim().toUpperCase(),
        discountValue: Number(draft.discountValue),
        minOrderAmount: Number(draft.minOrderAmount),
        maxDiscountAmount: draft.discountType === 'percentage' && draft.maxDiscountAmount !== ''
          ? Number(draft.maxDiscountAmount)
          : null,
        expiresAt: new Date(draft.expiresAt).toISOString(),
        usageLimit: draft.usageLimit === '' ? null : Number(draft.usageLimit),
        perCustomerLimit: draft.perCustomerLimit === '' ? null : Number(draft.perCustomerLimit),
      };
      await responseData(await secureFetch(
        editingId ? `/api/admin/promotions/${editingId}` : '/api/admin/promotions',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      ));
      resetForm();
      await loadPromotions();
      setNotice(editingId ? 'Promotion updated.' : 'Promotion created.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save the promotion.');
    } finally {
      setBusy(false);
    }
  };

  const togglePromotion = async (promotion) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await responseData(await secureFetch(`/api/admin/promotions/${promotion._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !promotion.isActive }),
      }));
      await loadPromotions();
      setNotice(promotion.isActive ? 'Promotion deactivated.' : 'Promotion activated.');
    } catch (toggleError) {
      setError(toggleError.message || 'Unable to update promotion status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel promotion-panel">
      <header className="promotion-heading">
        <div><h2>Promotion management</h2><p>Create secure coupons and review real redemption totals.</p></div>
        <button className="secondary" type="button" onClick={loadPromotions} disabled={loading || busy}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>
      <div className="promotion-stats">
        <article><span>Promotions shown</span><strong>{summary.promotionCount}</strong></article>
        <article><span>Successful redemptions</span><strong>{summary.redemptionCount}</strong></article>
        <article><span>Total discounts granted</span><strong>{money(summary.discountTotal)}</strong></article>
      </div>
      {error && <div className="promotion-message error" role="alert">{error}</div>}
      {notice && <div className="promotion-message success" role="status">{notice}</div>}

      <form className="promotion-form" onSubmit={savePromotion}>
        <h3>{editingId ? 'Edit coupon' : 'Create coupon'}</h3>
        <div className="promotion-fields">
          <label>Coupon code
            <input required minLength={3} maxLength={32} pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,31}" value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value.toUpperCase() })} placeholder="WELCOME25" />
          </label>
          <label>Display name
            <input required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Welcome offer" />
          </label>
          <label>Description
            <input maxLength={300} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Optional promotion details" />
          </label>
          <label>Discount type
            <select value={draft.discountType} onChange={(event) => setDraft({ ...draft, discountType: event.target.value, maxDiscountAmount: '' })}>
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed KES amount</option>
            </select>
          </label>
          <label>{draft.discountType === 'percentage' ? 'Discount percentage' : 'Discount amount (KES)'}
            <input required type="number" min={draft.discountType === 'percentage' ? '0.01' : '1'} max={draft.discountType === 'percentage' ? '100' : '1000000'} step={draft.discountType === 'percentage' ? '0.01' : '1'} value={draft.discountValue} onChange={(event) => setDraft({ ...draft, discountValue: event.target.value })} />
          </label>
          <label>Minimum items subtotal (KES)
            <input required type="number" min="0" max="10000000" step="0.01" value={draft.minOrderAmount} onChange={(event) => setDraft({ ...draft, minOrderAmount: event.target.value })} />
          </label>
          {draft.discountType === 'percentage' && (
            <label>Maximum discount (KES, optional)
              <input type="number" min="1" max="1000000" step="1" value={draft.maxDiscountAmount} onChange={(event) => setDraft({ ...draft, maxDiscountAmount: event.target.value })} />
            </label>
          )}
          <label>Expires at
            <input required type="datetime-local" value={draft.expiresAt} onChange={(event) => setDraft({ ...draft, expiresAt: event.target.value })} />
          </label>
          <label>Total redemptions (blank = unlimited)
            <input type="number" min="1" max="10000000" step="1" value={draft.usageLimit} onChange={(event) => setDraft({ ...draft, usageLimit: event.target.value })} />
          </label>
          <label>Uses per customer (blank = unlimited)
            <input type="number" min="1" max="10000000" step="1" value={draft.perCustomerLimit} onChange={(event) => setDraft({ ...draft, perCustomerLimit: event.target.value })} />
          </label>
          <label className="promotion-active"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })} /> Active at checkout</label>
        </div>
        <div className="promotion-actions">
          <button className="primary" type="submit" disabled={busy}>
            {editingId ? <Pencil size={14} /> : <Plus size={14} />}
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Create coupon'}
          </button>
          {editingId && <button className="secondary" type="button" onClick={resetForm} disabled={busy}><X size={14} /> Cancel edit</button>}
        </div>
        <p className="promotion-hint">Percentage discounts use the discounted item subtotal and round to the nearest whole KES (half-KES rounds up); they never reduce shipping fees. Checkout revalidates the coupon and payment-eligible totals on the server.</p>
      </form>

      <div className="promotion-list">
        <div className="promotion-list-head">
          <h3>Coupons</h3>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search code or name" aria-label="Search promotions" />
          <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter promotions by status">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="expired">Expired</option>
            <option value="exhausted">Usage limit reached</option>
          </select>
        </div>
        {loading ? <p className="promotion-empty" role="status">Loading promotion data…</p> : promotions.length ? (
          promotions.map((promotion) => (
            <article className="promotion-item" key={promotion._id}>
              <span className="promotion-icon"><Tag size={18} /></span>
              <div className="promotion-copy">
                <div className="promotion-code"><strong>{promotion.code}</strong><span className={`promotion-status ${promotion.status}`}>{promotion.status}</span></div>
                <span>{promotion.name} · {promotion.discountType === 'percentage' ? `${promotion.discountValue}% off` : `${money(promotion.discountValue)} off`}{promotion.maxDiscountAmount != null ? ` · max ${money(promotion.maxDiscountAmount)}` : ''}</span>
                <span>Minimum {money(promotion.minOrderAmount)} · expires {new Date(promotion.expiresAt).toLocaleString()}</span>
                <span>Uses {promotion.redemptionCount}{promotion.usageLimit == null ? '' : ` / ${promotion.usageLimit}`} · {promotion.perCustomerLimit == null ? 'unlimited per customer' : `${promotion.perCustomerLimit} per customer`} · {money(promotion.discountTotal)} granted</span>
                {promotion.description && <p>{promotion.description}</p>}
              </div>
              <div className="promotion-item-actions">
                <button className="secondary" type="button" onClick={() => editPromotion(promotion)} disabled={busy}><Pencil size={14} /> Edit</button>
                <button className="secondary" type="button" onClick={() => togglePromotion(promotion)} disabled={busy || (promotion.status === 'expired' && !promotion.isActive) || (promotion.status === 'exhausted' && !promotion.isActive)} title={promotion.status === 'exhausted' && !promotion.isActive ? 'Increase the usage limit before activating this coupon' : undefined}>
                  {promotion.isActive ? <X size={14} /> : <Check size={14} />}
                  {promotion.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </article>
          ))
        ) : error ? null : <p className="promotion-empty">No coupons match these filters. Create one above.</p>}
      </div>

      <style>{`
        .promotion-panel { display:grid; gap:18px; }
        .promotion-heading,.promotion-list-head,.promotion-item,.promotion-actions,.promotion-item-actions { display:flex; align-items:center; gap:10px; }
        .promotion-heading { justify-content:space-between; }
        .promotion-heading h2,.promotion-heading p,.promotion-form h3,.promotion-list h3 { margin:0; }
        .promotion-heading p,.promotion-copy > span,.promotion-hint { color:var(--market-muted); font-size:13px; }
        .promotion-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
        .promotion-stats article { display:grid; gap:7px; padding:15px; border:1px solid var(--market-border); border-radius:12px; background:var(--market-surface); }
        .promotion-stats span { color:var(--market-muted); font-size:12px; }
        .promotion-stats strong { font-size:20px; }
        .promotion-form { display:grid; gap:14px; padding:18px; border:1px solid var(--market-border); border-radius:14px; background:var(--market-surface); }
        .promotion-fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; }
        .promotion-fields label { display:grid; gap:7px; color:var(--market-muted); font-size:13px; }
        .promotion-fields input:not([type="checkbox"]),.promotion-fields select,.promotion-list-head input,.promotion-list-head select { min-width:0; padding:10px 12px; color:var(--market-purple-deep); background:var(--market-bg); border:1px solid var(--market-border); border-radius:9px; font:inherit; }
        .promotion-fields .promotion-active { display:flex; align-items:center; gap:8px; }
        .promotion-actions button,.promotion-item-actions button,.promotion-heading button { display:inline-flex; align-items:center; justify-content:center; gap:7px; padding:9px 12px; border:1px solid var(--market-border); border-radius:8px; color:var(--market-purple-deep); background:var(--market-surface); cursor:pointer; font:inherit; }
        .promotion-actions .primary { color:var(--market-surface); background:var(--market-purple-deep); border-color:var(--market-purple-deep); }
        .promotion-hint { margin:0; }
        .promotion-message,.promotion-empty { margin:0; padding:12px; border-radius:9px; }
        .promotion-message.error { color:var(--market-status-text); background:var(--market-status-bg); }
        .promotion-message.success { color:var(--market-status-text); background:var(--market-status-bg); }
        .promotion-list { display:grid; gap:12px; }
        .promotion-list-head { justify-content:space-between; flex-wrap:wrap; }
        .promotion-list-head h3 { margin-right:auto; }
        .promotion-item { padding:13px; border:1px solid var(--market-border); border-radius:11px; }
        .promotion-icon { display:grid; place-items:center; width:36px; height:36px; flex:0 0 auto; border-radius:10px; color:var(--market-purple-deep); background:var(--market-purple-soft); }
        .promotion-copy { min-width:0; flex:1; display:grid; gap:5px; }
        .promotion-copy > span { overflow-wrap:anywhere; }
        .promotion-copy p { margin:0; color:var(--market-muted); font-size:13px; }
        .promotion-code { display:flex; align-items:center; gap:8px; }
        .promotion-status { padding:3px 8px; border-radius:99px; background:var(--market-status-bg); color:var(--market-status-text); font-size:11px; text-transform:capitalize; }
        .promotion-status.active { color:var(--market-status-text); background:var(--market-status-bg); }
        .promotion-status.exhausted,.promotion-status.expired { color:var(--market-status-text); background:var(--market-status-bg); }
        .promotion-empty { color:var(--market-muted); border:1px dashed var(--market-border); }
        @media(max-width:700px) { .promotion-heading { align-items:stretch; flex-direction:column; } .promotion-stats { grid-template-columns:1fr; } .promotion-list-head { align-items:stretch; flex-direction:column; } .promotion-item { align-items:flex-start; flex-wrap:wrap; } .promotion-item-actions { width:100%; flex-wrap:wrap; } }
      `}</style>
    </section>
  );
}
