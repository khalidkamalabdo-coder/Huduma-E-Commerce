import { ArrowLeft, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import ChatInterface from './ChatInterface';
import './ChatPage.css';

export default function ChatPage() {
  return (
    <main className="support-page">
      <div className="support-shell">
        <header className="support-topbar">
          <Link className="support-brand" to="/" aria-label="Huduma Market home">
            <span className="support-brand-mark">H</span>
            <span>huduma<span className="support-brand-light">market</span></span>
          </Link>
          <Link className="support-back-link" to="/">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to marketplace</span>
          </Link>
        </header>

        <section className="support-intro">
          <div className="support-eyebrow">
            <Sparkles size={14} aria-hidden="true" />
            <span>HUDUMA AGENT</span>
          </div>
          <h1>Meet your <span>marketplace agent.</span></h1>
          <p>Your personal AI agent is here for shopping, orders, and everything Huduma.</p>
        </section>

        <ChatInterface />

        <footer className="support-footer">
          <span className="support-footer-dot" />
          Your Huduma marketplace agent
        </footer>
      </div>
    </main>
  );
}
