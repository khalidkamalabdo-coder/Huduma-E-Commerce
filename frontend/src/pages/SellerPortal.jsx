import { useEffect, useState } from "react";
import { ArrowLeft, Building2, BriefcaseBusiness, CheckCircle2, Clock3, ShieldCheck, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { secureFetch } from "../Auth/authApi";

const json = (response) => response.json().catch(() => ({}));
const dateText = (value) => {
  if (!value || Number.isNaN(new Date(value).getTime())) return "";
  return new Date(value).toLocaleString();
};

export default function SellerPortal() {
  const [application, setApplication] = useState(null);
  const [sellerType, setSellerType] = useState("business");
  const [form, setForm] = useState({
    businessName: "",
    businessEmail: "",
    businessPhone: "",
    businessType: "",
    registrationNumber: "",
    location: "",
    representativeName: "",
    representativePhone: "",
    experience: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    secureFetch("/api/auth/seller/application").then(async (response) => {
      const data = await json(response);
      if (!active) return;
      if (response.status === 401) {
        setLoading(false);
        return;
      }
      if (!response.ok) throw new Error(data.message || "Unable to load seller application.");
      if (data.data) {
        setApplication(data.data);
        setSellerType(data.data.sellerType || "business");
        setForm((current) => ({
          ...current,
          businessName: data.data.businessName || "",
          businessEmail: data.data.businessEmail || "",
          businessPhone: data.data.businessPhone || "",
          businessType: data.data.businessType || "",
          registrationNumber: data.data.registrationNumber || "",
          location: data.data.location || "",
          representativeName: data.data.representativeName || "",
          representativePhone: data.data.representativePhone || "",
          experience: data.data.experience || "",
        }));
      }
    }).catch((loadError) => setError(loadError.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const save = async (submit = false) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await secureFetch("/api/auth/seller/application", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, sellerType, categories: [] }),
      });
      const savedData = await json(saved);
      if (!saved.ok) throw new Error(savedData.message || "Unable to save your application.");
      let nextApplication = savedData.data;
      if (submit) {
        const submitted = await secureFetch("/api/auth/seller/application/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const submittedData = await json(submitted);
        if (!submitted.ok) throw new Error(submittedData.message || "Unable to submit your application.");
        nextApplication = submittedData.data;
        setNotice("Application submitted. It is pending administrator review.");
      } else {
        setNotice("Application saved as a draft.");
      }
      setApplication(nextApplication);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setSaving(false);
    }
  };

  const status = typeof application?.status === "string" ? application.status : "";
  const statusLabel = status.replace("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  const restricted = ["pending", "under_review", "approved"].includes(status);

  return (
    <main style={{ minHeight: "100vh", background: "var(--market-bg)", color: "var(--market-purple-deep)", fontFamily: "Inter, system-ui, sans-serif" }}>
      <style>{`
        .seller-portal-shell{max-width:1120px;margin:auto;padding:28px 20px 64px}
        .seller-portal-nav{display:flex;align-items:center;justify-content:space-between;margin-bottom:28px}
        .seller-portal-brand{display:flex;align-items:center;gap:10px;font-weight:850}
        .seller-portal-brand span{width:38px;height:38px;border-radius:var(--market-radius-control);background:var(--market-purple);color:var(--market-surface);display:grid;place-items:center}
        .seller-portal-back{display:inline-flex;align-items:center;gap:7px;color:var(--market-purple);text-decoration:none;font-weight:700}
        .seller-portal-grid{display:grid;grid-template-columns:minmax(0,.72fr) minmax(420px,1.28fr);gap:24px}
        .seller-portal-side,.seller-portal-card{border:1px solid var(--market-border);border-radius:var(--market-radius-card);background:var(--market-surface);box-shadow:var(--market-shadow)}
        .seller-portal-side{padding:28px}
        .seller-portal-side h1{font-size:42px;line-height:1.04;letter-spacing:-.05em;margin:12px 0}
        .seller-portal-side p{color:var(--market-muted);line-height:1.7}
        .seller-type-grid{display:grid;gap:10px;margin-top:22px}
        .seller-type{display:flex;gap:12px;text-align:left;padding:14px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);background:var(--market-surface);color:var(--market-purple-deep);transition:background var(--market-motion-fast),border-color var(--market-motion-fast),color var(--market-motion-fast)}
        .seller-type.active{border-color:var(--market-purple);background:var(--market-status-bg);color:var(--market-purple)}
        .seller-type strong{display:block;color:var(--market-purple-deep)}
        .seller-portal-card{padding:26px}
        .seller-portal-card h2{margin:0 0 18px;font-size:20px}
        .seller-fields{display:grid;grid-template-columns:1fr 1fr;gap:14px}
        .seller-field{display:grid;gap:7px}
        .seller-field.full{grid-column:1/-1}
        .seller-field label{font-size:12px;font-weight:750;color:var(--market-purple-deep)}
        .seller-field input,.seller-field textarea{width:100%;min-height:44px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);padding:10px 12px;font:inherit;color:var(--market-purple-deep);background:var(--market-surface)}
        .seller-field textarea{min-height:90px;resize:vertical}
        .seller-field input:focus,.seller-field textarea:focus{border-color:var(--market-purple);outline:3px solid var(--market-focus-ring);outline-offset:1px}
        .seller-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:18px}
        .seller-button{min-height:44px;border-radius:var(--market-radius-control);border:1px solid var(--market-border);background:var(--market-surface);color:var(--market-purple-deep);padding:0 16px;font-weight:800;transition:background var(--market-motion-fast),border-color var(--market-motion-fast)}
        .seller-button.primary{border-color:var(--market-purple);background:var(--market-purple);color:var(--market-surface)}
        .seller-button:focus-visible,.seller-type:focus-visible,.seller-portal-back:focus-visible{outline:3px solid var(--market-focus-ring);outline-offset:3px}
        .seller-status{display:flex;gap:12px;padding:14px;border:1px solid var(--market-status-border);border-radius:var(--market-radius-control);background:var(--market-status-bg);color:var(--market-purple-deep)}
        .seller-status strong{display:block;color:var(--market-purple-deep)}
        .seller-status-date{display:block;margin-top:6px;color:var(--market-muted);font-size:12px}
        .seller-message{padding:12px;border:1px solid var(--market-status-border);border-radius:var(--market-radius-control);font-size:13px}
        .seller-message.error{background:var(--market-status-bg);color:var(--market-status-text)}
        .seller-message.notice{background:var(--market-bg);color:var(--market-purple)}
        @media(max-width:800px){.seller-portal-grid{grid-template-columns:1fr}.seller-fields{grid-template-columns:1fr}.seller-field.full{grid-column:auto}.seller-portal-side h1{font-size:34px}}
      `}</style>
      <div className="seller-portal-shell">
        <nav className="seller-portal-nav">
          <div className="seller-portal-brand"><span><Store size={19} /></span> HUDUMA SELLER PORTAL</div>
          <Link className="seller-portal-back" to="/"><ArrowLeft size={16} /> Back to marketplace</Link>
        </nav>
        <div className="seller-portal-grid">
          <aside className="seller-portal-side">
            <span style={{ color: "var(--market-purple)", fontWeight: 800, fontSize: 12, letterSpacing: ".12em" }}>GROW WITH HUDUMA</span>
            <h1>Build your store. Reach more buyers.</h1>
            <p>Choose the seller pathway that matches your business. Buyers remain buyers until an administrator approves a seller application.</p>
            <div className="seller-type-grid">
              <button type="button" className={`seller-type ${sellerType === "business" ? "active" : ""}`} onClick={() => setSellerType("business")} disabled={restricted}>
                <Building2 size={22} /><span><strong>Business Seller</strong>Registered retail, wholesale, or commercial business.</span>
              </button>
              <button type="button" className={`seller-type ${sellerType === "trade_partner" ? "active" : ""}`} onClick={() => setSellerType("trade_partner")} disabled={restricted}>
                <BriefcaseBusiness size={22} /><span><strong>Trade Partner</strong>Independent suppliers, traders, farmers, or service providers.</span>
              </button>
            </div>
          </aside>
          <section className="seller-portal-card">
            {loading ? <p>Loading application…</p> : (
              <>
                {status && (
                  <div className="seller-status" role="status">
                    {status === "approved" ? <CheckCircle2 size={22} /> : status === "pending" || status === "under_review" ? <Clock3 size={22} /> : <ShieldCheck size={22} />}
                    <div><strong>{status === "draft" ? "Draft" : statusLabel}</strong>
                      {status === "approved" ? "Approved. Seller privileges are active." : status === "pending" ? "Pending administrator review." : status === "under_review" ? "Your application is under review." : status === "rejected" ? application?.reviewNote || "Your application was not approved. Update the information below and resubmit." : application?.reviewNote || "Complete and submit the information below."}
                      {dateText(application?.submittedAt) && <small className="seller-status-date">Submitted {dateText(application.submittedAt)}</small>}
                    </div>
                  </div>
                )}
                {error && <p className="seller-message error" role="alert">{error}</p>}
                {notice && <p className="seller-message notice" role="status">{notice}</p>}
                <h2>Seller application</h2>
                {!application || status === "draft" || status === "rejected" ? (
                  <>
                    <div className="seller-fields">
                      {[
                        ["businessName", "Business or trading name", "text"],
                        ["businessEmail", "Business email", "email"],
                        ["businessPhone", "Business phone", "tel"],
                        ["businessType", "Business type", "text"],
                        ["registrationNumber", "Registration number (if applicable)", "text"],
                        ["location", "Business location", "text"],
                        ["representativeName", "Representative name", "text"],
                        ["representativePhone", "Representative phone", "tel"],
                      ].map(([name, label, type]) => (
                        <div className="seller-field" key={name}>
                          <label htmlFor={name}>{label}</label>
                          <input id={name} name={name} type={type} value={form[name]} onChange={update} required={["businessName", "businessEmail", "businessPhone", "location", "representativeName", "representativePhone"].includes(name)} />
                        </div>
                      ))}
                      <div className="seller-field full">
                        <label htmlFor="experience">Experience or listing details</label>
                        <textarea id="experience" name="experience" value={form.experience} onChange={update} />
                      </div>
                    </div>
                    <div className="seller-actions">
                      <button type="button" className="seller-button" onClick={() => save(false)} disabled={saving}>{saving ? "Saving…" : "Save draft"}</button>
                      <button type="button" className="seller-button primary" onClick={() => save(true)} disabled={saving}>{saving ? "Submitting…" : "Submit for review"}</button>
                    </div>
                  </>
                ) : restricted ? (
                  <p style={{ color: "var(--market-purple)", lineHeight: 1.6 }}>Restricted seller functionality will remain unavailable until this application is approved.</p>
                ) : null}
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
