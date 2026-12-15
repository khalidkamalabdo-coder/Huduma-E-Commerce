import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  CircleHelp,
  CreditCard,
  Headset,
  MessageCircle,
  PackageCheck,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import './BuyerAccountPages.css';

const faqs = [
  {
    category: 'Orders & Tracking',
    question: 'Where can I check the status of an order?',
    answer: 'Open My orders in the Buyer dashboard to review your order history and the latest status available for each order.',
  },
  {
    category: 'Orders & Tracking',
    question: 'My order status has not changed. What should I do?',
    answer: 'Check the latest status in My orders. If it still needs attention, chat with the Huduma agent and include the order reference and product name. Status updates depend on the information available for that order.',
  },
  {
    category: 'Orders & Tracking',
    question: 'What should I include when asking about an order?',
    answer: 'Open My orders first and include the order reference and product name when you contact the marketplace agent. Do not send your password or payment PIN.',
  },
  {
    category: 'Payments',
    question: 'How do I check whether a payment was recorded?',
    answer: 'Review the order and payment status in My orders. If the status does not match your payment confirmation, contact the marketplace agent with the order reference; never share a payment PIN.',
  },
  {
    category: 'Payments',
    question: 'Can I request a refund from this page?',
    answer: 'This help center does not process refunds. Contact support with your order reference so the available options can be checked for your specific purchase.',
  },
  {
    category: 'Payments',
    question: 'My payment and order show different statuses. What should I do?',
    answer: 'Check the payment and order details in My orders, then contact the support agent with the order reference and payment confirmation details. Never share your PIN, password, or one-time code.',
  },
  {
    category: 'Shipping & Delivery',
    question: 'How do I change my delivery address?',
    answer: 'Manage saved destinations from My Account → Manage delivery addresses. For an order already placed, contact support promptly; a change may depend on its current status.',
  },
  {
    category: 'Shipping & Delivery',
    question: 'Where can I see delivery progress?',
    answer: 'Check the order status in My orders. If you need clarification on a delivery, contact support with the order reference.',
  },
  {
    category: 'Shipping & Delivery',
    question: 'How do I set or change my default delivery address?',
    answer: 'Open My Account and choose Manage delivery addresses. You can add an address and select which saved address is the default for future orders.',
  },
  {
    category: 'Returns & Refunds',
    question: 'How do returns or cancellations work?',
    answer: 'Return and cancellation options can depend on the item and its order status. Contact support with your order reference before arranging a return or cancelling; this page does not guarantee an outcome.',
  },
  {
    category: 'Account & Security',
    question: 'How do I update my account details?',
    answer: 'Open My Account to edit your name and phone number, manage delivery addresses, or change your password. Your sign-in email cannot currently be changed here.',
  },
  {
    category: 'Account & Security',
    question: 'I cannot sign in or need to change my password. What should I do?',
    answer: 'Use the sign-in recovery options if you cannot access your account. If signed in, My Account lets you change your password after verifying your current password.',
  },
  {
    category: 'Shopping & Products',
    question: 'How do I ask about a product?',
    answer: 'Open the product listing and use the available marketplace messaging options. Include the product name when contacting support about a listing.',
  },
];

const categories = [
  { label: 'All topics', icon: CircleHelp },
  { label: 'Orders & Tracking', icon: PackageCheck },
  { label: 'Payments', icon: CreditCard },
  { label: 'Shipping & Delivery', icon: Truck },
  { label: 'Returns & Refunds', icon: RotateCcw },
  { label: 'Account & Security', icon: ShieldCheck },
  { label: 'Shopping & Products', icon: Search },
];

export default function HelpSupportView({ onContactSupport, onNavigate }) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All topics');
  const visibleFaqs = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return faqs.filter((faq) => (
      (activeCategory === 'All topics' || faq.category === activeCategory) &&
      (!normalizedQuery || `${faq.category} ${faq.question} ${faq.answer}`.toLowerCase().includes(normalizedQuery))
    ));
  }, [activeCategory, query]);

  return (
    <section className="content-view buyer-help-page">
      <header className="buyer-help-hero">
        <span className="buyer-account-eyebrow">HUDUMA CUSTOMER CARE</span>
        <div className="buyer-help-hero-title">
          <span className="buyer-help-hero-icon"><Headset size={25} /></span>
          <div className="buyer-help-hero-copy"><h1>Help &amp; Support</h1><p>Find answers for your shopping journey, orders, and account.</p></div>
          <button className="primary-button buyer-help-primary-action" type="button" onClick={onContactSupport}>
            <MessageCircle size={16} /> Chat with support agent
          </button>
        </div>
        <label className="buyer-help-search">
          <Search size={19} aria-hidden="true" />
          <span className="visually-hidden">Search help topics</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search orders, payments, delivery…" />
        </label>
      </header>

      <div className="buyer-help-layout">
        <aside className="buyer-help-categories" aria-label="Help categories">
          <h2>Browse topics</h2>
          {categories.map(({ label, icon: Icon }) => (
            <button
              type="button"
              key={label}
              className={activeCategory === label ? 'active' : ''}
              aria-pressed={activeCategory === label}
              onClick={() => setActiveCategory(label)}
            >
              <Icon size={16} /> <span>{label}</span>
            </button>
          ))}
        </aside>

        <section className="buyer-help-faqs" aria-labelledby="buyer-faq-heading">
          <div className="buyer-help-section-heading">
            <div><span className="buyer-account-eyebrow">QUICK ANSWERS</span><h2 id="buyer-faq-heading">Frequently asked questions</h2></div>
            <span className="buyer-help-result-count">{visibleFaqs.length} {visibleFaqs.length === 1 ? 'answer' : 'answers'}</span>
          </div>
          {visibleFaqs.length ? (
            <div className="buyer-help-accordion">
              {visibleFaqs.map((faq) => (
                <details key={faq.question}>
                  <summary>
                    <span className="buyer-help-question-label">
                      <strong>{faq.question}</strong>
                      <small>{faq.category}</small>
                    </span>
                    <ChevronDown size={18} aria-hidden="true" />
                  </summary>
                  <p>{faq.answer}</p>
                  {(faq.category === 'Orders & Tracking' || faq.category === 'Payments' || faq.category === 'Returns & Refunds') && (
                    <button className="buyer-help-inline-link" type="button" onClick={() => onNavigate('orders')}>Go to My orders <ArrowRight size={14} /></button>
                  )}
                  {faq.category === 'Account & Security' && (
                    <button className="buyer-help-inline-link" type="button" onClick={() => onNavigate('account')}>Open My Account <ArrowRight size={14} /></button>
                  )}
                </details>
              ))}
            </div>
          ) : (
            <div className="buyer-help-empty" role="status">
              <p>No help topics match your search. Try another term or clear your filters.</p>
              <button type="button" className="buyer-help-inline-link" onClick={() => { setQuery(''); setActiveCategory('All topics'); }}>Clear filters</button>
            </div>
          )}
        </section>
      </div>

      <section className="buyer-help-contact">
        <div className="buyer-help-contact-icon"><MessageCircle size={21} /></div>
        <div>
          <span className="buyer-account-eyebrow">SUPPORT AVAILABILITY</span>
          <h2>Chat is the available support channel</h2>
          <p>For order questions, include your order reference. Do not send your password, PIN, or one-time code.</p>
          <small>Support-ticket submission and ticket-status tracking are not available in this marketplace.</small>
        </div>
      </section>
    </section>
  );
}
