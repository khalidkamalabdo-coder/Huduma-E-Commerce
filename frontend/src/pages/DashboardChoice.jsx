import { Link } from 'react-router-dom';
import { LayoutDashboard, ShoppingBag, ShieldCheck } from 'lucide-react';

const cardStyle = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 14,
  padding: 24,
  border: '1px solid var(--market-border)',
  borderRadius: 16,
  background: 'var(--market-surface)',
  color: 'var(--market-purple-deep)',
  textDecoration: 'none',
};

export default function DashboardChoice() {
  return (
    <main style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      padding: 24,
      background: 'var(--market-bg)',
      fontFamily: 'system-ui, sans-serif',
    }}>
      <section style={{ width: 'min(100%, 760px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--market-purple-deep)' }}>
          <ShieldCheck size={22} />
          <span>Owner account verified</span>
        </div>
        <h1 style={{ margin: '14px 0 8px', color: 'var(--market-purple-deep)' }}>Choose your workspace</h1>
        <p style={{ margin: '0 0 24px', color: 'var(--market-muted)' }}>
          Choose where you want to go. You can return here by opening /dashboard.
        </p>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 16,
        }}>
          <Link to="/marketplace" style={cardStyle}>
            <ShoppingBag size={24} color="var(--market-purple)" />
            <strong>Marketplace dashboard</strong>
            <span>Browse listings and marketplace activity.</span>
          </Link>
          <Link to="/admin" style={cardStyle}>
            <LayoutDashboard size={24} color="var(--market-purple-deep)" />
            <strong>Admin dashboard</strong>
            <span>Manage listings, orders, users, and marketplace settings.</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
