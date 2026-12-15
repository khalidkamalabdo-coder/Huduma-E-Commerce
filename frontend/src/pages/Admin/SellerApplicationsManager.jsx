import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Clock3, RefreshCw, ShieldCheck, Store } from "lucide-react";
import { adminService } from "../../services/adminService";

const dateText = (value) => value ? new Date(value).toLocaleString() : "—";

const safeDocumentUrl = (value) => {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim(), window.location.origin);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
};

export default function SellerApplicationsManager() {
  const [applications, setApplications] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminService.getSellerApplications(statusFilter);
      setApplications(Array.isArray(data.data) ? data.data : []);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const review = async (application, status) => {
    const reviewNote = window.prompt(
      status === "approved"
        ? "Optional approval note"
        : status === "rejected"
          ? "Explain what must be corrected"
          : "Review note",
      application.reviewNote || "",
    );
    if (reviewNote === null) return;
    setBusy(application._id);
    setError("");
    setNotice("");
    try {
      await adminService.reviewSellerApplication(application._id, { status, reviewNote });
      setNotice(`Application ${status.replace("_", " ")}.`);
      await load();
    } catch (reviewError) {
      setError(reviewError.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="panel seller-applications-manager">
      <style>{`
        .seller-applications-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px;border-bottom:1px solid var(--market-border)}.seller-applications-head h2{display:flex;align-items:center;gap:8px;margin:0}.seller-applications-head p{margin:5px 0 0;color:var(--market-muted)}.seller-applications-tools{display:flex;gap:8px}.seller-applications-tools select,.seller-applications-tools button{min-height:40px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);padding:0 12px;color:var(--market-purple-deep);background:var(--market-surface);font:inherit}.seller-application-list{display:grid;gap:12px;padding:18px}.seller-application-card{display:grid;grid-template-columns:minmax(220px,1fr) minmax(0,1.3fr) auto;gap:16px;padding:16px;border:1px solid var(--market-border);border-radius:var(--market-radius-card);background:var(--market-surface);box-shadow:var(--market-shadow)}.seller-application-person,.seller-application-details{min-width:0}.seller-application-person strong,.seller-application-details strong{display:block}.seller-application-person span,.seller-application-details span{display:block;color:var(--market-muted);font-size:12px;margin-top:5px;overflow-wrap:anywhere}.seller-application-status{width:max-content;max-width:100%;padding:4px 9px;border:1px solid var(--market-status-border);border-radius:var(--market-radius-pill);color:var(--market-status-text)!important;background:var(--market-status-bg);font-size:11px!important;font-weight:750;text-transform:capitalize}.seller-application-status.status-approved{color:var(--market-bg)!important;background:var(--market-purple-deep)}.seller-application-status.status-rejected,.seller-application-status.status-suspended{border-color:var(--market-purple);background:var(--market-bg)}.seller-application-documents{display:grid;gap:6px;margin-top:12px;padding:10px 12px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);background:var(--market-bg)}.seller-application-documents strong{font-size:12px}.seller-application-documents ul{display:grid;gap:5px;margin:0;padding:0;list-style:none}.seller-application-documents li,.seller-application-documents a,.seller-application-documents span{min-width:0;overflow-wrap:anywhere;font-size:12px}.seller-application-documents a{color:var(--market-purple-deep);font-weight:700;text-decoration:underline;text-underline-offset:2px}.seller-application-actions{display:flex;align-items:flex-start;justify-content:flex-end;gap:7px;flex-wrap:wrap}.seller-application-actions button{min-height:40px;border-radius:var(--market-radius-control);border:1px solid var(--market-border);padding:0 11px;font-size:12px;font-weight:750;color:var(--market-purple-deep);background:var(--market-surface)}.seller-application-actions .approve{border-color:var(--market-status-border);background:var(--market-status-bg);color:var(--market-status-text)}.seller-application-actions .reject{border-color:var(--market-purple);background:var(--market-bg);color:var(--market-purple-deep)}.seller-applications-manager .alert,.seller-applications-manager .note{margin:12px 18px;padding:12px;border:1px solid var(--market-status-border);border-radius:var(--market-radius-control);color:var(--market-status-text);background:var(--market-status-bg)}.seller-applications-manager .empty{margin:0 18px 18px;padding:14px;color:var(--market-muted);border:1px dashed var(--market-border);border-radius:var(--market-radius-control)}@media(max-width:800px){.seller-application-card{grid-template-columns:1fr}.seller-applications-head{align-items:flex-start;flex-direction:column}.seller-applications-tools{width:100%;flex-wrap:wrap}.seller-applications-tools select{flex:1;min-width:0}.seller-application-actions{justify-content:flex-start}.seller-application-actions button{flex:1 1 130px}}
      `}</style>
      <div className="seller-applications-head">
        <div><h2><Store size={17} /> Seller applications</h2><p>Review Business Seller and Trade Partner applications.</p></div>
        <div className="seller-applications-tools">
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter seller applications">
            {["all", "draft", "pending", "under_review", "approved", "rejected", "suspended"].map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
          </select>
          <button type="button" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>
        </div>
      </div>
      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="note" role="status">{notice}</div>}
      {loading ? <div className="empty" role="status">Loading seller applications…</div> : (
        <div className="seller-application-list">
          {applications.map((application) => (
            <article className="seller-application-card" key={application._id}>
              <div className="seller-application-person">
                {application.sellerType === "business" ? <Building2 size={20} /> : <ShieldCheck size={20} />}
                <strong>{application.businessName || "Unnamed seller"}</strong>
                <span>{application.applicant?.name || "Applicant details unavailable"} · {application.applicant?.email || "Email unavailable"}</span>
                <span>{application.sellerType === "business" ? "Business Seller" : "Trade Partner"}</span>
                <span className={`seller-application-status status-${String(application.status || "pending").replace(/[^a-z0-9-]/gi, "-")}`}>
                  {String(application.status || "pending").replace(/_/g, " ")}
                </span>
                <span>Submitted {dateText(application.submittedAt)}</span>
              </div>
              <div className="seller-application-details">
                <strong>{application.businessType || "Business type not supplied"}</strong>
                <span>{application.businessPhone} · {application.location}</span>
                <span>Representative: {application.representativeName} · {application.representativePhone}</span>
                {application.reviewNote && <span>Review note: {application.reviewNote}</span>}
                <div className="seller-application-documents">
                  <strong>Supporting documents</strong>
                  {Array.isArray(application.documents) && application.documents.length ? (
                    <ul>
                      {application.documents.map((document, index) => {
                        const href = safeDocumentUrl(document?.url);
                        return (
                          <li key={`${document?.name || "document"}-${index}`}>
                            {href ? (
                              <a href={href} target="_blank" rel="noopener noreferrer">
                                {document?.name || "Open document"}
                              </a>
                            ) : (
                              <span>{document?.name || "Document"} · link unavailable</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  ) : <span>No supporting documents submitted.</span>}
                </div>
              </div>
              <div className="seller-application-actions">
                {["pending", "under_review"].includes(application.status) && (
                  <>
                    <button type="button" onClick={() => review(application, "under_review")} disabled={busy === application._id}><Clock3 size={13} /> Under review</button>
                    <button type="button" className="approve" onClick={() => review(application, "approved")} disabled={busy === application._id}><CheckCircle2 size={13} /> Approve</button>
                    <button type="button" className="reject" onClick={() => review(application, "rejected")} disabled={busy === application._id}>Reject</button>
                  </>
                )}
                {application.status === "approved" && <button type="button" className="reject" onClick={() => review(application, "suspended")} disabled={busy === application._id}>Suspend</button>}
                {application.status === "suspended" && <button type="button" className="approve" onClick={() => review(application, "approved")} disabled={busy === application._id}>Reactivate</button>}
              </div>
            </article>
          ))}
          {!applications.length && !error && <div className="empty">No seller applications match this filter.</div>}
        </div>
      )}
    </section>
  );
}
