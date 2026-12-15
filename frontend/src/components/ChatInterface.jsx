import { useState } from 'react';
import {
  ArrowUp,
  Check,
  Clock3,
  Headset,
  Image,
  MessageCircle,
  PackageCheck,
  Paperclip,
  Sparkles,
} from 'lucide-react';
import { secureFetch } from '../Auth/authApi';

const suggestedQuestions = [
  'How do I place an order?',
  'Where can I see my order status?',
  'How can I track my delivery?',
  'Tell me about payments',
];

export default function ChatInterface() {
  const [question, setQuestion] = useState('');
  const [submittedQuestion, setSubmittedQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const submittedQuestion = question.trim();
    if (!submittedQuestion || isLoading) return;

    setError('');
    setAnswer('');
    setSubmittedQuestion(submittedQuestion);
    setIsLoading(true);

    try {
      const response = await secureFetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: submittedQuestion }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'The chat request failed.');
      }

      setAnswer(data.answer);
    } catch (requestError) {
      setError(requestError.message || 'Unable to reach the chat service.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="chat-card" aria-label="Nexus AI agent chat">
      <header className="chat-card-header">
        <div className="chat-agent">
          <span className="chat-agent-avatar"><Sparkles size={19} aria-hidden="true" /></span>
          <span className="chat-agent-copy">
            <strong>Nexus AI Agent</strong>
            <span><span className="chat-online-dot" /> Online and ready to assist</span>
          </span>
        </div>
        <span className="chat-secure-label"><Check size={14} aria-hidden="true" /> Secure chat</span>
      </header>

      <div className="chat-conversation" aria-live="polite">
        {!submittedQuestion ? (
          <div className="chat-welcome">
            <div className="chat-welcome-icon"><MessageCircle size={23} aria-hidden="true" /></div>
            <p className="chat-time"><Clock3 size={13} aria-hidden="true" /> Usually replies instantly</p>
            <h2>Hi there! How can I assist?</h2>
            <p className="chat-welcome-description">
              Ask me about orders, delivery, payments, or anything else on Huduma Market.
            </p>
          </div>
        ) : (
          <div className="chat-messages">
            <div className="chat-user-message">
              <span className="chat-message-label">YOU</span>
              <p>{submittedQuestion}</p>
            </div>
            {(answer || isLoading || error) && (
              <div className="chat-assistant-message">
                <span className="chat-message-avatar"><Sparkles size={15} aria-hidden="true" /></span>
                <div className="chat-assistant-content">
                  <span className="chat-message-label">NEXUS AI</span>
                  {isLoading ? (
                    <div className="chat-typing" role="status" aria-label="Assistant is thinking">
                      <span /><span /><span />
                    </div>
                  ) : answer ? (
                    <p className="chat-answer" role="status">{answer}</p>
                  ) : null}
                  {error && <p className="chat-error" role="alert">{error}</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="chat-suggestions" aria-label="Quick replies">
        {suggestedQuestions.map((suggestion) => (
          <button
            className="chat-suggestion"
            key={suggestion}
            onClick={() => setQuestion(suggestion)}
            type="button"
          >
            {suggestion}
          </button>
        ))}
      </div>

      <form className="chat-composer" onSubmit={handleSubmit}>
        <label className="visually-hidden" htmlFor="support-question">Write your message</label>
        <textarea
          id="support-question"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Message Nexus AI..."
          rows={2}
          required
          disabled={isLoading}
        />
        <div className="chat-composer-footer">
          <div className="chat-composer-tools" aria-hidden="true">
            <Paperclip size={17} />
            <Image size={17} />
            <span className="chat-composer-hint"><Headset size={14} /> Your marketplace agent</span>
          </div>
          <button
            className="chat-send-button"
            type="submit"
            disabled={isLoading || !question.trim()}
            aria-label={isLoading ? 'Sending message' : 'Send message'}
          >
            <span>{isLoading ? 'Sending' : 'Send message'}</span>
            <ArrowUp size={17} aria-hidden="true" />
          </button>
        </div>
      </form>
      <div className="chat-card-bottom">
        <PackageCheck size={14} aria-hidden="true" />
        <span>Powered by Nexus AI · Here to make your Huduma experience better</span>
      </div>
    </section>
  );
}
