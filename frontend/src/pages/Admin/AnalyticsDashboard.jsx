import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { secureFetch } from '../../Auth/authApi';

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function AnalyticsDashboard() {
  const [period, setPeriod] = useState('monthly');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await secureFetch(`/api/admin/analytics?period=${period}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Unable to load analytics.');
      setReport(data);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const downloadCsv = async () => {
    setError('');
    try {
      const response = await secureFetch('/api/admin/reports/orders.csv');
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to download report.');
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'huduma-orders.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message || 'Unable to download report.');
    }
  };

  const maxRevenue = Math.max(1, ...(report?.payments || []).map((item) => item.revenue || 0));
  const maxOrders = Math.max(1, ...(report?.orders || []).map((item) => item.count || 0));

  return (
    <section className="analytics-layout">
      <div className="panel">
        <div className="panel-head analytics-head">
          <div><h2>Marketplace analytics</h2><p>Payment totals include provider-verified M-Pesa transactions; legacy standalone payments may not be linked to orders.</p></div>
          <div className="analytics-actions">
            <select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Analytics period">
              <option value="daily">Daily · 30 days</option>
              <option value="weekly">Weekly · 12 weeks</option>
              <option value="monthly">Monthly · 12 months</option>
              <option value="yearly">Yearly · 10 years</option>
            </select>
            <button type="button" className="secondary" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>
            <button type="button" className="secondary" onClick={downloadCsv}><Download size={14} /> Orders CSV</button>
          </div>
        </div>
        {error && <div className="alert" role="alert">{error}</div>}
        {loading ? <div className="empty" role="status">Loading real marketplace data…</div> : error && !report ? null : (
          <>
            <div className="analytics-summary">
              <article><span>Customers</span><strong>{report?.customers ?? 0}</strong></article>
              <article><span>Sellers</span><strong>{report?.sellers ?? 0}</strong></article>
              <article><span>Completed payments in period</span><strong>{(report?.payments || []).reduce((sum, item) => sum + Number(item.paymentCount || 0), 0)}</strong></article>
              <article><span>Orders in period</span><strong>{(report?.orders || []).reduce((sum, item) => sum + Number(item.count || 0), 0)}</strong></article>
            </div>
            <div className="analytics-charts">
              <section className="analytics-chart">
                <h3>Collected payment amounts</h3>
                {(report?.payments || []).length ? report.payments.map((item) => (
                  <div className="analytics-bar-row" key={item._id}>
                    <span>{item._id}</span><div><i style={{ width: `${Math.max(1, (item.revenue / maxRevenue) * 100)}%` }} /></div><b>{money(item.revenue)}</b>
                  </div>
                )) : <p className="empty">No completed payments in this period.</p>}
              </section>
              <section className="analytics-chart">
                <h3>Order volume</h3>
                {(report?.orders || []).length ? report.orders.map((item) => (
                  <div className="analytics-bar-row" key={item._id}>
                    <span>{item._id}</span><div><i style={{ width: `${Math.max(1, (item.count / maxOrders) * 100)}%` }} /></div><b>{item.count}</b>
                  </div>
                )) : <p className="empty">No orders in this period.</p>}
              </section>
            </div>
            <section className="analytics-chart">
              <h3>Best-selling products by quantity</h3>
              <div className="table-wrap">
                <table><thead><tr><th>Product</th><th>Orders</th><th>Units</th><th>Order value</th></tr></thead>
                  <tbody>{(report?.topProducts || []).map((product) => (
                    <tr key={product._id}><td>{product.name || 'Removed listing'}</td><td>{product.orderCount}</td><td>{product.quantity}</td><td>{money(product.salesValue)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
              {!report?.topProducts?.length && <p className="empty">No product orders are available yet.</p>}
            </section>
          </>
        )}
      </div>
      <style>{`
        .analytics-layout { display:grid; gap:18px; }
        .analytics-layout .alert { padding:12px; border:1px solid var(--market-status-border); border-radius:9px; color:var(--market-status-text); background:var(--market-status-bg); }
        .analytics-layout .empty { color:var(--market-muted); }
        .analytics-head { display:flex; justify-content:space-between; align-items:flex-start; gap:18px; }
        .analytics-actions { display:flex; flex-wrap:wrap; gap:8px; }
        .analytics-actions select { padding:8px 10px; color:var(--market-purple-deep); background:var(--market-surface); border:1px solid var(--market-border); border-radius:8px; }
        .analytics-actions button { display:flex; align-items:center; gap:6px; }
        .analytics-summary { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; padding:16px 20px; }
        .analytics-summary article { display:grid; gap:8px; padding:16px; border:1px solid var(--market-border); border-radius:12px; background:var(--market-surface); }
        .analytics-summary span { color:var(--market-muted); font-size:12px; }
        .analytics-summary strong { font-size:22px; }
        .analytics-charts { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; padding:0 20px 18px; }
        .analytics-chart { margin:0 20px 20px; padding:16px; border:1px solid var(--market-border); border-radius:12px; background:var(--market-surface); }
        .analytics-charts .analytics-chart { margin:0; }
        .analytics-chart h3 { margin:0 0 14px; font-size:15px; }
        .analytics-bar-row { display:grid; grid-template-columns:95px minmax(50px,1fr) minmax(75px,auto); align-items:center; gap:10px; margin:9px 0; font-size:12px; }
        .analytics-bar-row span { color:var(--market-muted); }
        .analytics-bar-row > div { height:8px; overflow:hidden; border-radius:10px; background:var(--market-purple-soft); }
        .analytics-bar-row i { display:block; height:100%; border-radius:inherit; background:linear-gradient(90deg,var(--market-purple),var(--market-purple-deep)); }
        @media(max-width:850px) { .analytics-head { flex-direction:column; } .analytics-summary { grid-template-columns:repeat(2,1fr); } .analytics-charts { grid-template-columns:1fr; } }
        @media(max-width:500px) { .analytics-summary { grid-template-columns:1fr; } .analytics-bar-row { grid-template-columns:70px minmax(40px,1fr) 70px; gap:7px; font-size:10px; } }
      `}</style>
    </section>
  );
}
