import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Activity,
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  KeyRound,
  LayoutDashboard,
  LogOut,
  ShoppingBag,
  Settings,
  ChartNoAxesColumn,
  Printer,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
  Truck,
  Tag,
  X,
  Moon,
  Package,
  Sun,
  Zap,
  Star,
  Menu,
  Store,
  ImagePlus,
} from 'lucide-react';
import { clearAuthenticatedTab, clearLegacyAuthTokens, secureFetch, BACKEND_URL } from '../../Auth/authApi';
import NotificationBell from '../../Auth/NotificationBell';
import ProductCatalog from './ProductCatalog';
import OrderManager from './OrderManager';
import ShippingManager from './ShippingManager';
import PromotionManager from './PromotionManager';
import SettingsManager from './SettingsManager';
import AnalyticsDashboard from './AnalyticsDashboard';
import ReviewManager from './ReviewManager';
import SellerApplicationsManager from './SellerApplicationsManager';
import HomepageManager from './HomepageManager';
import { adminService } from '../../services/adminService';

const MANAGEABLE_ROLES = ['admin', 'buyer', 'seller'];

const roleName = (role) => ({
  admin: 'Administrator',
  seller: 'Seller',
  buyer: 'Buyer',
}[role] || role);

const dateText = (v) => (v ? new Date(v).toLocaleString() : 'Never');
const shortDate = (v) => (v ? new Date(v).toLocaleString() : '—');

