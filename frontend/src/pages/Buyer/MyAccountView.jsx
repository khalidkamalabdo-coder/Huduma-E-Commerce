import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  Info,
  KeyRound,
  MapPin,
  Pencil,
  Save,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { BACKEND_URL } from '../../Auth/authApi';
import { buyerService } from '../../services/buyerService';
import './BuyerAccountPages.css';

const MAX_PROFILE_PHOTO_BYTES = 10 * 1024 * 1024;
const PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const getPayload = (response) => response?.data || response?.user || null;
const getAddresses = (response) => (
  Array.isArray(response?.data) ? response.data : Array.isArray(response) ? response : []
);

function createdDate(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

export default function MyAccountView({ user, setUser, onNavigate, onPasswordChanged }) {
  const [account, setAccount] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [accountError, setAccountError] = useState('');
  const [addressError, setAddressError] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const avatarInputRef = useRef(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setAccountError('');
    setAddressError('');
    const [accountResult, addressesResult] = await Promise.allSettled([
      buyerService.getAccount(),
      buyerService.getAddresses(),
    ]);

    if (accountResult.status === 'fulfilled') {
      const loaded = getPayload(accountResult.value);
      setAccount(loaded);
      setName(loaded?.name || '');
      setPhone(loaded?.phone || '');
    } else {
      setAccountError(accountResult.reason?.message || 'Unable to load your account details.');
    }

    if (addressesResult.status === 'fulfilled') {
      setAddresses(getAddresses(addressesResult.value));
    } else {
      setAddressError(addressesResult.reason?.message || 'Unable to load your delivery addresses.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(loadAccount, 0);
    return () => window.clearTimeout(timer);
  }, [loadAccount]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    setAccountError('');
    setSaveMessage('');
    try {
      const response = await buyerService.updateAccount({ name, phone });
      const saved = getPayload(response);
      if (!saved) throw new Error('The server did not return your updated account details.');
      setAccount(saved);
      setName(saved.name || '');
      setPhone(saved.phone || '');
      setUser({ ...user, ...saved });
      setEditing(false);
      setSaveMessage('Your profile details have been saved.');
    } catch (error) {
      setAccountError(error.message || 'Unable to save your account details.');
    } finally {
      setSaving(false);
    }
  };

  const cancelEdit = () => {
    setName(account?.name || '');
    setPhone(account?.phone || '');
    setEditing(false);
    setAccountError('');
    setSaveMessage('');
  };

  const uploadProfilePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setAvatarError('');
    setSaveMessage('');
    if (!PROFILE_PHOTO_TYPES.includes(file.type)) {
      setAvatarError('Choose a JPG, PNG, GIF, or WEBP image.');
      return;
    }
    if (file.size > MAX_PROFILE_PHOTO_BYTES) {
      setAvatarError('Choose an image smaller than 10 MB.');
      return;
    }

    const formData = new FormData();
    formData.append('name', account?.name || '');
    formData.append('avatar', file);
    setAvatarSaving(true);
    try {
      const response = await buyerService.updateProfilePhoto(formData);
      const saved = getPayload(response);
      if (typeof saved?.avatar !== 'string' || !saved.avatar) {
        throw new Error('The server did not confirm your updated profile photo.');
      }
      setAccount((current) => ({ ...current, avatar: saved.avatar }));
      setUser({ ...user, avatar: saved.avatar });
      setSaveMessage('Your profile photo has been updated.');
    } catch (error) {
      setAvatarError(error.message || 'Unable to update your profile photo.');
    } finally {
      setAvatarSaving(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordMessage('');
    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordError('Your new password must be between 8 and 128 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The new password and confirmation do not match.');
      return;
    }
    if (!window.confirm('Change your password? This will sign you out of this account.')) return;

    setPasswordSaving(true);
    try {
      const result = await buyerService.changePassword({ currentPassword, newPassword });
      setPasswordMessage(result.message || 'Password updated. Signing you out…');
      await onPasswordChanged();
    } catch (error) {
      setPasswordError(error.message || 'Unable to update your password.');
    } finally {
      setPasswordSaving(false);
    }
  };

  const defaultAddress = addresses.find((address) => address.isDefault);
  const avatar = account?.avatar || user?.avatar || '';
  const avatarUrl = avatar.startsWith('/') ? `${BACKEND_URL}${avatar}` : avatar;
  const initial = (account?.name || user?.name || account?.email || 'B').trim().charAt(0).toUpperCase();

  return (
    <section className="content-view buyer-account-page">
      <header className="buyer-account-heading">
        <div>
          <span className="buyer-account-eyebrow">YOUR HUDUMA PROFILE</span>
          <h1>My Account</h1>
          <p>Manage your personal details, delivery preferences, and account security.</p>
        </div>
        {!editing && (
          <button className="primary-button" type="button" onClick={() => setEditing(true)}>
            <Pencil size={16} /> Edit profile
          </button>
        )}
      </header>

      {accountError && (
        <div className="buyer-account-alert" role="alert">
          <span>{accountError}</span>
          {!account && <button className="secondary-button" type="button" onClick={loadAccount}>Try again</button>}
        </div>
      )}
      {saveMessage && <p className="buyer-account-success" role="status"><CheckCircle2 size={16} />{saveMessage}</p>}

      {loading ? (
        <div className="loading-box" role="status">Loading your account…</div>
      ) : account ? (
        <div className="buyer-account-grid">
          <section className="buyer-account-card buyer-profile-card" aria-labelledby="buyer-profile-title">
            <div className="buyer-account-card-heading">
              <span className="buyer-account-icon"><UserRound size={19} /></span>
              <div><h2 id="buyer-profile-title">Profile information</h2><p>Your account identity and contact details.</p></div>
            </div>
            <div className="buyer-profile-summary">
              <div className="buyer-account-avatar" aria-hidden="true">
                {avatar ? <img src={avatarUrl} alt="" /> : initial}
              </div>
              <div className="buyer-profile-summary-details">
                <strong>{account.name || 'Buyer'}</strong>
                <span>Buyer account</span>
                <button
                  className="buyer-photo-button"
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarSaving}
                >
                  <Camera size={14} /> {avatarSaving ? 'Uploading…' : avatar ? 'Change photo' : 'Upload photo'}
                </button>
                <input
                  ref={avatarInputRef}
                  className="buyer-photo-input"
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp"
                  aria-label="Profile photo"
                  onChange={uploadProfilePhoto}
                />
              </div>
            </div>
            <p className="buyer-feature-note"><Info size={15} /> Use a JPG, PNG, GIF, or WEBP image up to 10 MB. The existing photo remains if an upload fails.</p>
            {avatarError && <p className="buyer-account-inline-error" role="alert">{avatarError}</p>}

            {editing ? (
              <form className="buyer-account-form" onSubmit={saveProfile}>
                <label>
                  Full name
                  <input className="form-input" name="name" autoComplete="name" maxLength="120" required value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label>
                  Email address
                  <input className="form-input" type="email" value={account.email || ''} readOnly aria-describedby="buyer-email-note" />
                  <small id="buyer-email-note">Email changes are not currently available.</small>
                </label>
                <label>
                  Phone number
                  <input className="form-input" type="tel" name="phone" autoComplete="tel" maxLength="20" pattern={"[+\\(\\)0-9 .\\x2d]*"} value={phone} onChange={(event) => setPhone(event.target.value)} />
                </label>
                <div className="buyer-account-actions">
                  <button className="secondary-button" type="button" onClick={cancelEdit}><X size={15} /> Cancel</button>
                  <button className="primary-button" type="submit" disabled={saving}>
                    <Save size={16} /> {saving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            ) : (
              <dl className="buyer-account-details">
                <div><dt>Full name</dt><dd>{account.name || 'Not provided'}</dd></div>
                <div><dt>Email address</dt><dd>{account.email || 'Not available'}</dd></div>
                <div><dt>Phone number</dt><dd>{account.phone || 'Not provided'}</dd></div>
                <div><dt>Member since</dt><dd><CalendarDays size={14} />{createdDate(account.createdAt)}</dd></div>
              </dl>
            )}
          </section>

          <section className="buyer-account-card buyer-address-summary" aria-labelledby="buyer-address-title">
            <div className="buyer-account-card-heading">
              <span className="buyer-account-icon pink"><MapPin size={19} /></span>
              <div><h2 id="buyer-address-title">Shipping &amp; delivery</h2><p>Saved destinations for your orders.</p></div>
            </div>
            {addressError ? (
              <div className="buyer-account-inline-error" role="alert">{addressError}</div>
            ) : defaultAddress ? (
              <div className="buyer-default-address">
                <span className="buyer-default-badge">Default address</span>
                <strong>{defaultAddress.label || 'Delivery address'}</strong>
                <p>{defaultAddress.recipientName} · {defaultAddress.phone}</p>
                <p>{defaultAddress.addressLine}, {defaultAddress.city}, {defaultAddress.county}</p>
              </div>
            ) : (
              <p className="buyer-account-muted">No default delivery address is saved yet.</p>
            )}
            <button className="secondary-button buyer-account-wide-button" type="button" onClick={() => onNavigate('addresses')}>
              <MapPin size={16} /> Manage delivery addresses
            </button>
          </section>

          <section className="buyer-account-card buyer-security-card" aria-labelledby="buyer-security-title">
            <div className="buyer-account-card-heading">
              <span className="buyer-account-icon"><ShieldCheck size={19} /></span>
              <div><h2 id="buyer-security-title">Account security</h2><p>Change your password using your current password.</p></div>
            </div>
            <p className="buyer-account-muted buyer-password-note">Password changes are available for password-based accounts. Social sign-in accounts should continue using their sign-in provider.</p>
            <form className="buyer-account-form" onSubmit={changePassword}>
              <label>
                Current password
                <input className="form-input" type="password" autoComplete="current-password" minLength="1" maxLength="128" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
              </label>
              <label>
                New password
                <input className="form-input" type="password" autoComplete="new-password" minLength="8" maxLength="128" required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              </label>
              <label>
                Confirm new password
                <input className="form-input" type="password" autoComplete="new-password" minLength="8" maxLength="128" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              </label>
              {passwordError && <p className="buyer-account-inline-error" role="alert">{passwordError}</p>}
              {passwordMessage && <p className="buyer-account-success" role="status">{passwordMessage}</p>}
              <button className="primary-button" type="submit" disabled={passwordSaving}>
                <KeyRound size={16} /> {passwordSaving ? 'Updating…' : 'Change password'}
              </button>
            </form>
          </section>

          <section className="buyer-account-card buyer-privacy-card" aria-labelledby="buyer-privacy-title">
            <div className="buyer-account-card-heading">
              <span className="buyer-account-icon pink"><ShieldCheck size={19} /></span>
              <div><h2 id="buyer-privacy-title">Privacy &amp; account</h2><p>Your account controls and available options.</p></div>
            </div>
            <p className="buyer-account-muted">Sign-in email changes, notification and profile-visibility controls, and account deletion are not available here. No controls are shown for these features; your profile and saved addresses remain managed through your authenticated Buyer account.</p>
          </section>
        </div>
      ) : null}
    </section>
  );
}
