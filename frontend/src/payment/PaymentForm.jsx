import { useState, useMemo } from 'react';
import { secureFetch } from '../Auth/authApi';


/* =========================================================
   ICONS (inline, no dependency)
   ========================================================= */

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
    <path d="M6 10v.01M18 14v.01" />
  </Icon>
);

const ShieldIcon = () => (
  <Icon>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </Icon>
);

const LockIcon = () => (
  <Icon size={14} stroke={2}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </Icon>
);

const Spinner = () => (
  <span className="mpesa-spinner" aria-hidden="true" />
);

const CheckIcon = () => (
  <Icon size={16} stroke={2.4}>
    <polyline points="20 6 9 17 4 12" />
  </Icon>
);

const AlertIcon = () => (
  <Icon size={16} stroke={2.4}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 8v4M12 16h.01" />
  </Icon>
);

const InfoIcon = () => (
  <Icon size={16} stroke={2.2}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4M12 8h.01" />
  </Icon>
);


/* =========================================================
   HELPERS
   ========================================================= */

const MAX_PHONE_DIGITS = 12;
/* Strip every non-digit character. */
const onlyDigits = (value) =>
  String(value ?? '').replace(/\D/g, '');

/*
 * Convert whatever the user typed to the 254XXXXXXXXX form
 * expected by the Safaricom STK endpoint.
 *
 * Accepts any of: 0712345678 | 712345678 | 254712345678
 * Never truncates silently if the input is short — instead
 * returns an incomplete value, and validity is checked
 * separately by isKenyanMobile().
 */
const normalizeToKenyan = (raw) => {
  const digits = onlyDigits(raw);

  if (!digits) return '';

  if (digits.startsWith('254')) {
    return digits.slice(0, MAX_PHONE_DIGITS);
  }

  if (digits.startsWith('0')) {
    return `254${digits.slice(1)}`.slice(0, MAX_PHONE_DIGITS);
  }

  return `254${digits}`.slice(0, MAX_PHONE_DIGITS);
};

/* Final-form validity check for the API payload. */
const isKenyanMobile = (normalized) => /^254\d{9}$/.test(normalized);

/* Pretty-print for the live preview hint. */
const formatPreview = (normalized) => {
  if (!isKenyanMobile(normalized)) return '';
  const local = normalized.slice(3);
  return `+254 ${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6, 9)}`;
};

/* Amount validity. */
const isAmountValid = (value) => {
  const n = Number(value);
  return (
    Number.isFinite(n) &&
    Number.isInteger(n) &&
    n >= 1 &&
    n <= 150000
  );
};


/* =========================================================
   COMPONENT
   ========================================================= */

