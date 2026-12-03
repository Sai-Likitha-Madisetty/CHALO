import { useEffect, useRef, useState } from "react";
import { Bot, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { assistantApi, getErrorMessage } from "../api.js";
import "./ChatAssistant.css";

const quickQuestions = {
  customer: [
    "How do 2-minute seat holds work?",
    "How do I use STUDENT10?",
    "What if the operator cancels my trip?",
    "What's the difference between bus seat types?",
  ],
  operator: [
    "How do I list a bus?",
    "How do I view passenger manifests?",
    "How do I edit fares?",
    "What happens when I cancel a trip?",
  ],
};

export default function ChatAssistant({
  role = "customer",
  hidden = false,
  hasActiveHolds = false,
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef(null);
  const questions = quickQuestions[role] || quickQuestions.customer;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, busy, open]);

  async function ask(question) {
    const message = question.trim();
    if (!message || busy) return;

    setMessages((current) => [...current, { sender: "user", text: message }]);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const result = await assistantApi.ask(message, role);
      setMessages((current) => [...current, {
        sender: "assistant",
        text: result.answer,
        suggestions: result.suggestions || [],
      }]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
      setMessages((current) => [
        ...current,
        { sender: "assistant", text: "I couldn't reach CHALO! Support just now. Please try again in a moment." },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    ask(draft);
  }

  if (hidden) return null;

  return (
    <div className={`chalo-assistant ${role === "operator" ? "operator-theme" : ""} ${hasActiveHolds ? "with-active-holds" : ""}`}>
      {open && <section className="assistant-panel" role="dialog" aria-modal="false" aria-labelledby="assistant-heading">
        <header className="assistant-header">
          <span className="assistant-avatar"><Bot size={19} /></span>
          <div>
            <h2 id="assistant-heading">CHALO! Support</h2>
            <span><i /> Available 24/7 · {role === "operator" ? "Operator help" : "Passenger help"}</span>
          </div>
          <button type="button" className="assistant-close" aria-label="Close support chat" onClick={() => setOpen(false)}><X size={17} /></button>
        </header>

        <div className="assistant-conversation" aria-live="polite">
          {!messages.length && <div className="assistant-message assistant-reply">
            Hi! I can help with {role === "operator" ? "your buses, manifests, fares, and trip cancellations." : "seat holds, bookings, promos, and trip cancellations."}
          </div>}
          {messages.map((message, index) => <div className={`assistant-message ${message.sender === "user" ? "assistant-user-message" : "assistant-reply"}`} key={`${index}-${message.sender}`}>
            {message.text}
            {message.sender === "assistant" && message.suggestions?.length > 0 && <div className="assistant-topic-hints" aria-label="Suggested support topics">
              {message.suggestions.map((suggestion) => <button key={suggestion} type="button" disabled={busy} onClick={() => ask(suggestion)}>{suggestion}</button>)}
            </div>}
          </div>)}
          {busy && <div className="assistant-message assistant-reply assistant-typing"><i /><i /><i /><span>Checking CHALO! support…</span></div>}
          {error && <span className="assistant-error" role="status">{error}</span>}
          <div ref={messagesEndRef} />
        </div>

        <div className="assistant-quick-questions" aria-label={`${role === "operator" ? "Operator" : "Passenger"} quick questions`}>
          {questions.map((question) => <button key={question} type="button" disabled={busy} onClick={() => ask(question)}>{question}</button>)}
        </div>

        <form className="assistant-compose" onSubmit={submit}>
          <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask CHALO! Support…" aria-label="Ask CHALO! Support" maxLength={2000} />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message"><Send size={16} /></button>
        </form>
        <div className="assistant-powered"><Sparkles size={11} /> CHALO! booking support</div>
      </section>}

      <button
        type="button"
        className="assistant-launcher"
        aria-expanded={open}
        aria-label={open ? "Close CHALO! Support Assistant" : "Open CHALO! Help, available 24/7"}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? <X size={17} /> : <MessageCircle size={17} />}
        <span>CHALO! Help · 24/7</span>
      </button>
    </div>
  );
}
