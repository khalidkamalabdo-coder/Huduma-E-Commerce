import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, LoaderCircle, ShieldCheck, Smartphone, X } from 'lucide-react';
import { secureFetch } from '../Auth/authApi';
import './OrderPaymentModal.css';

const normalizePhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
  if (digits.length === 9) return `254${digits}`;
  return digits;
};

const moneyText = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})}`;

export default function OrderPaymentModal({ order, onClose, onInitiated }) {
  const [phone, setPhone] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const modalRef = useRef(null);
  const phoneInputRef = useRef(null);
  const requestLock = useRef(false);
  const onCloseRef = useRef(onClose);
  const previousFocus = useRef(null);
  const normalizedPhone = normalizePhone(phone);
  const phoneValid = /^254\d{9}$/.test(normalizedPhone);
  const phoneError = phoneValid
    ? ''
    : phone.trim()
      ? 'Enter a valid Kenyan mobile number, such as 0712 345 678.'
      : 'Enter the Safaricom phone number for the payment prompt.';
  const itemSubtotal = Number(order.unitPrice) * Number(order.quantity);
  const shippingFee = Number(order.shippingFee || 0);
  const discountAmount = Number(order.discountAmount || 0);
  const payableTotal = itemSubtotal + shippingFee - discountAmount;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    previousFocus.current = document.activeElement;
    phoneInputRef.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !requestLock.current) onCloseRef.current();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('keydown', closeOnEscape);
      previousFocus.current?.focus?.();
    };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setPhoneTouched(true);
    if (!phoneValid || requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await secureFetch(`/api/orders/${order._id || order.id}/payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizedPhone }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.message || 'Unable to start M-Pesa payment.');
      }
      setMessage(data.message || 'M-Pesa prompt sent. Check your phone to authorize payment.');
      onInitiated?.();
    } catch (requestError) {
      setError(requestError.message || 'Unable to start M-Pesa payment.');
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop checkout-backdrop order-payment-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !requestLock.current) onClose();
      }}
    >
      <section
        ref={modalRef}
        className="modal checkout-modal order-payment-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-payment-title"
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const focusable = modalRef.current?.querySelectorAll(
            'button:not(:disabled), input:not(:disabled), [href], select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
          );
          if (!focusable?.length) return;
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="order-payment-header">
          <div className="order-payment-heading">
            <span className="order-payment-eyebrow"><Smartphone size={14} /> M-PESA CHECKOUT</span>
            <h2 id="order-payment-title">Pay for your order</h2>
            <p>{order.productName || 'Marketplace order'}</p>
          </div>
          <button type="button" className="order-payment-close" onClick={onClose} disabled={busy} aria-label="Close payment dialog">
            <X size={19} />
          </button>
        </header>
        <section className="order-payment-summary" aria-label="Order payment summary">
          <div className="order-payment-line">
            <span>Items{order.quantity ? ` · ${order.quantity}` : ''}</span>
            <strong>{moneyText(itemSubtotal)}</strong>
          </div>
          {shippingFee > 0 && (
            <div className="order-payment-line">
              <span>Shipping</span><strong>{moneyText(shippingFee)}</strong>
            </div>
          )}
          {discountAmount > 0 && (
            <div className="order-payment-line order-payment-discount">
              <span>{order.couponCode ? `Coupon · ${order.couponCode}` : 'Discount'}</span>
              <strong>−{moneyText(discountAmount)}</strong>
            </div>
          )}
          <div className="order-payment-total">
            <span>Total due</span><strong>{moneyText(payableTotal)}</strong>
          </div>
        </section>
        <form className="order-payment-form" onSubmit={submit} noValidate>
          <label className="order-payment-field">
            <span>Safaricom phone number</span>
            <span className="order-payment-input-wrap">
              <Smartphone size={17} aria-hidden="true" />
              <input
                ref={phoneInputRef}
                className="order-payment-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="0712 345 678"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError('');
                }}
                onBlur={() => setPhoneTouched(true)}
                aria-invalid={Boolean(phoneTouched && phoneError)}
                aria-describedby={phoneTouched && phoneError ? 'order-payment-phone-error' : 'order-payment-phone-hint'}
                disabled={busy || Boolean(message)}
              />
            </span>
            {phoneTouched && phoneError ? (
              <span className="order-payment-validation" id="order-payment-phone-error" role="alert">{phoneError}</span>
            ) : (
              <span className="order-payment-hint" id="order-payment-phone-hint">We’ll send an M-Pesa prompt to this number.</span>
            )}
          </label>
          <p className="order-payment-note">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>Your order stays unpaid until the M-Pesa provider confirms the payment.</span>
          </p>
          {error && <p className="order-payment-feedback order-payment-error" role="alert">{error}</p>}
          {message && (
            <p className="order-payment-feedback order-payment-success" role="status">
              <CheckCircle2 size={18} aria-hidden="true" /> {message}
            </p>
          )}
          <div className={`order-payment-actions${message ? ' order-payment-actions-single' : ''}`}>
            {message ? (
              <button type="button" className="order-payment-submit" onClick={onClose}>Done</button>
            ) : (
              <>
                <button type="button" className="order-payment-cancel" onClick={onClose} disabled={busy}>Cancel</button>
                <button type="submit" className="order-payment-submit" disabled={busy} aria-busy={busy}>
                  {busy && <LoaderCircle className="order-payment-spinner" size={16} aria-hidden="true" />}
                  {busy ? 'Sending prompt…' : 'Send payment prompt'}
                </button>
              </>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