const PaymentForm = () => {
  /* Raw digits exactly as typed. No reformatting while typing. */
  const [phone, setPhone] = useState('254708374149');
  const [amount, setAmount] = useState('1');

  const [status, setStatus] = useState('');
  const [statusKind, setStatusKind] = useState('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPhoneError, setShowPhoneError] = useState(false);

  const normalizedPhone = useMemo(
    () => normalizeToKenyan(phone),
    [phone]
  );

  const phoneValid = useMemo(
    () => isKenyanMobile(normalizedPhone),
    [normalizedPhone]
  );

  const amountValid = useMemo(
    () => isAmountValid(amount),
    [amount]
  );

  const canSubmit = phoneValid && amountValid && !isSubmitting;

  const previewText = useMemo(
    () => formatPreview(normalizedPhone),
    [normalizedPhone]
  );

  const handlePhoneChange = (event) => {
    /* Only digits get through; the field never reformats itself,
       so the cursor never jumps and keystrokes are never lost. */
    const digits = onlyDigits(event.target.value).slice(
      0,
      MAX_PHONE_DIGITS
    );

    setPhone(digits);
    setShowPhoneError(false);

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handleAmountChange = (event) => {
    const digits = onlyDigits(event.target.value).slice(0, 6);
    setAmount(digits);

    if (statusKind === 'error') {
      setStatus('');
      setStatusKind('idle');
    }
  };

  const handlePhoneBlur = () => {
    if (phone && !phoneValid) {
      setShowPhoneError(true);
    }
  };

  const handlePayment = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    if (!phoneValid) {
      setShowPhoneError(true);
      setStatus(
        'Enter a valid Safaricom number (e.g. 0712 345 678 or 254 712 345 678).'
      );
      setStatusKind('error');
      return;
    }

    if (!amountValid) {
      setStatus(
        'Enter an amount between KES 1 and KES 150,000.'
      );
      setStatusKind('error');
      return;
    }

    setStatusKind('pending');
    setStatus('Sending STK push to your phone…');
    setIsSubmitting(true);

    try {
      const response = await secureFetch('/api/mpesa/stkpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          amount: Number(amount),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || data.error || 'Failed to initiate payment.');
      }

      setStatus(
        data.message ||
          'STK push sent. Check your phone to authorise the payment.'
      );
      setStatusKind('success');

      console.log(
        'CheckoutRequestID:',
        data?.data?.CheckoutRequestID
      );
    } catch (error) {
      console.error(error);
      setStatus(
        error?.message ||
          'Failed to initiate payment. Please try again.'
      );
      setStatusKind('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mpesa-shell">
      <style>{styles}</style>

      <div
        className="mpesa-card"
        role="region"
        aria-label="M-Pesa payment form"
      >
        {/* ---------- HEADER ---------- */}
        <header className="mpesa-header">
          <div className="mpesa-brand">
            <div className="mpesa-mark" aria-hidden="true">
              <ShieldIcon />
            </div>
            <div className="mpesa-brand-text">
              <strong>M-Pesa Payment</strong>
              <span>Safaricom STK Push · Sandbox</span>
            </div>
          </div>

          <div className="mpesa-secure-pill">
            <LockIcon />
            <span>Safaricom</span>
          </div>
        </header>

        {/* ---------- INTRO ---------- */}
        <p className="mpesa-intro">
          Enter your Safaricom number and the amount. You will
          receive a prompt on your phone to authorise the payment.
        </p>

        {/* ---------- FORM ---------- */}
        <form
          className="mpesa-form"
          onSubmit={handlePayment}
          noValidate
        >
          {/* Phone */}
          <label className="mpesa-field">
            <span className="mpesa-label">Phone number</span>

            <div
              className={
                'mpesa-input-wrap' +
                (showPhoneError && !phoneValid ? ' invalid' : '') +
                (phoneValid ? ' valid' : '')
              }
            >
              <span className="mpesa-prefix" aria-hidden="true">
                <PhoneIcon />
              </span>

              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="254 712 345 678"
                value={phone}
                onChange={handlePhoneChange}
                onBlur={handlePhoneBlur}
                disabled={isSubmitting}
                aria-label="Safaricom phone number"
                aria-invalid={showPhoneError && !phoneValid}
                aria-describedby={showPhoneError && !phoneValid ? 'mpesa-phone-error' : 'mpesa-phone-hint'}
                spellCheck="false"
              />
            </div>

            {showPhoneError && !phoneValid ? (
              <span className="mpesa-hint mpesa-hint-error" id="mpesa-phone-error" role="alert">
                Enter a valid Safaricom number, such as 0712 345 678.
              </span>
            ) : previewText ? (
              <span className="mpesa-hint mpesa-hint-ok" id="mpesa-phone-hint">
                Will send to: <b>{previewText}</b>
              </span>
            ) : (
              <span className="mpesa-hint" id="mpesa-phone-hint">
                Accepts 07XX XXX XXX or 254 7XX XXX XXX. Sandbox
                test number pre-filled.
              </span>
            )}
          </label>

          {/* Amount */}
          <label className="mpesa-field">
            <span className="mpesa-label">Amount</span>

            <div
              className={
                'mpesa-input-wrap' +
                (amount && !amountValid ? ' invalid' : '') +
                (amountValid ? ' valid' : '')
              }
            >
              <span className="mpesa-prefix" aria-hidden="true">
                <CashIcon />
                <em>KES</em>
              </span>

              <input
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={amount}
                onChange={handleAmountChange}
                disabled={isSubmitting}
                aria-label="Amount in Kenyan shillings"
                aria-invalid={Boolean(amount && !amountValid)}
                aria-describedby={amount && !amountValid ? 'mpesa-amount-error' : 'mpesa-amount-hint'}
                spellCheck="false"
              />
            </div>

            {amount && !amountValid ? (
              <span className="mpesa-hint mpesa-hint-error" id="mpesa-amount-error" role="alert">
                Enter a whole amount between KES 1 and KES 150,000.
              </span>
            ) : (
              <span className="mpesa-hint" id="mpesa-amount-hint">
                Between KES 1 and KES 150,000
              </span>
            )}
          </label>

          <section className="mpesa-summary" aria-label="Payment summary">
            <div>
              <span>Recipient</span>
              <strong>{previewText || 'Enter a valid phone number'}</strong>
            </div>
            <div>
              <span>Payment amount</span>
              <strong>{amountValid ? `KES ${Number(amount).toLocaleString('en-KE')}` : '—'}</strong>
            </div>
          </section>

          {/* Submit */}
          <button
            type="submit"
            className="mpesa-pay"
            disabled={!canSubmit}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Spinner />
                <span>Sending STK push…</span>
              </>
            ) : (
              <>
                <CashIcon />
                <span>
                  Pay KES {amountValid ? amount : '—'} now
                </span>
              </>
            )}
          </button>
        </form>

        {/* ---------- STATUS ---------- */}
        {status && (
          <div
            className={`mpesa-status mpesa-status-${statusKind}`}
            role={statusKind === 'error' ? 'alert' : 'status'}
          >
            <span className="mpesa-status-icon">
              {statusKind === 'success' && <CheckIcon />}
              {statusKind === 'error' && <AlertIcon />}
              {statusKind === 'pending' && <Spinner />}
              {statusKind === 'idle' && <InfoIcon />}
            </span>

            <span className="mpesa-status-text">{status}</span>
          </div>
        )}

        {/* ---------- FOOTER ---------- */}
        <footer className="mpesa-footer">
          <LockIcon />
          <span>
            Payments are processed by Safaricom. You will never be
            asked for your M-Pesa PIN on this page.
          </span>
        </footer>
      </div>
    </div>
  );
};

export default PaymentForm;


/* =========================================================
   STYLES
   ========================================================= */

const styles = `
  .mpesa-shell {
    --mpesa-accent: var(--market-purple);
    --mpesa-accent-strong: var(--market-purple-deep);
    --mpesa-status-soft: var(--market-status-bg);
    --mpesa-focus-ring: var(--market-status-border);

    --mpesa-ink: var(--market-purple-deep);
    --mpesa-ink-soft: var(--market-muted);
    --mpesa-ink-muted: var(--market-muted);

    --mpesa-line: var(--market-border);
    --mpesa-line-strong: var(--market-purple);

    --mpesa-error-accent: var(--market-purple-deep);
    --mpesa-error-soft: var(--market-status-bg);

    --mpesa-warning-accent: var(--market-purple-deep);
    --mpesa-warning-soft: var(--market-status-bg);

    display: flex;
    justify-content: center;
    padding: 8px 0 4px;
    font-family: Inter, system-ui, -apple-system, "Segoe UI", Roboto,
      Helvetica, Arial, sans-serif;
    color: var(--mpesa-ink);
    box-sizing: border-box;
    width: 100%;
  }

  .mpesa-shell *,
  .mpesa-shell *::before,
  .mpesa-shell *::after {
    box-sizing: border-box;
  }

  .mpesa-card {
    width: 100%;
    max-width: 520px;
    background: var(--market-surface);
    border: 1px solid var(--mpesa-line);
    border-radius: 20px;
    padding: clamp(16px, 4vw, 24px);
    box-shadow:
      var(--market-shadow);
  }

  /* ---------- HEADER ---------- */

  .mpesa-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--mpesa-line);
    margin-bottom: 16px;
  }

  .mpesa-brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .mpesa-mark {
    width: clamp(34px, 8vw, 40px);
    height: clamp(34px, 8vw, 40px);
    border-radius: 12px;
    display: grid;
    place-items: center;
    color: var(--market-surface);
    background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
    box-shadow: var(--market-shadow);
    flex-shrink: 0;
  }

  .mpesa-brand-text {
    min-width: 0;
  }

  .mpesa-brand-text strong {
    display: block;
    font-size: clamp(13.5px, 3.6vw, 15px);
    font-weight: 800;
    letter-spacing: -0.01em;
    color: var(--mpesa-ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mpesa-brand-text span {
    display: block;
    font-size: clamp(10px, 2.7vw, 11px);
    color: var(--mpesa-ink-muted);
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mpesa-secure-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--mpesa-status-soft);
    border: 1px solid var(--market-status-border);
    color: var(--mpesa-accent-strong);
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    flex-shrink: 0;
  }

  /* ---------- INTRO ---------- */

  .mpesa-intro {
    margin: 0 0 18px;
    font-size: clamp(11.5px, 3vw, 12.5px);
    line-height: 1.6;
    color: var(--mpesa-ink-soft);
  }

  .mpesa-summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    padding: 13px 15px;
    border: 1px solid var(--mpesa-line);
    border-radius: 12px;
    background: var(--market-bg);
  }

  .mpesa-summary > div {
    min-width: 0;
    display: grid;
    gap: 4px;
  }

  .mpesa-summary span {
    color: var(--mpesa-ink-muted);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .04em;
    text-transform: uppercase;
  }

  .mpesa-summary strong {
    color: var(--mpesa-ink);
    font-size: 12px;
    overflow-wrap: anywhere;
  }

  /* ---------- FORM ---------- */

  .mpesa-form {
    display: grid;
    gap: clamp(12px, 3vw, 16px);
  }

  .mpesa-field {
    display: grid;
    gap: 6px;
  }

  .mpesa-label {
    font-size: clamp(11px, 2.9vw, 11.5px);
    font-weight: 700;
    color: var(--mpesa-ink-soft);
    letter-spacing: 0.01em;
  }

  .mpesa-input-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    height: clamp(46px, 11vw, 50px);
    padding: 0 clamp(12px, 3.4vw, 14px);
    border: 1.5px solid var(--mpesa-line);
    border-radius: 12px;
    background: var(--market-surface);
    transition:
      border-color 0.15s ease,
      box-shadow 0.15s ease,
      background 0.15s ease;
  }

  .mpesa-input-wrap:hover {
    border-color: var(--mpesa-line-strong);
  }

  .mpesa-input-wrap:focus-within {
    border-color: var(--mpesa-accent);
    box-shadow: 0 0 0 4px var(--mpesa-focus-ring);
    background: var(--market-surface);
  }

  .mpesa-input-wrap.valid {
    border-color: var(--market-status-border);
  }

  .mpesa-input-wrap.valid:focus-within {
    border-color: var(--mpesa-accent);
  }

  .mpesa-input-wrap.invalid {
    border-color: var(--market-status-border);
  }

  .mpesa-input-wrap.invalid:focus-within {
    border-color: var(--mpesa-error-accent);
    box-shadow: 0 0 0 4px var(--market-status-border);
  }

  .mpesa-prefix {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--mpesa-ink-muted);
    flex-shrink: 0;
    padding-right: 10px;
    border-right: 1px solid var(--mpesa-line);
    height: 22px;
  }

  .mpesa-prefix em {
    font-style: normal;
    font-size: 12px;
    font-weight: 800;
    color: var(--mpesa-ink-soft);
    letter-spacing: 0.01em;
  }

  .mpesa-input-wrap input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    outline: 0;
    background: transparent;
    font-size: clamp(14px, 3.8vw, 15px);
    font-weight: 600;
    color: var(--mpesa-ink);
    font-family: inherit;
    letter-spacing: 0.01em;
  }

  .mpesa-input-wrap input::placeholder {
    color: var(--market-muted);
    font-weight: 500;
  }

  .mpesa-input-wrap input:disabled {
    cursor: not-allowed;
    color: var(--mpesa-ink-muted);
  }

  .mpesa-hint {
    font-size: clamp(10px, 2.7vw, 10.5px);
    color: var(--mpesa-ink-muted);
    line-height: 1.45;
  }

  .mpesa-hint-ok {
    color: var(--mpesa-accent-strong);
  }

  .mpesa-hint-ok b {
    font-weight: 800;
    letter-spacing: 0.01em;
  }

  .mpesa-hint-error {
    padding: 7px 9px;
    border-radius: 9px;
    color: var(--market-purple-deep);
    background: var(--market-status-bg);
    font-weight: 700;
  }

  /* ---------- PAY BUTTON ---------- */

  .mpesa-pay {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: clamp(46px, 12vw, 52px);
    margin-top: 4px;
    border: 0;
    border-radius: 12px;
    color: var(--market-surface);
    font-size: clamp(13px, 3.5vw, 14px);
    font-weight: 800;
    letter-spacing: 0.01em;
    cursor: pointer;
    background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
    box-shadow: var(--market-shadow);
    transition:
      transform 0.12s ease,
      box-shadow 0.15s ease,
      opacity 0.15s ease;
    -webkit-tap-highlight-color: transparent;
  }

  .mpesa-pay:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: var(--market-shadow);
  }

  .mpesa-pay:active:not(:disabled) {
    transform: translateY(0);
    box-shadow: var(--market-shadow);
  }

  .mpesa-pay:focus-visible {
    outline: 0;
    box-shadow:
      0 0 0 4px var(--mpesa-focus-ring),
      var(--market-shadow);
  }

  .mpesa-pay:disabled {
    cursor: not-allowed;
    opacity: 0.55;
    box-shadow: none;
    transform: none;
  }

  /* ---------- SPINNER ---------- */

  .mpesa-spinner {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 2px solid var(--market-purple-soft);
    border-top-color: var(--market-surface);
    animation: mpesa-spin 0.7s linear infinite;
    flex-shrink: 0;
  }

  .mpesa-status .mpesa-spinner {
    border-color: var(--market-status-border);
    border-top-color: var(--mpesa-warning-accent);
  }

  @keyframes mpesa-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* ---------- STATUS ---------- */

  .mpesa-status {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-top: 16px;
    padding: 12px 14px;
    border-radius: 12px;
    font-size: clamp(11.5px, 3vw, 12px);
    line-height: 1.55;
    border: 1px solid transparent;
    animation: mpesa-fade-in 0.2s ease;
  }

  @keyframes mpesa-fade-in {
    from {
      opacity: 0;
      transform: translateY(-2px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .mpesa-status-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 8px;
    flex-shrink: 0;
  }

  .mpesa-status-text {
    flex: 1;
    min-width: 0;
  }

  .mpesa-status-success {
    background: var(--mpesa-status-soft);
    border-color: var(--market-status-border);
    color: var(--market-status-text);
  }

  .mpesa-status-success .mpesa-status-icon {
    background: var(--market-purple-soft);
    color: var(--mpesa-accent-strong);
  }

  .mpesa-status-error {
    background: var(--mpesa-error-soft);
    border-color: var(--market-status-border);
    color: var(--market-status-text);
  }

  .mpesa-status-error .mpesa-status-icon {
    background: var(--market-purple-soft);
    color: var(--mpesa-error-accent);
  }

  .mpesa-status-pending {
    background: var(--mpesa-warning-soft);
    border-color: var(--market-status-border);
    color: var(--market-status-text);
  }

  .mpesa-status-pending .mpesa-status-icon {
    background: var(--market-purple-soft);
    color: var(--mpesa-warning-accent);
  }

  .mpesa-status-idle {
    background: var(--market-bg);
    border-color: var(--mpesa-line);
    color: var(--mpesa-ink-soft);
  }

  .mpesa-status-idle .mpesa-status-icon {
    background: var(--market-purple-soft);
    color: var(--mpesa-ink-soft);
  }

  /* ---------- FOOTER ---------- */

  .mpesa-footer {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid var(--mpesa-line);
    font-size: clamp(10px, 2.7vw, 10.5px);
    line-height: 1.55;
    color: var(--mpesa-ink-muted);
  }

  .mpesa-footer svg {
    flex-shrink: 0;
    margin-top: 1px;
    color: var(--mpesa-ink-muted);
  }

  /* =========================================================
     RESPONSIVE
     ========================================================= */

  /* Tablet and small laptop */
  @media (max-width: 768px) {
    .mpesa-shell {
      padding: 4px 0;
    }

    .mpesa-header {
      padding-bottom: 14px;
      margin-bottom: 14px;
    }

    .mpesa-intro {
      margin-bottom: 14px;
    }
  }

  /* Large phone */
  @media (max-width: 540px) {
    .mpesa-card {
      border-radius: 16px;
      padding: 18px;
    }

    .mpesa-header {
      align-items: flex-start;
      gap: 10px;
    }

    .mpesa-secure-pill {
      padding: 5px 8px;
      font-size: 10px;
    }

    .mpesa-secure-pill span {
      display: none;
    }

    .mpesa-form {
      gap: 14px;
    }

    .mpesa-summary {
      padding: 11px 12px;
    }
  }

  /* Standard phone */
  @media (max-width: 420px) {
    .mpesa-card {
      padding: 16px;
      border-radius: 14px;
    }

    .mpesa-brand {
      gap: 10px;
    }

    .mpesa-secure-pill {
      padding: 5px 7px;
    }

    .mpesa-input-wrap {
      padding: 0 12px;
      border-radius: 11px;
    }

    .mpesa-prefix {
      padding-right: 8px;
      height: 20px;
    }

    .mpesa-prefix em {
      font-size: 11px;
    }

    .mpesa-pay {
      border-radius: 11px;
      gap: 7px;
    }

    .mpesa-status {
      padding: 10px 12px;
      gap: 8px;
    }
  }

  /* Very narrow phones (iPhone SE / Galaxy Fold portrait) */
  @media (max-width: 360px) {
    .mpesa-card {
      padding: 14px;
      border-radius: 12px;
    }

    .mpesa-mark {
      border-radius: 10px;
    }

    .mpesa-brand-text strong {
      font-size: 13px;
    }

    .mpesa-brand-text span {
      font-size: 9.5px;
    }

    .mpesa-input-wrap {
      height: 44px;
      padding: 0 10px;
      gap: 8px;
    }

    .mpesa-prefix em {
      display: none;
    }

    .mpesa-prefix {
      padding-right: 8px;
    }

    .mpesa-pay {
      height: 46px;
      font-size: 12.5px;
    }

    .mpesa-footer {
      font-size: 10px;
    }
  }

  /* Short landscape phones */
  @media (max-height: 500px) and (orientation: landscape) {
    .mpesa-shell {
      padding: 0;
    }

    .mpesa-card {
      max-width: 640px;
      padding: 14px 18px;
    }

    .mpesa-header {
      padding-bottom: 10px;
      margin-bottom: 10px;
    }

    .mpesa-intro {
      margin-bottom: 10px;
    }

    .mpesa-form {
      gap: 10px;
    }
  }

  /* Coarse pointer (touch) — larger tap targets */
  @media (hover: none) and (pointer: coarse) {
    .mpesa-pay {
      min-height: 50px;
    }

    .mpesa-input-wrap {
      min-height: 48px;
    }
  }
`;