import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, RefreshCw, Trash2, Truck, X } from 'lucide-react';
import { secureFetch } from '../../Auth/authApi';

const emptyMethod = {
  name: '',
  description: '',
  fee: '0',
  minDeliveryDays: '1',
  maxDeliveryDays: '3',
  isActive: true,
};

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

async function responseData(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The shipping request failed.');
  return data;
}

export default function ShippingManager() {
  const [methods, setMethods] = useState([]);
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [draft, setDraft] = useState(emptyMethod);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadMethods = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        search: search.trim(),
        status: showInactive ? 'all' : 'active',
      });
      const data = await responseData(await secureFetch(`/api/admin/shipping/methods?${params}`));
      setMethods(Array.isArray(data.data) ? data.data : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load shipping methods.');
    } finally {
      setLoading(false);
    }
  }, [search, showInactive]);

  useEffect(() => {
    const timer = window.setTimeout(loadMethods, search.trim() ? 200 : 0);
    return () => window.clearTimeout(timer);
  }, [loadMethods, search]);

  const resetForm = () => {
    setDraft(emptyMethod);
    setEditingId('');
  };

  const editMethod = (method) => {
    setDraft({
      name: method.name || '',
      description: method.description || '',
      fee: String(method.fee ?? 0),
      minDeliveryDays: String(method.minDeliveryDays ?? 0),
      maxDeliveryDays: String(method.maxDeliveryDays ?? 0),
      isActive: method.isActive !== false,
    });
    setEditingId(String(method._id));
    setError('');
    setNotice('');
  };

  const saveMethod = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...draft,
        fee: Number(draft.fee),
        minDeliveryDays: Number(draft.minDeliveryDays),
        maxDeliveryDays: Number(draft.maxDeliveryDays),
      };
      await responseData(await secureFetch(
        editingId ? `/api/admin/shipping/methods/${editingId}` : '/api/admin/shipping/methods',
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      ));
      resetForm();
      await loadMethods();
      setNotice(editingId ? 'Shipping method updated.' : 'Shipping method created.');
    } catch (saveError) {
      setError(saveError.message || 'Unable to save the shipping method.');
    } finally {
      setBusy(false);
    }
  };

  const updateMethod = async (method, changes) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await responseData(await secureFetch(`/api/admin/shipping/methods/${method._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      }));
      await loadMethods();
      setNotice(changes.isActive === false ? 'Shipping method deactivated.' : 'Shipping method activated.');
    } catch (updateError) {
      setError(updateError.message || 'Unable to update shipping method.');
    } finally {
      setBusy(false);
    }
  };

  const deleteMethod = async (method) => {
    if (!window.confirm(`Delete "${method.name}"? Methods used by existing orders will be deactivated instead.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await responseData(await secureFetch(`/api/admin/shipping/methods/${method._id}`, {
        method: 'DELETE',
      }));
      await loadMethods();
      setNotice(data.message || 'Shipping method deleted.');
    } catch (deleteError) {
      setError(deleteError.message || 'Unable to delete shipping method.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel shipping-panel">
      <header className="shipping-heading">
        <div><h2>Shipping configuration</h2><p>Manage checkout delivery fees, methods, and estimated transit windows.</p></div>
        <button className="secondary" type="button" onClick={loadMethods} disabled={loading || busy}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>
      {error && <div className="shipping-message error" role="alert">{error}</div>}
      {notice && <div className="shipping-message success" role="status">{notice}</div>}

      <form className="shipping-form" onSubmit={saveMethod}>
        <h3>{editingId ? 'Edit shipping method' : 'Create shipping method'}</h3>
        <div className="shipping-fields">
          <label>Method name<input required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
          <label>Description<input maxLength={300} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          <label>Delivery fee (KES)<input required type="number" min="0" max="1000000" step="0.01" value={draft.fee} onChange={(event) => setDraft({ ...draft, fee: event.target.value })} /></label>
          <label>Minimum delivery days<input required type="number" min="0" max="90" step="1" value={draft.minDeliveryDays} onChange={(event) => setDraft({ ...draft, minDeliveryDays: event.target.value })} /></label>
          <label>Maximum delivery days<input required type="number" min="0" max="90" step="1" value={draft.maxDeliveryDays} onChange={(event) => setDraft({ ...draft, maxDeliveryDays: event.target.value })} /></label>
          <label className="shipping-active"><input type="checkbox" checked={draft.isActive} onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })} /> Available at checkout</label>
        </div>
        <div className="shipping-actions">
          <button className="primary" type="submit" disabled={busy}>
            {editingId ? <Pencil size={14} /> : <Plus size={14} />}
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Add method'}
          </button>
          {editingId && <button className="secondary" type="button" onClick={resetForm} disabled={busy}><X size={14} /> Cancel</button>}
        </div>
      </form>

      <div className="shipping-list">
        <div className="shipping-list-head">
          <h3>Shipping methods <span>{methods.length}</span></h3>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search methods" aria-label="Search shipping methods" />
          <label><input type="checkbox" checked={showInactive} onChange={(event) => setShowInactive(event.target.checked)} /> Include inactive</label>
        </div>
        {loading ? <p className="shipping-empty" role="status">Loading shipping methods…</p> : methods.length ? (
          methods.map((method) => (
            <article className="shipping-method" key={method._id}>
              <span className="shipping-icon"><Truck size={18} /></span>
              <div className="shipping-method-copy">
                <strong>{method.name}</strong>
                <span>{money(method.fee)} · {method.minDeliveryDays}–{method.maxDeliveryDays} delivery days · {method.isActive ? 'Available' : 'Inactive'}</span>
                {method.description && <p>{method.description}</p>}
              </div>
              <div className="shipping-method-actions">
                <button className="secondary" type="button" onClick={() => editMethod(method)} disabled={busy}><Pencil size={14} /> Edit</button>
                <button className="secondary" type="button" onClick={() => updateMethod(method, { isActive: method.isActive === false })} disabled={busy}>
                  {method.isActive ? 'Deactivate' : 'Activate'}
                </button>
                <button className="danger" type="button" onClick={() => deleteMethod(method)} disabled={busy}><Trash2 size={14} /> Delete</button>
              </div>
            </article>
          ))
        ) : error ? null : <p className="shipping-empty">No shipping methods match this filter. Add a method above.</p>}
      </div>

      <style>{`
        .shipping-panel { display: grid; gap: 20px; }
        .shipping-heading, .shipping-list-head, .shipping-method, .shipping-actions, .shipping-method-actions { display: flex; align-items: center; gap: 10px; }
        .shipping-heading { justify-content: space-between; }
        .shipping-heading h2, .shipping-heading p, .shipping-form h3, .shipping-list h3 { margin: 0; }
        .shipping-heading p, .shipping-method-copy > span, .shipping-method-copy p { color: var(--market-muted); font-size: 13px; }
        .shipping-form { display: grid; gap: 14px; padding: 18px; border: 1px solid var(--market-border); border-radius: 14px; background: var(--market-surface); }
        .shipping-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
        .shipping-fields label { display: grid; gap: 7px; color: var(--market-muted); font-size: 13px; }
        .shipping-fields input:not([type="checkbox"]), .shipping-list-head > input { min-width: 0; padding: 10px 12px; color: var(--market-purple-deep); background: var(--market-bg); border: 1px solid var(--market-border); border-radius: 9px; font: inherit; }
        .shipping-fields .shipping-active { display: flex; align-items: center; gap: 8px; }
        .shipping-actions button, .shipping-method-actions button, .shipping-heading button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; padding: 9px 12px; border: 1px solid var(--market-border); border-radius: 8px; color: var(--market-purple-deep); background: var(--market-surface); cursor: pointer; font: inherit; }
        .shipping-actions .primary { color: var(--market-surface); background: var(--market-purple-deep); border-color: var(--market-purple-deep); }
        .shipping-method-actions .danger { color: var(--market-purple-deep); }
        .shipping-list { display: grid; gap: 12px; }
        .shipping-list-head { justify-content: space-between; flex-wrap: wrap; }
        .shipping-list-head h3 { margin: 0 auto 0 0; }
        .shipping-list-head h3 span { margin-left: 6px; padding: 2px 8px; border-radius: 99px; background: var(--market-purple-soft); font-size: 12px; }
        .shipping-list-head label { display: inline-flex; align-items: center; gap: 6px; color: var(--market-muted); font-size: 13px; }
        .shipping-method { padding: 13px; border: 1px solid var(--market-border); border-radius: 11px; }
        .shipping-icon { display: grid; place-items: center; width: 36px; height: 36px; flex: 0 0 auto; border-radius: 10px; color: var(--market-purple-deep); background: var(--market-purple-soft); }
        .shipping-method-copy { min-width: 0; flex: 1; display: grid; gap: 4px; }
        .shipping-method-copy p { margin: 0; overflow-wrap: anywhere; }
        .shipping-empty, .shipping-message { margin: 0; padding: 12px; border-radius: 9px; }
        .shipping-empty { color: var(--market-muted); border: 1px dashed var(--market-border); }
        .shipping-message.error { color: var(--market-status-text); background: var(--market-status-bg); }
        .shipping-message.success { color: var(--market-status-text); background: var(--market-status-bg); }
        @media (max-width: 700px) { .shipping-heading { align-items: stretch; flex-direction: column; } .shipping-list-head { align-items: stretch; flex-direction: column; } .shipping-list-head h3 { margin-right: 0; } .shipping-method { align-items: flex-start; flex-wrap: wrap; } .shipping-method-actions { width: 100%; flex-wrap: wrap; } }
      `}</style>
    </section>
  );
}
