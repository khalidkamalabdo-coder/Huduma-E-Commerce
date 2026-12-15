// frontend/src/payment/WithdrawModal.jsx

import {
  useState,
  useMemo,
} from 'react';

import { secureFetch } from '../Auth/authApi';


const MAX_WITHDRAWAL = 100000;


const Icon = ({ children, size = 18, stroke = 1.9 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={stroke}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const PhoneIcon = () => (
  <Icon>
    <rect x="6" y="2" width="12" height="20" rx="2.5" />
    <path d="M11 18h2" />
  </Icon>
);
const CashIcon = () => (
  <Icon>
    <rect x="2" y="6" width="20" height="12" rx="2.5" />
    <circle cx="12" cy="12" r="2.6" />
  </Icon>
);
const LockIcon = () => (
  <Icon size={16} stroke={2}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);
const CloseIcon = () => (
  <Icon size={18}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Icon>
);
const Spinner = () => (
  <span className="wm-spinner" aria-hidden="true" />
);


const onlyDigits = (v) =>
  String(v ?? '').replace(/\D/g, '');

const normalizePhone = (raw) => {
  const d = onlyDigits(raw);
  if (!d) return '';
  if (d.startsWith('254')) return d.slice(0, 12);
  if (d.startsWith('0')) return `254${d.slice(1)}`.slice(0, 12);
  return `254${d}`.slice(0, 12);
};

const isValidPhone = (v) => /^254\d{9}$/.test(v);

const isValidAmount = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_WITHDRAWAL;
};


export default function WithdrawModal({
  onClose,
  onSuccess,
  availableBalance,
}) {
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('Payout');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState({ phone: false, amount: false, password: false });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] = useState('idle');

  const normalizedPhone = useMemo(() => normalizePhone(phone), [phone]);
  const phoneValid = useMemo(() => isValidPhone(normalizedPhone), [normalizedPhone]);
  const amountValid = useMemo(() => isValidAmount(amount), [amount]);
  const passwordValid = password.length >= 8;

  const canSubmit =
    phoneValid && amountValid && passwordValid && !isSubmitting;
  const formattedPhone = phoneValid
    ? `+254 ${normalizedPhone.slice(3, 6)} ${normalizedPhone.slice(6, 9)} ${normalizedPhone.slice(9)}`
    : 'Enter a valid recipient number';

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setStatus('');
    setStatusKind('idle');

    try {
      const response = await secureFetch('/api/mpesa/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          amount: Number(amount),
          purpose: purpose.trim() || 'Payout',
          currentPassword: password,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || data.message || 'Withdrawal failed.');
      }

      setStatus(data.message || 'Withdrawal submitted.');
      setStatusKind('success');

      setTimeout(() => {
        if (typeof onSuccess === 'function') onSuccess();
        if (typeof onClose === 'function') onClose();
      }, 900);
    } catch (err) {
      setStatus(err.message || 'Withdrawal failed.');
      setStatusKind('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="wm-back"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
    >
      <style>{styles}</style>
      <div
        className="wm-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Withdraw funds"
      >
        <header className="wm-head">
          <div>
            <div className="wm-eyebrow">WITHDRAWAL</div>
            <h2>Withdraw funds</h2>
            <p>
              Move money from the platform balance to a Safaricom number.
              {availableBalance != null && (
                <>
                  {' '}Available:{' '}
                  <b>
                    KES{' '}
                    {Number(availableBalance).toLocaleString()}
                  </b>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            className="wm-close"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </header>

        <form className="wm-form" onSubmit={submit} noValidate>
          <label className="wm-field">
            <span className="wm-label">Phone number (recipient)</span>
            <div
              className={
                'wm-input' +
                (touched.phone && phone && !phoneValid
                  ? ' invalid'
                  : phoneValid
                  ? ' valid'
                  : '')
              }
            >
              <span className="wm-prefix">
                <PhoneIcon />
              </span>
              <input
                type="tel"
                inputMode="numeric"
                placeholder="254 712 345 678"
                value={phone}
                onChange={(e) =>
                  setPhone(onlyDigits(e.target.value).slice(0, 12))
                }
                disabled={isSubmitting}
                spellCheck="false"
                onBlur={() => setTouched((current) => ({ ...current, phone: true }))}
                aria-invalid={Boolean(touched.phone && phone && !phoneValid)}
                aria-describedby={touched.phone && phone && !phoneValid ? 'wm-phone-error' : undefined}
              />
            </div>
            {touched.phone && phone && !phoneValid && (
              <span className="wm-validation" id="wm-phone-error" role="alert">
                Enter a valid Safaricom number, such as 0712 345 678.
              </span>
            )}
          </label>

          <label className="wm-field">
            <span className="wm-label">Amount (KES)</span>
            <div
              className={
                'wm-input' +
                (touched.amount && amount && !amountValid
                  ? ' invalid'
                  : amountValid
                  ? ' valid'
                  : '')
              }
            >
              <span className="wm-prefix">
                <CashIcon />
                <em>KES</em>
              </span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={amount}
                onChange={(e) =>
                  setAmount(onlyDigits(e.target.value).slice(0, 6))
                }
                disabled={isSubmitting}
                spellCheck="false"
                onBlur={() => setTouched((current) => ({ ...current, amount: true }))}
                aria-invalid={Boolean(touched.amount && amount && !amountValid)}
                aria-describedby={touched.amount && amount && !amountValid ? 'wm-amount-error' : 'wm-amount-hint'}
              />
            </div>
            {touched.amount && amount && !amountValid ? (
              <span className="wm-validation" id="wm-amount-error" role="alert">
                Enter a whole amount between KES 1 and KES {MAX_WITHDRAWAL.toLocaleString()}.
              </span>
            ) : (
              <span className="wm-hint" id="wm-amount-hint">
                Between KES 1 and KES {MAX_WITHDRAWAL.toLocaleString()}
              </span>
            )}
          </label>

          <label className="wm-field">
            <span className="wm-label">Purpose (optional)</span>
            <div className="wm-input">
              <input
                type="text"
                placeholder="e.g. Petty cash, Salary top-up"
                value={purpose}
                maxLength={120}
                onChange={(e) => setPurpose(e.target.value)}
                disabled={isSubmitting}
                spellCheck="false"
              />
            </div>
          </label>

          <label className="wm-field">
            <span className="wm-label">Re-enter your password</span>
            <div
              className={
                'wm-input' +
                (touched.password && password && !passwordValid ? ' invalid' : '')
              }
            >
              <span className="wm-prefix">
                <LockIcon />
              </span>
              <input
                type="password"
                placeholder="Your current admin password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isSubmitting}
                autoComplete="current-password"
                spellCheck="false"
                onBlur={() => setTouched((current) => ({ ...current, password: true }))}
                aria-invalid={Boolean(touched.password && password && !passwordValid)}
                aria-describedby={touched.password && password && !passwordValid ? 'wm-password-error' : undefined}
              />
            </div>
            {touched.password && password && !passwordValid ? (
              <span className="wm-validation" id="wm-password-error" role="alert">
                Enter at least 8 characters.
              </span>
            ) : (
              <span className="wm-hint">Required to authorise this payout.</span>
            )}
          </label>

          <section className="wm-summary" aria-label="Withdrawal summary">
            <div><span>Recipient</span><strong>{formattedPhone}</strong></div>
            <div><span>Requested amount</span><strong>{amountValid ? `KES ${Number(amount).toLocaleString('en-KE')}` : '—'}</strong></div>
          </section>

          {status && (
            <div
              className={'wm-status wm-' + statusKind}
              role={statusKind === 'error' ? 'alert' : 'status'}
            >
              {status}
            </div>
          )}

          <div className="wm-actions">
            <button
              type="button"
              className="wm-btn wm-btn-ghost"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="wm-btn wm-btn-primary"
              disabled={!canSubmit}
            >
              {isSubmitting ? (
                <>
                  <Spinner /> Processing…
                </>
              ) : (
                <>
                  Withdraw KES {amountValid ? amount : '—'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


const styles = `
.wm-back{position:fixed;inset:0;background:color-mix(in srgb,var(--market-purple-deep) 55%,transparent);backdrop-filter:blur(6px);display:grid;place-items:center;padding:18px;z-index:200}
.wm-modal{width:min(100%,480px);max-height:calc(100vh - 40px);overflow-y:auto;background:var(--market-surface);border-radius:18px;padding:24px;box-shadow:var(--market-shadow);font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--market-purple-deep)}
.wm-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--market-border)}
.wm-eyebrow{font-size:10px;font-weight:900;letter-spacing:.14em;color:var(--market-purple)}
.wm-head h2{margin:6px 0 6px;font-size:22px;letter-spacing:-.02em;color:var(--market-purple-deep)}
.wm-head p{margin:0;color:var(--market-muted);font-size:12px;line-height:1.55}
.wm-head p b{color:var(--market-purple-deep)}
.wm-close{width:34px;height:34px;border:1px solid var(--market-border);background:var(--market-surface);color:var(--market-purple-deep);border-radius:10px;display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0}
.wm-close:hover{background:var(--market-bg)}
.wm-form{display:grid;gap:16px}
.wm-field{display:grid;gap:6px}
.wm-label{font-size:11.5px;font-weight:800;color:var(--market-purple-deep);letter-spacing:.01em;text-transform:uppercase}
.wm-input{display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border:1.5px solid var(--market-border);border-radius:12px;background:var(--market-surface);transition:border-color .15s ease, box-shadow .15s ease}
.wm-input:hover{border-color:var(--market-purple)}
.wm-input:focus-within{border-color:var(--market-purple);box-shadow:0 0 0 4px var(--market-status-border)}
.wm-input.valid{border-color:var(--market-status-border)}
.wm-input.valid:focus-within{border-color:var(--market-purple);box-shadow:0 0 0 4px var(--market-status-border)}
.wm-input.invalid{border-color:var(--market-status-border)}
.wm-input.invalid:focus-within{border-color:var(--market-purple-deep);box-shadow:0 0 0 4px var(--market-status-border)}
.wm-input input{flex:1;min-width:0;height:100%;border:0;outline:0;background:transparent;font-size:14.5px;font-weight:600;color:var(--market-purple-deep);font-family:inherit}
.wm-input input::placeholder{color:var(--market-muted);font-weight:500}
.wm-input input:disabled{cursor:not-allowed;color:var(--market-muted)}
.wm-prefix{display:inline-flex;align-items:center;gap:6px;color:var(--market-muted);flex-shrink:0;padding-right:10px;border-right:1px solid var(--market-border);height:22px}
.wm-prefix em{font-style:normal;font-size:12px;font-weight:900;color:var(--market-purple-deep);letter-spacing:.02em}
.wm-hint{font-size:10.5px;color:var(--market-muted);line-height:1.45}
.wm-validation{padding:7px 9px;border-radius:9px;color:var(--market-purple-deep);background:var(--market-status-bg);font-size:11px;font-weight:700;line-height:1.45}
.wm-status{margin-top:4px;padding:10px 12px;border-radius:10px;font-size:12px;line-height:1.55;border:1px solid transparent}
.wm-success{background:var(--market-purple-soft);border-color:var(--market-status-border);color:var(--market-purple-deep)}
.wm-error{background:var(--market-bg);border-color:var(--market-purple);color:var(--market-purple-deep)}
.wm-idle{background:var(--market-bg);border-color:var(--market-border);color:var(--market-purple-deep)}
.wm-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px;border:1px solid var(--market-border);border-radius:var(--market-radius-control);background:var(--market-bg)}
.wm-summary>div{min-width:0;display:grid;gap:4px}
.wm-summary span{font-size:10px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:var(--market-muted)}
.wm-summary strong{font-size:12px;overflow-wrap:anywhere;color:var(--market-purple-deep)}
.wm-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:6px}
.wm-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 18px;border-radius:10px;border:1px solid transparent;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;transition:background .12s ease, opacity .12s ease, border-color .12s ease}
.wm-btn-ghost{background:var(--market-surface);border-color:var(--market-border);color:var(--market-purple-deep)}
.wm-btn-ghost:hover:not(:disabled){background:var(--market-bg)}
.wm-btn-primary{background:linear-gradient(135deg,var(--market-purple),var(--market-purple-deep));color:var(--market-surface);border-color:var(--market-purple-deep);box-shadow:var(--market-shadow)}
.wm-btn-primary:hover:not(:disabled){transform:translateY(-1px);box-shadow:var(--market-shadow)}
.wm-btn:disabled{opacity:.55;cursor:not-allowed;transform:none;box-shadow:none}
.wm-spinner{width:14px;height:14px;border-radius:50%;border:2px solid var(--market-purple-soft);border-top-color:var(--market-surface);animation:wm-spin .7s linear infinite;flex-shrink:0}
@keyframes wm-spin{to{transform:rotate(360deg)}}
@media (max-width:480px){
  .wm-modal{padding:20px;border-radius:16px}
  .wm-head h2{font-size:19px}
  .wm-input{height:46px}
  .wm-actions{flex-direction:column-reverse}
  .wm-btn{width:100%}
  .wm-summary{grid-template-columns:1fr}
}
`;