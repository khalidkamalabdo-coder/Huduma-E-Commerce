import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { secureFetch } from '../../Auth/authApi';

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

const dateInputValue = (value) => (
  value && !Number.isNaN(new Date(value).getTime())
    ? new Date(value).toISOString().slice(0, 10)
    : ''
);

const shippingTransitions = (status, orderStatus, trackingNumber) => {
  if (['cancelled', 'delivered'].includes(orderStatus)) return [];
  if (status === 'pending') return ['dispatched'];
  if (status === 'dispatched') {
    return trackingNumber ? ['in_transit', 'out_for_delivery', 'exception', 'delivered'] : ['dispatched'];
  }
  if (status === 'in_transit') return ['out_for_delivery', 'exception', 'delivered'];
  if (status === 'out_for_delivery') return ['exception', 'delivered'];
  if (status === 'exception') return ['in_transit', 'out_for_delivery', 'delivered'];
  return [];
};

async function responseData(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The order request failed.');
  return data;
}

export default function OrderManager() {
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [shipmentDrafts, setShipmentDrafts] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ limit: '200', status });
      if (search.trim()) params.set('search', search.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const data = await responseData(await secureFetch(`/api/admin/orders?${params}`));
      setOrders(Array.isArray(data.data) ? data.data : []);
    } catch (loadError) {
      setError(loadError.message || 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [status, search, from, to]);

  useEffect(() => {
    const timer = window.setTimeout(loadOrders, 0);
    return () => window.clearTimeout(timer);
  }, [loadOrders]);

  const changeStatus = async (order, nextStatus) => {
    const id = String(order._id || order.id);
    if (nextStatus === 'cancelled' &&
      !window.confirm(`Cancel order ${id.slice(-8)}? Available stock will be restored.`)) return;
    setBusy(id);
    setError('');
    setNotice('');
    try {
      await responseData(await secureFetch(`/api/orders/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      }));
      setNotice(`Order ${id.slice(-8)} updated to ${nextStatus}.`);
      await loadOrders();
    } catch (updateError) {
      setError(updateError.message || 'Unable to update order.');
    } finally {
      setBusy('');
    }
  };

  const updateShipmentDraft = (id, field, value) => {
    setShipmentDrafts((current) => ({
      ...current,
      [id]: { ...current[id], [field]: value },
    }));
  };

  const changeShippingStatus = async (order, nextStatus) => {
    const id = String(order._id || order.id);
    if (nextStatus === 'delivered' && !window.confirm(`Confirm delivery for order ${id.slice(-8)}?`)) return;
    const draft = shipmentDrafts[id] || {};
    const payload = {
      status: nextStatus,
      ...(nextStatus === 'dispatched'
        ? { trackingNumber: String(draft.trackingNumber ?? order.trackingNumber ?? '').trim() }
        : {}),
      ...(draft.estimatedDeliveryDate
        ? { estimatedDeliveryAt: draft.estimatedDeliveryDate }
        : {}),
      ...(draft.note?.trim() ? { note: draft.note.trim() } : {}),
    };
    setBusy(id);
    setError('');
    setNotice('');
    try {
      await responseData(await secureFetch(`/api/admin/orders/${id}/shipping`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }));
      setShipmentDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      setNotice(`Order ${id.slice(-8)} shipping updated to ${nextStatus.replace(/_/g, ' ')}.`);
      await loadOrders();
    } catch (shippingError) {
      setError(shippingError.message || 'Unable to update order shipping.');
    } finally {
      setBusy('');
    }
  };

  const downloadReport = async () => {
    setError('');
    try {
      const response = await secureFetch('/api/admin/reports/orders.csv');
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Unable to download the report.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'huduma-orders.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError.message || 'Unable to download the report.');
    }
  };

  return (
    <section className="panel">
      <PanelHead
        title="Marketplace orders"
        subtitle="Review customer and product details; status changes are recorded in the audit log."
      />
      <div className="filters">
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search product, buyer, email or order ID" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by order status">
          <option value="all">All statuses</option>
          {['pending', 'processing', 'shipped', 'delivered', 'cancelled'].map((value) => (
            <option value={value} key={value}>{value[0].toUpperCase() + value.slice(1)}</option>
          ))}
        </select>
        <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Orders from date" />
        <input type="date" value={to} onChange={(event) => setTo(event.target.value)} aria-label="Orders to date" />
        <button className="secondary" type="button" onClick={loadOrders} disabled={loading}>
          <RefreshCw size={14} /> {loading ? 'Loading…' : 'Refresh'}
        </button>
        <button className="secondary" type="button" onClick={downloadReport}>
          <Download size={14} /> Export CSV
        </button>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="note" role="status">{notice}</div>}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Order</th><th>Customer</th><th>Seller</th><th>Product</th><th>Qty</th><th>Total</th><th>Status</th><th>Payment</th><th>Shipping</th><th>Tracking & delivery</th><th>Update</th></tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const id = String(order._id || order.id);
              const shippingStatus = order.shippingStatus || 'pending';
              const isPaid = order.paymentStatus === 'paid';
              const canCancel = !['pending', 'paid'].includes(order.paymentStatus);
              const shipmentOptions = isPaid
                ? shippingTransitions(shippingStatus, order.status, order.trackingNumber)
                : [];
              const transitions = order.status === 'pending'
                ? [...(isPaid ? ['processing'] : []), ...(canCancel ? ['cancelled'] : [])]
                : order.status === 'processing' && canCancel
                  ? ['cancelled']
                  : [];
              return (
                <tr key={id}>
                  <td>{order.createdAt ? new Date(order.createdAt).toLocaleString() : '—'}</td>
                  <td className="cell-mono">{id.slice(-8)}</td>
                  <td><div className="account-cell"><b>{order.buyer?.name || 'Unknown customer'}</b><span>{order.buyer?.email || '—'}</span></div></td>
                  <td>{order.seller?.name || 'Huduma Market'}</td>
                  <td>
                    <div className="account-cell">
                      <b>{order.productName || '—'}</b>
                      {order.variantName && <span>{order.variantName}{order.sku ? ` · SKU ${order.sku}` : ''}</span>}
                      {order.couponCode && <span>{order.couponCode} · −{money(order.discountAmount)}</span>}
                    </div>
                  </td>
                  <td>{order.quantity}</td>
                  <td>{money(Number(order.unitPrice) * Number(order.quantity) + Number(order.shippingFee || 0) - Number(order.discountAmount || 0))}</td>
                  <td><span className={`pill ${order.status === 'delivered' ? 'good' : order.status === 'cancelled' ? 'bad' : 'warn'}`}>{order.status}</span></td>
                  <td>{order.paymentStatus || 'unpaid'}</td>
                  <td>
                    <div className="account-cell">
                      <span className={`pill ${shippingStatus === 'delivered' ? 'good' : shippingStatus === 'exception' ? 'bad' : 'warn'}`}>{shippingStatus.replace(/_/g, ' ')}</span>
                      {order.shippingMethodName && <span>{order.shippingMethodName} · {money(order.shippingFee)}</span>}
                      {order.shippingHistory?.length > 0 && (
                        <details>
                          <summary>History ({order.shippingHistory.length})</summary>
                          {order.shippingHistory.slice().reverse().map((entry, index) => (
                            <span key={`${entry.at}-${index}`}>
                              {entry.at ? new Date(entry.at).toLocaleString() : '—'} · {entry.status.replace(/_/g, ' ')}{entry.note ? ` · ${entry.note}` : ''}
                            </span>
                          ))}
                        </details>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="account-cell">
                      <span>{order.trackingNumber || 'Not dispatched'}</span>
                      {order.estimatedDeliveryAt && <span>ETA {new Date(order.estimatedDeliveryAt).toLocaleDateString()}</span>}
                      {['pending', 'dispatched'].includes(shippingStatus) && (
                        <input
                          value={shipmentDrafts[id]?.trackingNumber ?? order.trackingNumber ?? ''}
                          onChange={(event) => updateShipmentDraft(id, 'trackingNumber', event.target.value)}
                          placeholder="Tracking number"
                          aria-label={`Tracking number for order ${id.slice(-8)}`}
                          maxLength={100}
                          disabled={!isPaid || busy === id || (shippingStatus === 'dispatched' && Boolean(order.trackingNumber))}
                        />
                      )}
                      {shippingStatus !== 'delivered' && shippingStatus !== 'cancelled' && (
                        <>
                          <input
                            type="date"
                            value={shipmentDrafts[id]?.estimatedDeliveryDate ?? dateInputValue(order.estimatedDeliveryAt)}
                            onChange={(event) => updateShipmentDraft(id, 'estimatedDeliveryDate', event.target.value)}
                            aria-label={`Estimated delivery for order ${id.slice(-8)}`}
                            disabled={!isPaid || busy === id}
                          />
                          <input
                            value={shipmentDrafts[id]?.note ?? ''}
                            onChange={(event) => updateShipmentDraft(id, 'note', event.target.value)}
                            placeholder="Optional delivery note"
                            aria-label={`Shipping note for order ${id.slice(-8)}`}
                            maxLength={500}
                            disabled={!isPaid || busy === id}
                          />
                        </>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="account-cell">
                      {transitions.length > 0 && <select
                        value=""
                        disabled={busy === id}
                        aria-label={`Update order ${id.slice(-8)}`}
                        onChange={(event) => {
                          if (event.target.value) void changeStatus(order, event.target.value);
                        }}
                      >
                        <option value="">Update…</option>
                        {transitions.map((nextStatus) => <option value={nextStatus} key={nextStatus}>{nextStatus}</option>)}
                      </select>}
                      {shipmentOptions.length > 0 && <select
                        value=""
                        disabled={busy === id}
                        aria-label={`Update shipping for order ${id.slice(-8)}`}
                        onChange={(event) => {
                          if (event.target.value) void changeShippingStatus(order, event.target.value);
                        }}
                      >
                        <option value="">Shipping…</option>
                        {shipmentOptions.map((nextStatus) => (
                          <option value={nextStatus} key={nextStatus}>{nextStatus.replace(/_/g, ' ')}</option>
                        ))}
                      </select>}
                      {!shipmentOptions.length &&
                        !['cancelled', 'delivered'].includes(order.status) && (
                          <span className="commerce-empty">
                            {order.paymentStatus === 'pending'
                              ? 'Payment pending'
                              : isPaid
                                ? 'No fulfillment action available'
                                : 'Awaiting payment confirmation'}
                          </span>
                        )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!loading && !orders.length && <div className="empty">No orders match these filters.</div>}
    </section>
  );
}

function PanelHead({ title, subtitle }) {
  return <div className="panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div></div>;
}