const money = (v) =>
  'KES ' +
  Number(v || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

async function json(r) {
  return r.json().catch(() => ({}));
}

export default function AdminDashboard() {
  const [user, setUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [logs, setLogs] = useState([]);

  const [payments, setPayments] = useState([]);
  const [paymentTotal, setPaymentTotal] = useState(0);
  const [paymentStats, setPaymentStats] = useState(null);
  const [commissionEntries, setCommissionEntries] = useState([]);
  const [commissionLoading, setCommissionLoading] = useState(false);
  const [commissionError, setCommissionError] = useState('');
  const [paymentFilters, setPaymentFilters] = useState({
    status: 'all',
    from: '',
    to: '',
    search: '',
    userId: '',
  });
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState('');
  const [tab, setTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditOutcome, setAuditOutcome] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // Theme state for futuristic dark/light mode toggle
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('admin_theme') || 'dark';
  });

  const selectTab = (nextTab) => {
    setTab(nextTab);
    setMobileMenuOpen(false);
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('admin_theme', nextTheme);
  };

  const load = async (manual = false) => {
    if (manual) setRefreshing(true);
    setError('');
    try {
      const { me, users: usersData, stats: statsData, logs: logsData } =
        await adminService.getDashboardOverview();
      setUser(me.user || null);
      setUsers(Array.isArray(usersData.users) ? usersData.users : []);
      setStats(statsData || null);
      setLogs(Array.isArray(logsData.logs) ? logsData.logs : []);
    } catch (err) {
      setError(err.message || 'Unable to load administration data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadPayments = useCallback(async () => {
    setPaymentsLoading(true);
    setPaymentsError('');
    try {
      const p = new URLSearchParams();
      if (paymentFilters.status && paymentFilters.status !== 'all')
        p.set('status', paymentFilters.status);
      if (paymentFilters.from) p.set('from', paymentFilters.from);
      if (paymentFilters.to) p.set('to', paymentFilters.to);
      if (paymentFilters.search) p.set('search', paymentFilters.search);
      if (paymentFilters.userId) p.set('userId', paymentFilters.userId);
      p.set('limit', '200');

      const [listRes, statsRes] = await Promise.all([
        secureFetch(`/api/auth/admin/payments?${p.toString()}`),
        secureFetch('/api/auth/admin/payments/stats'),
      ]);
      const [listData, statsData] = await Promise.all([
        json(listRes),
        json(statsRes),
      ]);
      if (!listRes.ok)
        throw new Error(
          listData.message || 'Unable to load payments.'
        );
      if (!statsRes.ok)
        throw new Error(
          statsData.message || 'Unable to load payment statistics.'
        );
      setPayments(Array.isArray(listData.payments) ? listData.payments : []);
      setPaymentTotal(Number(listData.total || 0));
      setPaymentStats(statsData);
    } catch (err) {
      setPaymentsError(err.message || 'Unable to load payments.');
    } finally {
      setPaymentsLoading(false);
    }
  }, [paymentFilters]);

  const loadCommissions = useCallback(async () => {
    setCommissionLoading(true);
    setCommissionError('');
    try {
      const data = await adminService.getCommissionLedger();
      if (!Array.isArray(data.data)) {
        throw new Error('The commission ledger response was invalid.');
      }
      setCommissionEntries(data.data);
    } catch (commissionLoadError) {
      setCommissionError(commissionLoadError.message || 'Unable to load commission records.');
    } finally {
      setCommissionLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
    }, 0);
    const r = setInterval(() => {
      void load();
    }, 5000);
    return () => {
      clearTimeout(t);
      clearInterval(r);
    };
  }, []);

  useEffect(() => {
    if (tab !== 'payments') return undefined;
    const timer = window.setTimeout(() => void loadPayments(), 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadPayments]);

  useEffect(() => {
    if (tab !== 'commissions') return undefined;
    const timer = window.setTimeout(() => void loadCommissions(), 0);
    return () => window.clearTimeout(timer);
  }, [tab, loadCommissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((item) => {
      const h = [
        item.name,
        item.email,
        item.department,
        item.role,
        ...(item.authMethods || []),
      ]
        .join(' ')
        .toLowerCase();
      const m1 = !q || h.includes(q);
      const m2 = roleFilter === 'all' || item.role === roleFilter;
      const m3 =
        statusFilter === 'all' ||
        (statusFilter === 'active' && item.isActive) ||
        (statusFilter === 'inactive' && !item.isActive);
      return m1 && m2 && m3;
    });
  }, [users, search, roleFilter, statusFilter]);

  const filteredAuditLogs = useMemo(() => {
    const query = auditSearch.trim().toLowerCase();
    return logs.filter((log) => {
      const searchableFields = [
        log.event,
        log.user?.name,
        log.user?.email,
        log.user?.role,
        log.targetType,
        log.targetId,
      ].join(' ').toLowerCase();
      const matchesQuery = !query || searchableFields.includes(query);
      const matchesOutcome = auditOutcome === 'all' ||
        (auditOutcome === 'success' ? log.success : !log.success);
      return matchesQuery && matchesOutcome;
    });
  }, [logs, auditSearch, auditOutcome]);

  const adminStats = stats || {
    total: users.length,
    active: users.filter((x) => x.isActive).length,
    verified: users.filter((x) => x.isVerified).length,
    online: null,
    roles: {},
  };

  const action = async (userId, url, options, ok = '') => {
    setBusy(userId);
    setError('');
    try {
      const r = await secureFetch(url, options);
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Action failed.');
      if (ok) window.alert(ok);
      await load(true);
    } catch (err) {
      setError(err.message || 'Action failed.');
    } finally {
      setBusy('');
    }
  };

  const logout = async () => {
    try {
      await secureFetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
    } finally {
      clearAuthenticatedTab();
      localStorage.removeItem('user_data');
      localStorage.removeItem('carebox_user');
      clearLegacyAuthTokens();
      window.location.href = '/login';
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    const { currentPassword, newPassword, confirmPassword } = passwords;
    if (
      !currentPassword ||
      newPassword.length < 8 ||
      newPassword !== confirmPassword
    ) {
      setError(
        'Enter a valid current password and matching new password.'
      );
      return;
    }
    try {
      const r = await secureFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const d = await json(r);
      if (!r.ok) throw new Error(d.message || 'Password change failed.');
      localStorage.removeItem('user_data');
      localStorage.removeItem('carebox_user');
      clearAuthenticatedTab();
      clearLegacyAuthTokens();
      window.location.href = '/login';
    } catch (err) {
      setError(err.message || 'Password change failed.');
    }
  };

  const focusUserFromNotification = (u) => {
    if (!u) return;
    setTab('users');
    setSearch(u.email || '');
    setRoleFilter('all');
    setStatusFilter('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const showUserPayments = (u) => {
    setTab('payments');
    setPaymentFilters({
      status: 'all',
      from: '',
      to: '',
      search: u.email || u.name || '',
      userId: u.id || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openReceipt = (id) => {
    window.open(
      `${BACKEND_URL}/api/auth/admin/payments/${id}/receipt`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const clearPaymentFilters = () =>
    setPaymentFilters({
      status: 'all',
      from: '',
      to: '',
      search: '',
      userId: '',
    });

  if (loading) return <Loading theme={theme} />;

  return (
    <div className={`admin-page ${theme === 'dark' ? 'theme-dark' : 'theme-light'}`}>
      <style>{styles}</style>
      {mobileMenuOpen && (
        <button
          type="button"
          className="mobile-menu-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside className={`admin-sidebar${mobileMenuOpen ? ' mobile-open' : ''}`}>
        <div>
          <div className="brand">
            <div className="brand-mark">
              <Zap size={20} />
            </div>
            <div>
              <b>Huduma Quantum Market</b>
              <span>Futuristic Nexus</span>
            </div>
            <button
              type="button"
              className="mobile-menu-close"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          <nav id="admin-navigation">
            <button
              className={tab === 'overview' ? 'nav active' : 'nav'}
              onClick={() => selectTab('overview')}
            >
              <LayoutDashboard size={17} />
              Overview
            </button>
            <button
              className={tab === 'users' ? 'nav active' : 'nav'}
              onClick={() => selectTab('users')}
            >
              <Users size={17} />
              User management
            </button>
            <button
              className={tab === 'homepage' ? 'nav active' : 'nav'}
              onClick={() => selectTab('homepage')}
            >
              <ImagePlus size={17} />
              Homepage
            </button>
            <button
              className={tab === 'catalog' ? 'nav active' : 'nav'}
              onClick={() => selectTab('catalog')}
            >
              <Package size={17} />
              Goods & services
            </button>
            <button
              className={tab === 'seller-applications' ? 'nav active' : 'nav'}
              onClick={() => selectTab('seller-applications')}
            >
              <Store size={17} />
              Seller applications
            </button>
            <button
              className={tab === 'orders' ? 'nav active' : 'nav'}
              onClick={() => selectTab('orders')}
            >
              <ShoppingBag size={17} />
              Orders
            </button>
            <button
              className={tab === 'shipping' ? 'nav active' : 'nav'}
              onClick={() => selectTab('shipping')}
            >
              <Truck size={17} />
              Shipping
            </button>
            <button
              className={tab === 'promotions' ? 'nav active' : 'nav'}
              onClick={() => selectTab('promotions')}
            >
              <Tag size={17} />
              Promotions
            </button>
            <button
              className={tab === 'reviews' ? 'nav active' : 'nav'}
              onClick={() => selectTab('reviews')}
            >
              <Star size={17} />
              Reviews
            </button>
            <button
              className={tab === 'analytics' ? 'nav active' : 'nav'}
              onClick={() => selectTab('analytics')}
            >
              <ChartNoAxesColumn size={17} />
              Analytics & reports
            </button>
            <button
              className={tab === 'settings' ? 'nav active' : 'nav'}
              onClick={() => selectTab('settings')}
            >
              <Settings size={17} />
              Marketplace settings
            </button>
            <button
              className={tab === 'payments' ? 'nav active' : 'nav'}
              onClick={() => selectTab('payments')}
            >
              <Wallet size={17} />
              Payments
            </button>
            <button
              className={tab === 'commissions' ? 'nav active' : 'nav'}
              onClick={() => selectTab('commissions')}
            >
              <Activity size={17} />
              Commissions
            </button>
            <button
              className={tab === 'withdrawals' ? 'nav active' : 'nav'}
              onClick={() => selectTab('withdrawals')}
            >
              <Banknote size={17} />
              Withdrawals
            </button>
            <button
              className={tab === 'security' ? 'nav active' : 'nav'}
              onClick={() => selectTab('security')}
            >
              <ShieldCheck size={17} />
              Security audit
            </button>
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="mini-user">
            <Avatar user={user} />
            <div>
              <b>{user?.name || 'Administrator'}</b>
              <span>{user?.email}</span>
            </div>
          </div>
          <button className="logout" onClick={logout}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="topbar">
          <div className="topbar-title">
            <button
              type="button"
              className="mobile-menu-toggle"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="admin-navigation"
              onClick={() => setMobileMenuOpen((isOpen) => !isOpen)}
            >
              <Menu size={20} />
            </button>
            <div>
              <div className="eyebrow">SYSTEM ADMINISTRATION & E-COMMERCE HUB</div>
              <h1>
                {tab === 'users'
                  ? 'User management'
                  : tab === 'catalog'
                  ? 'Goods & services'
                  : tab === 'homepage'
                  ? 'Homepage management'
                  : tab === 'seller-applications'
                  ? 'Seller applications'
                  : tab === 'orders'
                  ? 'Orders'
                  : tab === 'shipping'
                  ? 'Shipping'
                  : tab === 'promotions'
                  ? 'Promotions'
                  : tab === 'reviews'
                  ? 'Product reviews'
                  : tab === 'analytics'
                  ? 'Analytics & reports'
                  : tab === 'settings'
                  ? 'Marketplace settings'
                  : tab === 'security'
                  ? 'Security audit'
                  : tab === 'payments'
                  ? 'Payments'
                  : tab === 'commissions'
                  ? 'Commission tracking'
                  : tab === 'withdrawals'
                  ? 'Withdrawals'
                  : 'Command Center'}
              </h1>
              <p>
                {tab === 'catalog'
                  ? 'Publish and manage the marketplace listings available to buyers.'
                  : tab === 'homepage'
                  ? 'Manage public hero banners and homepage section visibility and order.'
                  : tab === 'seller-applications'
                  ? 'Review Business Seller and Trade Partner applications, approvals, suspensions, and rejections.'
                  : tab === 'orders'
                  ? 'Search orders, review customer details, and update fulfillment status.'
                  : tab === 'shipping'
                  ? 'Configure delivery methods and fees for customer checkout.'
                  : tab === 'promotions'
                  ? 'Manage coupon discounts, checkout eligibility, and real redemption analytics.'
                  : tab === 'reviews'
                  ? 'Approve, reject, report-check, and audit verified customer reviews.'
                  : tab === 'analytics'
                  ? 'Review database-backed order and M-Pesa payment trends.'
                  : tab === 'settings'
                  ? 'Manage marketplace branding and public homepage content.'
                  : tab === 'payments'
                  ? 'Track real-time M-Pesa store transactions, view details and print receipts.'
                  : tab === 'commissions'
                  ? 'Review recorded order commissions and seller net amounts from the protected ledger.'
                  : tab === 'withdrawals'
                  ? 'Payout management is unavailable because this project has no withdrawal ledger or payout API.'
                  : 'Monitor quantum-secure identity, access, sessions and store activity.'}
              </p>
            </div>
          </div>
          <div className="top-actions">
            <button
              className="theme-toggle-btn"
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <span className="online-badge">
              <i /> Owner verified
            </span>
            <NotificationBell onSelectUser={focusUserFromNotification} />
            <button
              className="secondary"
              onClick={() => load(true)}
              disabled={refreshing}
            >
              <RefreshCw size={15} />
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <button
              className="secondary"
              onClick={() => setPasswordOpen(true)}
            >
              <KeyRound size={15} />
              Password
            </button>
          </div>
        </header>

        {error && <div className="alert">{error}</div>}

        {tab === 'overview' && (
          <>
            <section className="stat-grid">
              <Stat
                title="Accounts"
                value={adminStats.total}
                note="All registered identities"
                icon={<Users size={18} />}
              />
              <Stat
                title="Marketplace listings"
                value={adminStats.products?.total ?? 0}
                note={`${adminStats.products?.active ?? 0} active · ${adminStats.products?.inactive ?? 0} inactive`}
                icon={<Package size={18} />}
              />
              <Stat
                title="Low stock"
                value={adminStats.products?.lowStock ?? 0}
                note="5 or fewer available"
                icon={<Package size={18} />}
              />
              <Stat
                title="Total orders"
                value={adminStats.orders?.total ?? 0}
                note={`${adminStats.orders?.pending ?? 0} pending`}
                icon={<ShoppingBag size={18} />}
              />
              <Stat
                title="Collected payments"
                value={money(adminStats.revenue?.total || 0)}
                note={`${adminStats.revenue?.completedPayments ?? 0} completed M-Pesa payments`}
                icon={<Wallet size={18} />}
              />
              <Stat
                title="Customers"
                value={adminStats.roles?.buyer ?? 0}
                note={`${adminStats.roles?.seller ?? 0} registered sellers`}
                icon={<Users size={18} />}
              />
              <Stat
                title="Active accounts"
                value={adminStats.active}
                note={`${adminStats.verified} verified accounts`}
                icon={<CheckCircle2 size={18} />}
              />
            </section>

            <div className="two-col">
              <section className="panel">
                <PanelHead
                  title="Role distribution"
                  subtitle="Authoritative roles stored in MongoDB."
                />
                <div className="roles">
                  {['admin', 'seller', 'buyer'].map(
                    (role) => {
                      const count = adminStats.roles?.[role] || 0;
                      const total = Math.max(
                        adminStats.total || 1,
                        1
                      );
                      return (
                        <div key={role} className="role-row">
                          <div>
                            <span>{roleName(role)}</span>
                            <b>{count}</b>
                          </div>
                          <div className="bar">
                            <i
                              style={{
                                width: `${(count / total) * 100}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </section>
              <section className="panel">
                <PanelHead
                  title="Security posture"
                  subtitle="Controls active in this authentication layer."
                />
                <div className="checks">
                  {[
                    'HttpOnly authentication cookie',
                    'CSRF token validation on state-changing requests',
                    'Super Admin API bound to configured owner email',
                    'Backend role and owner authorization checks',
                    'OTP verification and bcrypt password hashing',
                    'Administrative audit events and session revocation',
                  ].map((x) => (
                    <div key={x}>
                      <CheckCircle2 size={16} />
                      {x}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <section className="panel">
              <PanelHead
                title="Recent administrative activity"
                subtitle="Persisted audit events from owner-controlled operations."
              />
              <div className="audit-list">
                {logs.slice(0, 6).map((log) => (
                  <div className="audit-row" key={log.id}>
                    <div className={log.success ? 'audit-icon good-bg' : 'audit-icon bad-bg'}>{log.success ? '✓' : '!'}</div>
                    <div><b>{String(log.event || 'EVENT').replaceAll('_', ' ')}</b><span>{log.user?.name || log.user?.email || 'System'}</span></div>
                    <time>{dateText(log.createdAt)}</time>
                  </div>
                ))}
                {!logs.length && <div className="empty">No administrative activity recorded yet.</div>}
              </div>
            </section>
          </>
        )}

        {tab === 'users' && (
          <section className="panel">
            <PanelHead
              title="All user accounts"
              subtitle="Assign roles, change status and revoke active sessions."
            />
            <div className="filters">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, department or provider…"
              />
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="all">All roles</option>
                <option value="admin">Administrator</option>
                <option value="seller">Seller</option>
                <option value="buyer">Buyer</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last login</th>
                    <th>Successful logins</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <div className="user-cell">
                          <Avatar user={x} />
                          <div>
                            <b>{x.name || 'User'}</b>
                            <span>{x.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {x.role === 'admin' ? (
                          <span className="protected-role">
                            Administrator
                          </span>
                        ) : (
                          <select
                            className="role-select"
                            value={
                              MANAGEABLE_ROLES.includes(x.role)
                                ? x.role
                                : 'buyer'
                            }
                            disabled={busy === x.id}
                            onChange={(e) =>
                              action(
                                x.id,
                                `/api/auth/admin/users/${x.id}/role`,
                                {
                                  method: 'PATCH',
                                  headers: {
                                    'Content-Type':
                                      'application/json',
                                  },
                                  body: JSON.stringify({
                                    role: e.target.value,
                                  }),
                                }
                              )
                            }
                          >
                            <option value="admin">Administrator</option>
                            <option value="buyer">Buyer</option>
                            <option value="seller">Seller</option>
                          </select>
                        )}
                      </td>
                      <td>
                        <span
                          className={
                            x.isActive ? 'pill good' : 'pill bad'
                          }
                        >
                          {x.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td>{dateText(x.lastLoginAt)}</td>
                      <td>{Number(x.loginCount || 0)}</td>
                      <td>
                        <div className="action-list">
                          {x.role !== 'admin' && (
                            <button
                              disabled={busy === x.id}
                              onClick={() =>
                                action(
                                  x.id,
                                  `/api/auth/admin/users/${x.id}/status`,
                                  {
                                    method: 'PATCH',
                                    headers: {
                                      'Content-Type':
                                        'application/json',
                                    },
                                    body: JSON.stringify({
                                      isActive: !x.isActive,
                                    }),
                                  }
                                )
                              }
                            >
                              {x.isActive ? 'Disable' : 'Activate'}
                            </button>
                          )}
                          {x.role !== 'admin' && (
                            <button
                              disabled={busy === x.id}
                              onClick={() =>
                                action(
                                  x.id,
                                  `/api/auth/admin/users/${x.id}/revoke-sessions`,
                                  {
                                    method: 'POST',
                                    headers: {
                                      'Content-Type':
                                        'application/json',
                                    },
                                    body: '{}',
                                  },
                                  'All sessions revoked.'
                                )
                              }
                            >
                              Force logout
                            </button>
                          )}
                          <button
                            disabled={busy === x.id}
                            onClick={() => showUserPayments(x)}
                          >
                            Payments
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!filtered.length && (
              <div className="empty">
                No accounts match your filters.
              </div>
            )}
            <div className="note">
              <b>Administrator protection:</b> the configured sole
              administrator cannot be reassigned or deactivated from
              this dashboard. Role changes invalidate that account’s
              existing sessions immediately.
            </div>
          </section>
        )}

        {tab === 'catalog' && <ProductCatalog />}
        {tab === 'homepage' && <HomepageManager />}
        {tab === 'seller-applications' && <SellerApplicationsManager />}
        {tab === 'orders' && <OrderManager />}
        {tab === 'shipping' && <ShippingManager />}
        {tab === 'promotions' && <PromotionManager />}
        {tab === 'reviews' && <ReviewManager />}
        {tab === 'analytics' && <AnalyticsDashboard />}
        {tab === 'settings' && <SettingsManager />}

        {tab === 'commissions' && (() => {
          const postedEntries = commissionEntries.filter((entry) => entry.status === 'posted');
          const totals = postedEntries.reduce((result, entry) => ({
            gross: result.gross + Number(entry.grossAmountMinor || 0),
            commission: result.commission + Number(entry.commissionAmountMinor || 0),
            sellerNet: result.sellerNet + Number(entry.sellerNetAmountMinor || 0),
          }), { gross: 0, commission: 0, sellerNet: 0 });

          return (
            <section className="panel commission-panel">
              <PanelHead
                title="Commission ledger"
                subtitle="Latest records returned by the existing ledger API (up to 1,000 entries)."
              />
              <div className="commission-toolbar">
                <span>{commissionEntries.length} ledger {commissionEntries.length === 1 ? 'entry' : 'entries'} loaded</span>
                <button className="secondary" type="button" onClick={loadCommissions} disabled={commissionLoading}>
                  <RefreshCw size={14} /> {commissionLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {commissionError && <div className="alert" role="alert">{commissionError}</div>}
              <div className="commission-summary-grid">
                <article><span>Gross sales in posted entries</span><strong>{money(totals.gross / 100)}</strong></article>
                <article><span>Commission in posted entries</span><strong>{money(totals.commission / 100)}</strong></article>
                <article><span>Seller net in posted entries</span><strong>{money(totals.sellerNet / 100)}</strong></article>
              </div>
              {commissionLoading ? (
                <div className="empty" role="status">Loading commission ledger…</div>
              ) : commissionEntries.length ? (
                <div className="table-wrap">
                  <table className="commission-table">
                    <thead>
                      <tr><th>Recorded</th><th>Order</th><th>Seller</th><th>Buyer</th><th>Gross sale</th><th>Rate</th><th>Commission</th><th>Seller net</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {commissionEntries.map((entry, index) => {
                        const orderId = entry.order?._id || entry.order || '';
                        return (
                          <tr key={entry._id || `${orderId}-${entry.recordedAt || index}`}>
                            <td>{dateText(entry.recordedAt)}</td>
                            <td className="cell-mono">{orderId ? String(orderId).slice(-8) : '—'}</td>
                            <td>{entry.seller?.name || entry.seller?.email || 'Seller unavailable'}</td>
                            <td>{entry.buyer?.name || entry.buyer?.email || 'Buyer unavailable'}</td>
                            <td>{money(Number(entry.grossAmountMinor || 0) / 100)}</td>
                            <td>{(Number(entry.commissionRateBasisPoints || 0) / 100).toLocaleString('en-KE', { maximumFractionDigits: 2 })}%</td>
                            <td>{money(Number(entry.commissionAmountMinor || 0) / 100)}</td>
                            <td>{money(Number(entry.sellerNetAmountMinor || 0) / 100)}</td>
                            <td><span className={`commission-status ${entry.status || 'posted'}`}>{entry.status || 'posted'}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : commissionError ? null : (
                <div className="empty">No commission records are available in the ledger.</div>
              )}
            </section>
          );
        })()}

        {tab === 'payments' && (
          <>
            <section className="stat-grid">
              <Stat
                title="Total collected"
                value={money(paymentStats?.allTimeAmount || 0)}
                note={`${paymentStats?.allTimeCount || 0} completed`}
                icon={<Wallet size={18} />}
              />
              <Stat
                title="This month"
                value={money(paymentStats?.monthAmount || 0)}
                note={`${paymentStats?.monthCount || 0} completed`}
                icon={<CreditCard size={18} />}
              />
              <Stat
                title="Today"
                value={money(paymentStats?.todayAmount || 0)}
                note={`${paymentStats?.todayCount || 0} completed`}
                icon={<Clock3 size={18} />}
              />
              <Stat
                title="Pending"
                value={paymentStats?.pendingCount || 0}
                note="Awaiting customer"
                icon={<Activity size={18} />}
              />
              <Stat
                title="Failed"
                value={paymentStats?.failedCount || 0}
                note="Did not complete"
                icon={<X size={18} />}
              />
            </section>

            <section className="panel">
              <PanelHead
                title="Payment transactions"
                subtitle="Includes standalone M-Pesa transactions and verified payments linked to buyer orders."
              />

              <div className="filters filters-payments">
                <input
                  value={paymentFilters.search}
                  onChange={(e) =>
                    setPaymentFilters((p) => ({
                      ...p,
                      search: e.target.value,
                    }))
                  }
                  placeholder="Search account name, phone, reference code, checkout ID, purpose…"
                />
                <select
                  value={paymentFilters.status}
                  onChange={(e) =>
                    setPaymentFilters((p) => ({
                      ...p,
                      status: e.target.value,
                    }))
                  }
                >
                  <option value="all">All status</option>
                  <option value="completed">Completed</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <input
                  type="date"
                  value={paymentFilters.from}
                  onChange={(e) =>
                    setPaymentFilters((p) => ({
                      ...p,
                      from: e.target.value,
                    }))
                  }
                  aria-label="From date"
                />
                <input
                  type="date"
                  value={paymentFilters.to}
                  onChange={(e) =>
                    setPaymentFilters((p) => ({
                      ...p,
                      to: e.target.value,
                    }))
                  }
                  aria-label="To date"
                />
                <div className="filters-actions">
                  {paymentFilters.userId && (
                    <span className="filter-chip">
                      User:{' '}
                      {paymentFilters.search ||
                        paymentFilters.userId}
                      <button
                        type="button"
                        onClick={clearPaymentFilters}
                        aria-label="Clear user filter"
                      >
                        ×
                      </button>
                    </span>
                  )}
                  <button
                    className="secondary"
                    onClick={() => loadPayments()}
                    disabled={paymentsLoading}
                  >
                    <RefreshCw size={14} />
                    {paymentsLoading ? 'Loading…' : 'Apply filters'}
                  </button>
                </div>
              </div>

              {paymentsError && (
                <div
                  className="alert"
                  style={{ margin: '0 18px 14px' }}
                >
                  {paymentsError}
                </div>
              )}

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Account name</th>
                      <th>Phone used</th>
                      <th>Purpose / order</th>
                      <th>Amount</th>
                      <th>Reference code</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => (
                      <tr key={p.id}>
                        <td className="cell-strong">
                          {shortDate(p.completedAt || p.initiatedAt)}
                        </td>
                        <td>
                          <div className="account-cell">
                            <b>{p.user?.name || 'Unknown account'}</b>
                            <span>{p.user?.email || '—'}</span>
                          </div>
                        </td>
                        <td className="cell-mono">
                          {p.phoneNumber || '—'}
                        </td>
                        <td>
                          {p.order
                            ? `${p.order.productName || 'Marketplace order'} · ${p.order.status}`
                            : 'Standalone payment'}
                        </td>
                        <td className="cell-strong">
                          {money(p.amount)}
                        </td>
                        <td className="cell-mono">
                          {p.mpesaReceiptNumber || '—'}
                        </td>
                        <td>
                          <span
                            className={
                              'pill ' +
                              (p.status === 'completed'
                                ? 'good'
                                : p.status === 'pending'
                                ? 'warn'
                                : 'bad')
                            }
                          >
                            {p.status}
                          </span>
                        </td>
                        <td>
                          <div className="action-list">
                            <button
                              type="button"
                              className="btn-receipt"
                              disabled={p.status !== 'completed'}
                              onClick={() => openReceipt(p.id)}
                              title={
                                p.status === 'completed'
                                  ? 'Print receipt'
                                  : 'Receipt available only for completed payments'
                              }
                            >
                              <Printer size={14} aria-hidden="true" />
                              <span>Receipt</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {!payments.length && !paymentsLoading && (
                <div className="empty">
                  No payments match your filters.
                </div>
              )}

              {paymentTotal > payments.length && (
                <div className="note">
                  Showing {payments.length} of {paymentTotal}{' '}
                  transactions. Narrow the filters or reduce the date
                  range to see fewer.
                </div>
              )}
            </section>
          </>
        )}

        {tab === 'withdrawals' && (
          <section className="panel">
            <PanelHead
              title="Withdrawals unavailable"
              subtitle="This project has no withdrawal ledger or Safaricom payout integration. No funds can be withdrawn from this screen."
            />
            <div className="empty">
              Customer M-Pesa collections are available under Payments. Payouts remain disabled until a verified payout workflow and ledger are implemented.
            </div>
          </section>
        )}
        {tab === 'security' && (
          <section className="panel">
            <PanelHead
              title="Security audit activity"
              subtitle="Search and filter the latest administrative events."
            />
            <div className="filters audit-filters">
              <input
                type="search"
                value={auditSearch}
                onChange={(event) => setAuditSearch(event.target.value)}
                placeholder="Search action, actor, or target…"
                aria-label="Search audit events"
              />
              <select
                value={auditOutcome}
                onChange={(event) => setAuditOutcome(event.target.value)}
                aria-label="Filter audit events by outcome"
              >
                <option value="all">All outcomes</option>
                <option value="success">Successful</option>
                <option value="failed">Failed</option>
              </select>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setAuditSearch('');
                  setAuditOutcome('all');
                }}
                disabled={!auditSearch && auditOutcome === 'all'}
              >
                <RefreshCw size={14} />
                Reset
              </button>
            </div>
            <div className="audit-results" role="status">
              Showing {filteredAuditLogs.length} of {logs.length} loaded events
            </div>
            <div className="audit-list">
              {filteredAuditLogs.length ? (
                filteredAuditLogs.map((log) => (
                  <div className="audit-row" key={log.id}>
                    <div
                      className={
                        log.success
                          ? 'audit-icon good-bg'
                          : 'audit-icon bad-bg'
                      }
                    >
                      {log.success ? '✓' : '!'}
                    </div>
                    <div>
                      <b>
                        {String(log.event || 'EVENT').replaceAll(
                          '_',
                          ' '
                        )}
                      </b>
                      <span>
                        {log.user?.name ||
                          log.user?.email ||
                          'System'}
                        {log.user?.role
                          ? ` · ${roleName(log.user.role)}`
                          : ''}
                      </span>
                    </div>
                    <time>{dateText(log.createdAt)}</time>
                  </div>
                ))
              ) : (
                <div className="empty">
                  {logs.length
                    ? 'No audit events match the current filters.'
                    : 'No audit events are available.'}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {passwordOpen && (
        <div className="modal-back">
          <form className="modal" onSubmit={changePassword}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">SECURITY</div>
                <h2>Change admin password</h2>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setPasswordOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <input
              type="password"
              placeholder="Current password"
              value={passwords.currentPassword}
              onChange={(e) =>
                setPasswords({
                  ...passwords,
                  currentPassword: e.target.value,
                })
              }
            />
            <input
              type="password"
              placeholder="New password"
              value={passwords.newPassword}
              onChange={(e) =>
                setPasswords({
                  ...passwords,
                  newPassword: e.target.value,
                })
              }
            />
            <input
              type="password"
              placeholder="Confirm new password"
              value={passwords.confirmPassword}
              onChange={(e) =>
                setPasswords({
                  ...passwords,
                  confirmPassword: e.target.value,
                })
              }
            />
            <p>Changing the password revokes all current sessions.</p>
            <button className="primary" type="submit">
              Change password
            </button>
          </form>
        </div>
      )}

    </div>
  );
}

function Stat({ title, value, note, icon }) {
  return (
    <div className="stat">
      <div className="stat-icon">{icon}</div>
      <small>{title}</small>
      <strong>{value}</strong>
      <span>{note}</span>
    </div>
  );
}

function PanelHead({ title, subtitle }) {
  return (
    <div className="panel-head">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
    </div>
  );
}

function Avatar({ user }) {
  return user?.avatar ? (
    <img className="avatar" src={user.avatar} alt="" />
  ) : (
    <div className="avatar avatar-fallback">
      {(user?.name || user?.email || 'U').slice(0, 1).toUpperCase()}
    </div>
  );
}

function Loading({ theme }) {
  return (
    <div className={`loading ${theme === 'dark' ? 'theme-dark' : 'theme-light'}`}>
      <div className="spinner" />
      <span>Loading futuristic administration nexus…</span>
      <style>{styles}</style>
    </div>
  );
}

const styles = `
*{box-sizing:border-box}

/* Shared marketplace palette with coordinated light and dark admin themes. */
.admin-page.theme-dark, .loading.theme-dark {
  --bg-main: #211629;
  --bg-sidebar: #261b30;
  --bg-panel: #30213b;
  --bg-stat: #30213b;
  --border-color: rgba(91, 52, 127, 0.18);
  --border-hover: rgba(91, 52, 127, 0.42);
  --text-main: #fff7fc;
  --text-muted: #d3c4e0;
  --text-dim: #b4a1c5;
  --accent: var(--market-purple-soft);
  --accent-glow: 0 0 25px rgba(91, 52, 127, 0.2);
  --table-head: #392747;
  --row-hover: rgba(91, 52, 127, 0.1);
  --input-bg: #291d33;
  --input-border: rgba(91, 52, 127, 0.24);
  --modal-bg: #261b30;
  --radius-card: var(--market-radius-card);
  --radius-control: var(--market-radius-control);
  --radius-pill: var(--market-radius-pill);
  --motion-fast: var(--market-motion-fast);
  --motion-standard: var(--market-motion-standard);
}

.admin-page.theme-light, .loading.theme-light {
  --bg-main: var(--market-bg);
  --bg-sidebar: #fff0f8;
  --bg-panel: var(--market-surface);
  --bg-stat: var(--market-surface);
  --border-color: var(--market-border);
  --border-hover: rgba(91, 52, 127, 0.4);
  --text-main: var(--market-purple-deep);
  --text-muted: var(--market-muted);
  --text-dim: rgba(91, 52, 127, 0.58);
  --accent: var(--market-purple);
  --accent-glow: var(--market-shadow);
  --table-head: #fff4fa;
  --row-hover: rgba(91, 52, 127, 0.12);
  --input-bg: #fffafd;
  --input-border: var(--market-border);
  --modal-bg: var(--market-surface);
  --radius-card: var(--market-radius-card);
  --radius-control: var(--market-radius-control);
  --radius-pill: var(--market-radius-pill);
  --motion-fast: var(--market-motion-fast);
  --motion-standard: var(--market-motion-standard);
}

.admin-page {
  min-height: 100vh;
  display: flex;
  background: var(--bg-main);
  color: var(--text-main);
  font-family: 'Inter', system-ui, -apple-system, sans-serif;
  transition: background var(--market-motion-standard), color var(--market-motion-standard);
}

.admin-sidebar {
  width: 260px;
  flex: 0 0 260px;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 8px 28px;
}

.brand-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(135deg, var(--market-purple-deep), var(--market-purple));
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: 0 0 15px rgba(91, 52, 127, 0.4);
}

.brand b { display: block; font-size: 14px; font-weight: 800; color: var(--text-main); }
.brand span { display: block; font-size: 11px; color: var(--text-muted); }
.mobile-menu-close { display: none; }

nav { display: flex; flex-direction: column; gap: 6px; }

.nav {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-muted);
  padding: 12px 14px;
  border-radius: 12px;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.nav:hover { background: rgba(91, 52, 127, 0.08); color: var(--text-main); }

.nav.active {
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: #fff;
  box-shadow: 0 4px 14px rgba(91, 52, 127, 0.35);
}

.sidebar-bottom { display: flex; flex-direction: column; gap: 12px; }

.mini-user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--border-color);
  border-radius: 12px;
}

.mini-user b { display: block; font-size: 12px; color: var(--text-main); }
.mini-user span { display: block; font-size: 10px; color: var(--text-muted); }

.logout {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(91, 52, 127, 0.1);
  border: 1px solid rgba(91, 52, 127, 0.2);
  color: var(--text-main);
  padding: 10px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.logout:hover { background: rgba(91, 52, 127, 0.2); }

.admin-main { flex: 1; min-width: 0; padding: 32px; overflow-y: auto; }

.topbar {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 20px;
  margin-bottom: 28px;
}

.topbar-title { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.topbar-title > div { min-width: 0; }
.mobile-menu-toggle {
  display: none;
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  align-items: center;
  justify-content: center;
  background: var(--bg-panel);
  border: 1px solid var(--border-color);
  color: var(--text-main);
  border-radius: 10px;
}
.mobile-menu-backdrop { display: none; }

.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.12em; color: var(--market-purple); }
.topbar h1 { margin: 6px 0; font-size: 28px; font-weight: 800; }
.topbar p { margin: 0; color: var(--text-muted); font-size: 13px; }

.top-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

.theme-toggle-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-panel);
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 8px 12px;
  border-radius: 10px;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
}

.balance-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(91, 52, 127, 0.1);
  border: 1px solid rgba(91, 52, 127, 0.3);
  color: var(--market-purple);
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12px;
}

.online-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  background: rgba(91, 52, 127, 0.1);
  border: 1px solid rgba(91, 52, 127, 0.3);
  color: var(--text-main);
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
}

.online-badge i { width: 6px; height: 6px; background: var(--market-purple-soft); border-radius: 50%; box-shadow: 0 0 8px var(--market-purple-soft); }

.secondary {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-panel);
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.stat-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 16px; margin-bottom: 24px; }

.stat {
  background: var(--bg-stat);
  border: 1px solid var(--border-color);
  border-radius: 16px;
  padding: 20px;
  box-shadow: var(--accent-glow);
}

.stat-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(91, 52, 127, 0.1);
  color: var(--market-purple);
  display: grid;
  place-items: center;
  margin-bottom: 12px;
}

.stat small { display: block; color: var(--text-muted); font-size: 11px; }
.stat strong { display: block; font-size: 22px; font-weight: 800; margin-top: 4px; }
.stat span { display: block; color: var(--text-dim); font-size: 10px; margin-top: 4px; }

.withdraw-callout {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: linear-gradient(135deg, rgba(91, 52, 127, 0.15), rgba(91, 52, 127, 0.05));
  border: 1px solid var(--border-color);
  border-radius: 16px;
  padding: 20px 24px;
  margin-bottom: 24px;
}

.withdraw-callout b { display: block; font-size: 16px; color: var(--text-main); }
.withdraw-callout span { display: block; font-size: 12px; color: var(--text-muted); margin-top: 2px; }

.withdraw-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep));
  color: #fff;
  border: 0;
  padding: 12px 20px;
  border-radius: 12px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(91, 52, 127, 0.3);
}

.panel {
  background: var(--bg-panel);
  border: 1px solid var(--border-color);
  border-radius: var(--market-radius-card);
  margin-bottom: 24px;
  overflow: hidden;
  box-shadow: var(--accent-glow);
}

.panel-head { padding: 20px 24px; border-bottom: 1px solid var(--border-color); }
.panel-head h2 { margin: 0; font-size: 16px; font-weight: 700; }
.panel-head p { margin: 4px 0 0; font-size: 12px; color: var(--text-muted); }

.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }

.roles { padding: 20px 24px; display: flex; flex-direction: column; gap: 14px; }
.role-row span { font-size: 12px; color: var(--text-muted); }
.role-row b { font-size: 14px; margin-left: 8px; }
.role-row .bar { height: 6px; background: rgba(255, 255, 255, 0.05); border-radius: 3px; margin-top: 6px; overflow: hidden; }
.role-row .bar i { display: block; height: 100%; background: var(--market-purple); border-radius: 3px; }

.checks { padding: 20px 24px; display: grid; gap: 12px; }
.checks div { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--text-muted); }
.checks svg { color: var(--market-purple); }

.presence { padding: 12px 24px; }
.presence-row { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--border-color); font-size: 12px; }
.presence-row .grow { flex: 1; }
.presence-row b { display: block; font-size: 13px; }
.presence-row span { color: var(--text-dim); }
.green { color: var(--market-purple); }
.muted { color: var(--text-dim); }

.filters { display: flex; gap: 12px; padding: 18px 24px; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; }
.filters input, .filters select {
  background: var(--input-bg);
  border: 1px solid var(--input-border);
  color: var(--text-main);
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 12px;
}
.filters input { flex: 1; min-width: 200px; }
.audit-results { padding: 12px 24px 0; color: var(--text-muted); font-size: 11px; }

.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; }
th { background: var(--table-head); padding: 14px 20px; font-weight: 700; color: var(--text-muted); border-bottom: 1px solid var(--border-color); }
td { padding: 16px 20px; border-bottom: 1px solid var(--border-color); }
tr:hover { background: var(--row-hover); }

.commission-panel { overflow: hidden; }
.commission-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 14px 24px 0; color: var(--text-muted); font-size: 12px; }
.commission-toolbar button { flex: 0 0 auto; }
.commission-summary-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 16px 24px; }
.commission-summary-grid article { min-width: 0; display: grid; gap: 7px; padding: 15px; border: 1px solid var(--border-color); border-radius: var(--market-radius-control); background: var(--bg-stat); }
.commission-summary-grid span { color: var(--text-muted); font-size: 11px; }
.commission-summary-grid strong { font-size: 18px; overflow-wrap: anywhere; }
.commission-table { min-width: 980px; }
.commission-status { display: inline-block; padding: 4px 9px; border: 1px solid var(--border-color); border-radius: var(--radius-pill); color: var(--text-main); background: var(--bg-hover); font-size: 10px; font-weight: 700; text-transform: capitalize; }
.commission-status.refunded { border-color: var(--market-purple); background: var(--market-purple-soft); color: var(--market-purple-deep); }
.commission-status.cancelled { border-color: var(--border-hover); background: var(--bg-main); color: var(--text-muted); }

.pill { padding: 4px 10px; border-radius: 20px; font-size: 10px; font-weight: 700; text-transform: uppercase; }
.pill.good { background: rgba(91, 52, 127, 0.15); color: var(--text-main); }
.pill.warn { background: rgba(91, 52, 127, 0.15); color: var(--text-main); }
.pill.bad { background: rgba(91, 52, 127, 0.15); color: var(--text-main); }

.action-list { display: flex; gap: 8px; }
.action-list button {
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid var(--border-color);
  color: var(--text-main);
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 11px;
  cursor: pointer;
}

.empty { padding: 40px; text-align: center; color: var(--text-dim); font-size: 13px; }
.note { padding: 16px 24px; background: rgba(255, 255, 255, 0.02); font-size: 11px; color: var(--text-muted); border-top: 1px solid var(--border-color); }

.avatar { width: 32px; height: 32px; border-radius: 10px; object-fit: cover; }
.avatar-fallback { background: var(--market-purple); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 12px; }

.modal-back { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.7); backdrop-filter: blur(4px); display: grid; place-items: center; z-index: 1000; }
.modal { width: 100%; max-width: 420px; background: var(--modal-bg); border: 1px solid var(--border-color); border-radius: 20px; padding: 28px; display: flex; flex-direction: column; gap: 16px; }
.modal-head { display: flex; justify-content: space-between; align-items: flex-start; }
.modal h2 { margin: 4px 0 0; font-size: 20px; font-weight: 800; }
.modal input { background: var(--input-bg); border: 1px solid var(--input-border); color: var(--text-main); padding: 12px 14px; border-radius: 10px; font-size: 13px; }
.modal p { margin: 0; font-size: 11px; color: var(--text-muted); }

.primary { background: linear-gradient(135deg, var(--market-purple), var(--market-purple-deep)); color: #fff; border: 0; padding: 12px; border-radius: var(--market-radius-control); font-weight: 700; cursor: pointer; }
.primary:hover { transform: translateY(-1px); }
.icon-btn { width: 36px; height: 36px; border: 1px solid var(--border-color); background: var(--bg-panel); color: var(--text-main); border-radius: 10px; display: grid; place-items: center; cursor: pointer; }

.loading { min-height: 100vh; display: grid; place-items: center; align-content: center; gap: 14px; background: var(--bg-main); color: var(--text-muted); font-family: sans-serif; }
.spinner { width: 38px; height: 38px; border: 3px solid rgba(91, 52, 127, 0.2); border-top-color: var(--market-purple); border-radius: 50%; animation: spin 0.8s linear infinite; }

@keyframes spin { to { transform: rotate(360deg); } }
@media(max-width:1100px) { .stat-grid { grid-template-columns: repeat(3, 1fr); } .two-col { grid-template-columns: 1fr; } }
@media(max-width:850px) {
  .commission-summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); padding-right: 18px; padding-left: 18px; }
  .commission-toolbar { padding-right: 18px; padding-left: 18px; }
  .admin-sidebar {
    position: fixed;
    inset: 0 auto 0 0;
    z-index: 21;
    width: min(290px, 85vw);
    height: 100vh;
    height: 100dvh;
    overflow-y: auto;
    transform: translateX(-100%);
    visibility: hidden;
    transition: transform 0.25s ease, visibility 0.25s ease;
    padding: max(20px, env(safe-area-inset-top)) 16px max(18px, env(safe-area-inset-bottom));
    border-right: 1px solid rgba(91, 52, 127, 0.26);
    border-radius: 0 22px 22px 0;
    box-shadow: 20px 0 60px rgba(0, 0, 0, 0.35);
  }
  .admin-sidebar.mobile-open { transform: translateX(0); visibility: visible; }
  .brand { padding-bottom: 22px; }
  .brand b { font-size: 13px; }
  .mobile-menu-close {
    display: grid;
    flex: 0 0 38px;
    width: 38px;
    height: 38px;
    margin-left: auto;
    place-items: center;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(91, 52, 127, 0.22);
    border-radius: 11px;
    color: var(--text-main);
  }
  .nav { min-height: 46px; padding: 11px 12px; }
  .mobile-menu-toggle { display: inline-flex; }
  .mobile-menu-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 20;
    padding: 0;
    background: rgba(91, 52, 127, 0.68);
    border: 0;
    -webkit-backdrop-filter: blur(5px);
    backdrop-filter: blur(5px);
  }
  .admin-main {
    min-height: 100vh;
    min-height: 100dvh;
    padding: max(16px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom));
  }
  .topbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    margin-bottom: 20px;
    padding: 18px;
    background: linear-gradient(145deg, rgba(91, 52, 127, 0.12), rgba(91, 52, 127, 0.035));
    border: 1px solid var(--border-color);
    border-radius: 20px;
    box-shadow: var(--accent-glow);
  }
  .topbar-title { gap: 10px; }
  .topbar-title h1 { font-size: clamp(22px, 6vw, 28px); line-height: 1.15; }
  .topbar-title p { max-width: 62ch; line-height: 1.55; }
  .eyebrow { font-size: 9px; letter-spacing: 0.1em; line-height: 1.5; }
  .mobile-menu-toggle {
    width: 42px;
    height: 42px;
    margin-top: 2px;
    background: linear-gradient(145deg, var(--market-purple), var(--market-purple-deep));
    border: 0;
    color: #fff;
    box-shadow: 0 6px 16px rgba(91, 52, 127, 0.3);
  }
  .top-actions { gap: 8px; }
  .top-actions > button,
  .top-actions > span {
    flex: 1 1 calc(50% - 8px);
    min-width: 0;
    min-height: 44px;
    justify-content: center;
  }
  .top-actions > div { flex: 0 0 44px; align-self: center; }
  .top-actions > div > button {
    background: var(--bg-panel) !important;
    border-color: var(--border-color) !important;
    color: var(--text-main) !important;
  }
  .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 18px; }
  .stat { min-width: 0; padding: 16px; border-radius: 15px; }
  .stat strong { font-size: clamp(16px, 4.7vw, 21px); overflow-wrap: anywhere; }
  .stat small, .stat span { overflow-wrap: anywhere; line-height: 1.45; }
  .two-col { gap: 14px; }
  .panel { margin-bottom: 16px; border-radius: 16px; }
  .panel-head { padding: 17px 18px; }
  .roles, .checks, .presence { padding: 16px 18px; }
  .filters { padding: 14px; gap: 9px; }
  .filters input, .filters select { min-width: 0; width: 100%; padding: 11px 12px; }
  .audit-results { padding: 12px 18px 0; }
  .table-wrap { -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
  .empty { padding: 28px 18px; }
  .note { padding: 14px 18px; line-height: 1.5; }
  .withdraw-callout { align-items: stretch; flex-direction: column; gap: 16px; padding: 18px; }
  .withdraw-btn { justify-content: center; min-height: 46px; }
  .modal-back { padding: 16px; }
  .modal {
    width: 100%;
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 22px;
    border-radius: 18px;
  }
}
@media(max-width:380px) {
  .admin-main { padding-right: 12px; padding-left: 12px; }
  .topbar { padding: 15px; }
  .stat-grid { grid-template-columns: 1fr; }
  .commission-summary-grid { grid-template-columns: 1fr; }
  .top-actions { width: 100%; }
}
`;