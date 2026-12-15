import { useEffect, useState } from 'react';
import { CalendarDays, CheckCircle2, Clock3, FileVideo, KeyRound, LogOut, Menu, Moon, Package, RefreshCw, ShieldCheck, Store, Sun, Users, X, Zap } from 'lucide-react';
import { clearAuthenticatedTab, clearLegacyAuthTokens, secureFetch } from '../../Auth/authApi';
import { sellerService } from '../../services/sellerService';
import ContentManager from './ContentManager';
import useMobileSidebar from '../../hooks/useMobileSidebar';
import useTheme from '../../hooks/useTheme';

const dateText = (value) => value ? new Date(value).toLocaleString() : 'Never';
const durationText = (seconds) => { const t=Math.max(0,Math.floor(Number(seconds||0))); const h=Math.floor(t/3600),m=Math.floor((t%3600)/60); return h?`${h}h ${m}m`:m?`${m}m ${t%60}s`:`${t}s`; };
const json = (r) => r.json().catch(() => ({}));

export default function SellerDashboard() {
  const [user, setUser] = useState(null);
  const [storeAccess, setStoreAccess] = useState(false);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  
  const sidebar = useMobileSidebar();
  const { theme, toggleTheme } = useTheme();

  const load = async () => {
    setError('');
    try {
      const [meRes, store] = await Promise.all([
        secureFetch('/api/auth/me'),
        sellerService.getProductManagementAccess(),
      ]);
      const me = await json(meRes);
      if (!meRes.ok) throw new Error(me.message || 'Unable to load your account.');
      setUser(me.user || null);
      setStoreAccess(Boolean(store?.message));
    } catch (err) {
      setError(err.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, []);

  const logout = async () => {
    try {
      await secureFetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    } finally {
      clearAuthenticatedTab();
      clearLegacyAuthTokens();
      localStorage.removeItem('user_data');
      localStorage.removeItem('carebox_user');
      window.location.href = '/login';
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    const { currentPassword, newPassword, confirmPassword } = passwords;
    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      setError('Enter a valid current password and matching new password.');
      return;
    }
    try {
      const response = await secureFetch('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword, newPassword }) });
      const data = await json(response);
      if (!response.ok) throw new Error(data.message || 'Password change failed.');
      clearAuthenticatedTab();
      clearLegacyAuthTokens();
      localStorage.removeItem('user_data');
      localStorage.removeItem('carebox_user');
      window.location.href = '/login';
    } catch (err) { setError(err.message || 'Password change failed.'); }
  };

  const handleNav = (targetTab) => {
    setTab(targetTab);
    sidebar.closeSidebar();
  };

  if (loading) return <div className="dash-loading"><div className="spinner"/>Loading futuristic seller workspace…<style>{styles}</style></div>;
  const activity = user?.activity || {};
  const isBuyer = user?.role === 'buyer';

  return (
    <div className="dash-shell"><style>{styles}</style>
      
      {sidebar.open && <div className="sidebar-backdrop" onClick={sidebar.closeSidebar} />}

      <aside className={`dash-side ${sidebar.open ? 'open' : ''}`}>
        <button className="mobile-close-btn" onClick={sidebar.closeSidebar} aria-label="Close menu"><X size={20} /></button>
        <div>
          <div className="dash-brand">
            <div className="dash-mark"><Zap size={20} /></div>
            <div><b>Huduma Quantum Market</b><span>{isBuyer ? 'Buyer Nexus' : 'Seller Hub'}</span></div>
          </div>
          <nav>
            <NavButton active={tab==='overview'} onClick={()=>handleNav('overview')} icon={<CheckCircle2 size={17}/>} text="Overview"/>
            <NavButton active={tab==='courses'} onClick={()=>handleNav('courses')} icon={<Store size={17}/>} text="Products"/>
            <NavButton active={tab==='content'} onClick={()=>handleNav('content')} icon={<FileVideo size={17}/>} text="Digital Inventory"/>
            <NavButton active={tab==='students'} onClick={()=>handleNav('students')} icon={<Users size={17}/>} text="Buyers"/>
            <NavButton active={tab==='schedule'} onClick={()=>handleNav('schedule')} icon={<CalendarDays size={17}/>} text="Orders"/>
          </nav>
        </div>
        <div>
          <div className="dash-user">
            <Avatar user={user}/>
            <div><b>{user?.name || 'Seller'}</b><span>{user?.email}</span></div>
          </div>
          <button className="dash-logout" onClick={logout}><LogOut size={16}/>Sign out</button>
        </div>
      </aside>

      <main className="dash-main">
        <header className="dash-top">
          <div className="dash-top-left">
            <button className="hamburger-btn" onClick={sidebar.toggleSidebar} aria-label="Open menu"><Menu size={24} /></button>
            <div>
              <div className="eyebrow">{isBuyer ? 'BUYER PORTAL' : 'SELLER PORTAL'}</div>
              <h1>{tab === 'overview' ? 'Command Center' : tab === 'courses' ? 'Product management' : tab === 'content' ? 'Digital Inventory' : tab === 'students' ? 'Buyer roster' : 'Fulfillment orders'}</h1>
              <p>Store management, buyer engagement, and quantum-secure authentication in one unified nexus.</p>
            </div>
          </div>
          <div className="dash-actions">
            <span className="secure-badge"><i /> Quantum Secure</span>
            <button className="secondary theme-toggle-btn" onClick={toggleTheme} title="Toggle theme">
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
            <button className="secondary" onClick={()=>{setRefreshing(true);load()}} disabled={refreshing}><RefreshCw size={15}/>{refreshing?'Refreshing…':'Refresh'}</button>
            <button className="secondary" onClick={()=>setPasswordOpen(true)}><KeyRound size={15}/>Password</button>
          </div>
        </header>
        {error && <div className="alert">{error}</div>}

        {tab==='overview' && <>
          <section className="stat-grid">
            <Stat title="Store access" value={storeAccess ? 'Granted' : 'Restricted'} note="Current backend permission" icon={<Store size={18}/>}/>
            <Stat title="Role" value={isBuyer ? 'Buyer' : 'Seller'} note="MongoDB authority" icon={<ShieldCheck size={18}/>}/>
            <Stat title="Portal time" value={durationText(activity.totalTimeSeconds)} note="Server-tracked activity" icon={<Clock3 size={18}/>}/>
            <Stat title="Logins" value={activity.loginCount || 0} note="Successful OTP logins" icon={<CheckCircle2 size={18}/>}/>
          </section>
          <div className="grid-2">
            <Panel title="Merchant workspace" subtitle="Catalog management and inventory tools ready for deployment.">
              <div className="feature-grid">
                <Feature icon={<Store size={18}/>} title="Product catalog" text="Listing creation, pricing and variants."/>
                <Feature icon={<Package size={18}/>} title="Order fulfillment" text="Tracking, packaging and shipping logistics."/>
                <Feature icon={<Users size={18}/>} title="Buyer relations" text="Customer support and feedback channels."/>
              </div>
            </Panel>
            <Panel title="Account security" subtitle="Identity data is controlled by the quantum server layer.">
              <Rows items={[["Verified",user?.isVerified?'Yes':'No'],["Active",user?.isActive?'Yes':'No'],["Last login",dateText(activity.lastLoginAt)],["Last visit",dateText(activity.lastVisitAt)],["Auth methods",(user?.authMethods||[]).join(', ')||'—']]} />
              <button className="primary full" onClick={()=>setPasswordOpen(true)}><ShieldCheck size={15}/>Change password</button>
            </Panel>
          </div>
        </>}

        {tab==='courses' && <Panel title="Product management" subtitle="Store catalog access protected by buyer/seller RBAC."><div className="empty"><Store size={24}/><b>{storeAccess ? 'Product management access granted.' : 'Store records are not connected yet.'}</b><p>The current authentication layer exposes role authorization; actual store listings should be supplied by your e-commerce product API.</p></div></Panel>}

        {tab==='content' && <ContentManager />}

        {tab==='students' && <Panel title="Buyer roster" subtitle="Ready for customer list, segmentation and relationship services."><div className="feature-grid"><Feature icon={<Users size={18}/>} title="Buyer list" text="Customer directory and contact logs."/><Feature icon={<CheckCircle2 size={18}/>} title="Orders" text="Purchase history and lifetime value."/><Feature icon={<Clock3 size={18}/>} title="Engagement" text="Activity signals and messaging."/></div></Panel>}

        {tab==='schedule' && <Panel title="Fulfillment orders" subtitle="Order processing timetable can be connected without altering auth."><div className="empty"><CalendarDays size={24}/><b>No active fulfillment orders connected.</b><p>Connect the order processing service to display active purchases, shipping slots, and delivery statuses.</p></div></Panel>}
      </main>

      {passwordOpen && <div className="modal-back"><form className="modal" onSubmit={changePassword}><div className="modal-head"><div><div className="eyebrow">SECURITY</div><h2>Change password</h2></div><button className="icon" type="button" onClick={()=>setPasswordOpen(false)}><X size={18}/></button></div><input type="password" placeholder="Current password" value={passwords.currentPassword} onChange={e=>setPasswords({...passwords,currentPassword:e.target.value})}/><input type="password" placeholder="New password" value={passwords.newPassword} onChange={e=>setPasswords({...passwords,newPassword:e.target.value})}/><input type="password" placeholder="Confirm new password" value={passwords.confirmPassword} onChange={e=>setPasswords({...passwords,confirmPassword:e.target.value})}/><p>Changing your password revokes existing sessions.</p><button className="primary" type="submit">Change password</button></form></div>}
    </div>
  );
}

function NavButton({active,onClick,icon,text}){return <button className={active?'nav active':'nav'} onClick={onClick}>{icon}{text}</button>}
function Avatar({user}){return user?.avatar?<img className="avatar" src={user.avatar} alt=""/>:<div className="avatar">{(user?.name||user?.email||'U').slice(0,1).toUpperCase()}</div>}
function Stat({title,value,note,icon}){return <div className="stat"><div className="stat-icon">{icon}</div><small>{title}</small><strong>{value}</strong><span>{note}</span></div>}
function Panel({title,subtitle,children}){return <section className="panel"><div className="panel-head"><h2>{title}</h2><p>{subtitle}</p></div>{children}</section>}
function Feature({icon,title,text}){return <div className="feature"><div className="feature-icon">{icon}</div><b>{title}</b><p>{text}</p></div>}
function Rows({items}){return <div className="rows">{items.map(([a,b])=><div className="row" key={a}><span>{a}</span><b>{b}</b></div>)}</div>}

const styles = [
  "*{box-sizing:border-box}",
  "html.dark-theme body { background-color: #030712; }",
  "html.dark-theme .dash-shell { background: #030712; color: #f8fafc; }",
  "html.dark-theme .dash-side { background: #0b0f19; border-right: 1px solid rgba(99, 102, 241, 0.18); }",
  "html.dark-theme .dash-brand b, html.dark-theme .dash-user b { color: #f8fafc; }",
  "html.dark-theme .nav { color: #94a3b8; }",
  "html.dark-theme .nav:hover, html.dark-theme .nav.active { background: linear-gradient(135deg,#2563eb,#4f46e5); color: #fff; box-shadow: 0 4px 15px rgba(37,99,235,0.35); }",
  "html.dark-theme .dash-top h1 { color: #f8fafc; }",
  "html.dark-theme .dash-top p { color: #94a3b8; }",
  "html.dark-theme .stat, html.dark-theme .panel { background: #0f172a; border-color: rgba(99, 102, 241, 0.18); box-shadow: 0 0 25px rgba(99, 102, 241, 0.12); }",
  "html.dark-theme .stat small, html.dark-theme .panel-head p { color: #94a3b8; }",
  "html.dark-theme .stat strong, html.dark-theme .panel-head h2, html.dark-theme .row b { color: #f8fafc; }",
  "html.dark-theme .stat span, html.dark-theme .row span { color: #64748b; }",
  "html.dark-theme .secondary { background: #0f172a; border-color: rgba(99, 102, 241, 0.3); color: #f8fafc; }",
  "html.dark-theme .secondary:hover:not(:disabled) { background: rgba(99, 102, 241, 0.15); border-color: #6366f1; }",
  "html.dark-theme .feature { background: #111827; border-color: rgba(99, 102, 241, 0.2); }",
  "html.dark-theme .feature p { color: #94a3b8; }",
  "html.dark-theme .row { border-bottom-color: rgba(99, 102, 241, 0.15); }",
  "html.dark-theme .modal { background: #0b0f19; border: 1px solid rgba(99, 102, 241, 0.3); box-shadow: 0 25px 50px rgba(0,0,0,0.6); }",
  "html.dark-theme .modal h2, html.dark-theme .modal input { color: #f8fafc; }",
  "html.dark-theme .modal input { background: #111827; border-color: #334155; }",
  "html.dark-theme .icon { background: #0f172a; border-color: rgba(99, 102, 241, 0.3); color: #cbd5e1; }",
  "html.dark-theme .dash-loading { background: #030712; color: #94a3b8; }",
  "html.dark-theme .hamburger-btn { color: #f8fafc; }",
  "html.dark-theme .empty { color: #64748b; }",
  ".dash-shell{min-height:100vh;display:flex;background:#f0f4f8;color:#0f172a;font-family:Inter,system-ui,sans-serif;transition:background 0.3s ease, color 0.3s ease;}",
  ".dash-side{width:255px;flex:0 0 255px;min-height:100vh;background:#0f172a;color:#fff;padding:20px 16px;display:flex;flex-direction:column;justify-content:space-between;border-right:1px solid rgba(255,255,255,0.08)}",
  ".dash-brand{display:flex;gap:12px;align-items:center;padding:8px 6px 26px}",
  ".dash-mark{width:40px;height:40px;border-radius:12px;background:linear-gradient(135deg,#3b82f6,#6366f1,#8b5cf6);display:grid;place-items:center;font-weight:900;color:#fff;box-shadow:0 0 15px rgba(99,102,241,0.4)}",
  ".dash-brand b,.dash-user b{display:block;font-size:14px;letter-spacing:-0.01em}",
  ".dash-brand span,.dash-user span{display:block;color:#94a3b8;font-size:10px;margin-top:2px;text-transform:uppercase;letter-spacing:0.05em}",
  ".nav{width:100%;display:flex;align-items:center;gap:12px;background:transparent;border:0;color:#cbd5e1;padding:12px 14px;border-radius:12px;font-weight:700;cursor:pointer;margin:6px 0;transition:all 0.2s ease}",
  ".nav:hover{background:rgba(99,102,241,0.15);color:#fff;transform:translateX(3px)}",
  ".nav.active{background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;box-shadow:0 4px 15px rgba(37,99,235,0.35)}",
  ".dash-user{display:flex;align-items:center;gap:10px;border-top:1px solid rgba(255,255,255,0.1);padding:16px 6px 6px}",
  ".avatar{width:38px;height:38px;border-radius:12px;background:rgba(99,102,241,0.15);color:#6366f1;display:grid;place-items:center;font-weight:900;object-fit:cover;border:1px solid rgba(255,255,255,0.1)}",
  ".dash-logout{width:100%;display:flex;justify-content:center;align-items:center;gap:8px;border:1px solid rgba(255,255,255,0.15);background:#111827;color:#f1f5f9;border-radius:12px;padding:11px;font-weight:700;cursor:pointer;transition:all 0.2s ease}",
  ".dash-logout:hover{background:#1f2937;border-color:#ef4444;color:#fca5a5}",
  ".dash-main{flex:1;min-width:0;padding:30px}",
  ".dash-top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:24px}",
  ".dash-top-left{display:flex;align-items:flex-start;gap:16px}",
  ".eyebrow{font-size:10px;font-weight:900;letter-spacing:.16em;color:#6366f1}",
  ".dash-top h1{margin:6px 0;font-size:32px;letter-spacing:-.03em;font-weight:900}",
  ".dash-top p{margin:0;color:#475569;font-size:13px}",
  ".dash-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
  ".secure-badge{background:rgba(16,185,129,0.12);color:#10b981;border:1px solid rgba(16,185,129,0.3);border-radius:999px;padding:8px 12px;font-size:10px;font-weight:900;display:inline-flex;align-items:center;gap:6px}",
  ".secure-badge i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 8px #10b981}",
  ".secondary,.primary,.icon{display:flex;align-items:center;justify-content:center;gap:8px;border-radius:12px;font-weight:700;cursor:pointer;transition:all 0.2s ease}",
  ".secondary{background:#ffffff;border:1px solid #cbd5e1;color:#0f172a;padding:10px 14px;box-shadow:0 10px 30px rgba(15,23,42,0.04)}",
  ".primary{border:0;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#fff;padding:12px;box-shadow:0 4px 15px rgba(37,99,235,0.4)}",
  ".full{width:calc(100% - 36px);margin:0 18px 18px}",
  ".secondary:disabled{opacity:.6}",
  ".alert{background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#f87171;border-radius:12px;padding:12px 16px;margin-bottom:16px;font-size:11px;font-weight:600}",
  ".stat-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:16px}",
  ".stat,.panel{background:#ffffff;border:1px solid #cbd5e1;border-radius:18px;box-shadow:0 10px 30px rgba(15,23,42,0.06);transition:transform 0.2s ease, border-color 0.2s ease}",
  ".stat:hover,.panel:hover{border-color:#94a3b8}",
  ".stat{padding:18px}",
  ".stat-icon{width:36px;height:36px;border-radius:12px;background:rgba(99,102,241,0.15);color:#6366f1;display:grid;place-items:center;box-shadow:0 0 12px rgba(99,102,241,0.2)}",
  ".stat small{display:block;color:#475569;font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin-top:12px}",
  ".stat strong{display:block;font-size:21px;margin-top:6px;font-weight:900}",
  ".stat span{display:block;color:#64748b;font-size:10px;margin-top:5px}",
  ".grid-2{display:grid;grid-template-columns:1.2fr .8fr;gap:16px}",
  ".panel{overflow:hidden;margin-bottom:16px}",
  ".panel-head{padding:20px;border-bottom:1px solid #cbd5e1}",
  ".panel-head h2{margin:0;font-size:17px;font-weight:800}",
  ".panel-head p{margin:4px 0 0;color:#475569;font-size:11px}",
  ".feature-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:20px}",
  ".feature{background:#f8fafc;border:1px solid #cbd5e1;border-radius:14px;padding:16px}",
  ".feature-icon{width:36px;height:36px;border-radius:12px;background:rgba(99,102,241,0.15);color:#6366f1;display:grid;place-items:center;margin-bottom:12px}",
  ".feature b{font-size:12px;font-weight:800}",
  ".feature p{margin:6px 0 0;color:#475569;font-size:10px;line-height:1.6}",
  ".rows{padding:0 20px 10px}",
  ".row{display:flex;justify-content:space-between;gap:10px;padding:12px 0;border-bottom:1px solid #e2e8f0;font-size:11px}",
  ".row span{color:#475569}",
  ".row b{font-weight:800}",
  ".empty{min-height:220px;display:grid;place-items:center;align-content:center;gap:8px;text-align:center;padding:28px;color:#64748b}",
  ".empty b{color:#0f172a;font-size:13px;font-weight:800}",
  ".empty p{max-width:520px;margin:4px 0 0;color:#475569;font-size:10px;line-height:1.6}",
  ".modal-back{position:fixed;inset:0;background:rgba(3,7,18,0.75);backdrop-filter:blur(8px);display:grid;place-items:center;padding:20px;z-index:100}",
  ".modal{width:min(100%,450px);background:#ffffff;border:1px solid #cbd5e1;border-radius:20px;padding:24px;display:grid;gap:14px;box-shadow:0 25px 50px rgba(0,0,0,0.5)}",
  ".modal-head{display:flex;justify-content:space-between}",
  ".modal h2{margin:6px 0 0;font-size:20px;font-weight:900}",
  ".modal input{height:42px;border:1px solid #cbd5e1;border-radius:12px;padding:0 12px;background:#ffffff;color:#0f172a;font-size:11px;font-weight:600}",
  ".modal p{margin:0;color:#475569;font-size:11px}",
  ".icon{width:36px;height:36px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;border-radius:10px}",
  ".dash-loading{min-height:100vh;display:grid;place-items:center;background:#f0f4f8;color:#475569;font-family:Inter,system-ui,sans-serif;font-weight:700;gap:12px}",
  ".hamburger-btn { display: none; background: transparent; border: 0; color: #0f172a; cursor: pointer; padding: 4px; margin-top: 4px; }",
  ".mobile-close-btn { display: none; background: transparent; border: 0; color: #94a3b8; cursor: pointer; position: absolute; top: 18px; right: 14px; }",
  ".sidebar-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.5); backdrop-filter: blur(2px); z-index: 999; }",
  "@media(max-width:1000px){ .stat-grid{grid-template-columns:repeat(2,1fr)} .grid-2{grid-template-columns:1fr} }",
  "@media(max-width:800px){ .hamburger-btn { display: block; } .mobile-close-btn { display: block; } .dash-side { position: fixed; top: 0; bottom: 0; left: 0; width: min(300px, 85vw); z-index: 1000; transform: translateX(-100%); transition: transform 0.25s ease; overflow-y: auto; } .dash-side.open { transform: translateX(0); } .dash-main{padding:20px} .dash-top{flex-direction:column} .feature-grid{grid-template-columns:1fr} }",
  "@media(max-width:540px){ .stat-grid{grid-template-columns:1fr} .dash-actions{width:100%} .secondary,.secure-badge{flex:1} }"
].join('\n');