import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Flag, Search, Star, Trash2, XCircle } from "lucide-react";
import { secureFetch } from "../../Auth/authApi";

const dateText = (value) => value ? new Date(value).toLocaleString() : "—";

export default function ReviewManager() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [rating, setRating] = useState("all");
  const [status, setStatus] = useState("all");
  const [reported, setReported] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (rating !== "all") params.set("rating", rating);
      if (status !== "all") params.set("status", status);
      if (reported) params.set("reported", "true");
      const response = await secureFetch(`/api/admin/reviews?${params}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Unable to load reviews.");
      setReviews(Array.isArray(data.data) ? data.data : []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load reviews.");
    } finally {
      setLoading(false);
    }
  }, [search, rating, status, reported]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const moderate = async (review, action) => {
    setBusy(`${idOf(review)}:${action}`);
    setError("");
    try {
      const note = action === "delete"
        ? window.prompt("Optional moderation note") || ""
        : window.prompt("Optional moderation note") || "";
      const response = await secureFetch(`/api/admin/reviews/${idOf(review)}/moderate`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Moderation failed.");
      await load();
    } catch (moderationError) {
      setError(moderationError.message || "Moderation failed.");
    } finally {
      setBusy("");
    }
  };

  const idOf = (review) => review?._id || review?.id || "";

  return (
    <section>
      <style>{`
        .review-tools{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}
        .review-search{position:relative;flex:1;min-width:220px}.review-search svg{position:absolute;left:12px;top:12px}
        .review-search input{width:100%;min-height:42px;padding:10px 12px 10px 38px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);background:var(--market-surface);color:var(--market-purple-deep);font:inherit}
        .review-tools select,.review-tools button{min-height:42px;padding:9px 11px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);background:var(--market-surface);color:var(--market-purple-deep);font:inherit}
        .review-tools button{display:inline-flex;align-items:center;justify-content:center;gap:7px}
        .review-table-wrap{overflow-x:auto;border:1px solid var(--market-border);border-radius:var(--market-radius-control);-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}.review-table{width:100%;min-width:980px;border-collapse:collapse;background:var(--market-surface)}.review-table th,.review-table td{padding:12px;border-bottom:1px solid var(--market-border);text-align:left;vertical-align:top}.review-table th{position:sticky;top:0;background:var(--market-bg);font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--market-muted)}
        .review-rating{display:flex;align-items:center;gap:2px;margin-bottom:5px;color:var(--market-purple-deep)}.review-rating svg{color:var(--market-purple);fill:transparent}.review-rating svg.filled{fill:var(--market-purple-soft)}.review-rating strong{margin-left:4px;font-size:12px}
        .review-actions{display:flex;gap:6px;flex-wrap:wrap}.review-actions button{min-width:38px;min-height:38px;display:inline-grid;place-items:center;border:1px solid var(--market-border);border-radius:var(--market-radius-control);padding:8px;color:var(--market-purple-deep);background:var(--market-surface);cursor:pointer;transition:background var(--market-motion-fast),transform var(--market-motion-fast)}.review-actions button:hover:not(:disabled){background:var(--market-purple-soft);transform:translateY(-1px)}.review-actions button:disabled{opacity:.55;cursor:not-allowed}.review-approve{background:var(--market-status-bg);color:var(--market-purple-deep)}.review-reject{border-color:var(--market-purple);color:var(--market-purple)}.review-delete{border-color:var(--market-status-border);color:var(--market-purple-deep)}
        .review-status{display:inline-block;padding:4px 9px;border-radius:var(--market-radius-pill);font-size:11px;font-weight:700;text-transform:capitalize}.review-status.approved{background:var(--market-purple-deep);color:var(--market-bg)}.review-status.pending{background:var(--market-status-bg);color:var(--market-status-text)}.review-status.rejected{border:1px solid var(--market-purple);background:var(--market-bg);color:var(--market-purple-deep)}
        .review-history{max-width:260px;font-size:12px}.review-report{color:var(--market-purple-deep);font-weight:700}
        @media(max-width:700px){.review-tools{display:grid}.review-search{min-width:100%}}
      `}</style>
      <div className="review-tools">
        <label className="review-search">
          <Search size={16} />
          <input aria-label="Search reviews" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer, product, or review..." />
        </label>
        <select value={rating} onChange={(event) => setRating(event.target.value)} aria-label="Filter by rating">
          <option value="all">All ratings</option>
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by approval status">
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <button type="button" aria-pressed={reported} onClick={() => setReported((value) => !value)} style={reported ? { borderColor: "var(--market-purple)", color: "var(--market-purple-deep)", background: "var(--market-status-bg)" } : undefined}>
          <Flag size={14} /> Reported
        </button>
      </div>
      {error && <div className="commerce-error" role="alert">{error}</div>}
      {loading ? <div className="loading-box" role="status">Loading review moderation queue…</div> : reviews.length ? (
        <div className="review-table-wrap">
          <table className="review-table">
            <thead><tr><th>Customer</th><th>Product</th><th>Rating & review</th><th>Status</th><th>Reports</th><th>Moderation history</th><th>Actions</th></tr></thead>
            <tbody>{reviews.map((review) => (
              <tr key={idOf(review)}>
                <td><strong>{review.customer?.name || "Customer"}</strong><br /><small>{review.customer?.email || "Email unavailable"}</small></td>
                <td><strong>{review.product?.name || "Product"}</strong>{review.verifiedPurchase && <br />}<small>{review.verifiedPurchase ? "Verified purchase" : "Not verified"}</small></td>
                <td>
                  <div className="review-rating" role="img" aria-label={`${Number(review.rating) || 0} out of 5 stars`}>
                    {Array.from({ length: 5 }, (_, index) => (
                      <Star key={index} size={14} className={index < Math.max(0, Math.min(5, Math.round(Number(review.rating) || 0))) ? "filled" : ""} aria-hidden="true" />
                    ))}
                    <strong>{review.rating} / 5</strong>
                  </div>
                  {review.title && <><strong>{review.title}</strong><br /></>}
                  <span>{review.content}</span>
                </td>
                <td><span className={`review-status ${review.status}`}>{review.status}</span></td>
                <td>{review.reports?.length ? <span className="review-report">{review.reports.length} report(s)</span> : "None"}</td>
                <td><div className="review-history">{review.moderationHistory?.slice().reverse().slice(0, 4).map((entry, index) => (
                  <div key={`${entry.at}-${index}`}><strong>{entry.action}</strong> · {dateText(entry.at)}<br /><span>{entry.note}</span></div>
                ))}</div></td>
                <td><div className="review-actions">
                  {review.status !== "approved" && <button className="review-approve" aria-label="Approve review" disabled={busy.startsWith(`${idOf(review)}:`)} onClick={() => moderate(review, "approve")} title="Approve"><CheckCircle2 size={16} /></button>}
                  {review.status !== "rejected" && <button className="review-reject" aria-label="Reject review" disabled={busy.startsWith(`${idOf(review)}:`)} onClick={() => moderate(review, "reject")} title="Reject"><XCircle size={16} /></button>}
                  <button className="review-delete" aria-label="Delete review" disabled={busy.startsWith(`${idOf(review)}:`)} onClick={() => moderate(review, "delete")} title="Delete"><Trash2 size={16} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : error ? null : <div className="commerce-empty">No reviews match the selected filters.</div>}
    </section>
  );
}
