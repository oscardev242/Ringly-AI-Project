"use client";

import { useState, useTransition } from "react";
import { askRingly, type ChatMessage } from "@/lib/actions/assistant";

const HINTS = [
  "Show me last week's missed calls",
  "Who is coming in today?",
  "What are people asking about?",
];

export function AskRingly() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(override?: string) {
    const trimmed = (override ?? question).trim();
    if (!trimmed || isPending) return;
    setError(null);
    setQuestion("");
    const next: ChatMessage[] = [
      ...messages,
      { role: "user", content: trimmed },
    ];
    setMessages(next);

    startTransition(async () => {
      const result = await askRingly(messages, trimmed);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setMessages((m) => [...m, { role: "assistant", content: result.reply }]);
    });
  }

  return (
    <div style={{ marginBottom: 18 }}>
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          aria-label="Ask Ringly"
          placeholder="Ask Ringly anything about your business or the platform"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={isPending}
        />
        <button
          className="btn icon"
          type="submit"
          aria-label={isPending ? "Thinking…" : "Ask"}
          disabled={isPending}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 11.5 20.5 3 14 20.5l-2.8-7.1L3 11.5z" />
          </svg>
        </button>
      </form>

      <div className="hints">
        {HINTS.map((hint) => (
          <button
            key={hint}
            type="button"
            onClick={() => submit(hint)}
            disabled={isPending}
          >
            {hint}
          </button>
        ))}
      </div>

      {(messages.length > 0 || error) && (
        <div
          className="card"
          style={{ marginTop: 10, maxWidth: 480, padding: 16 }}
        >
          <div className="chat" style={{ maxHeight: 280 }}>
            {messages.map((m, i) => (
              <div
                key={i}
                className={`msg ${m.role === "assistant" ? "out" : ""}`}
              >
                {m.content}
              </div>
            ))}
            {isPending && <div className="msg out">Thinking…</div>}
          </div>
          {error && (
            <p className="err" role="alert" style={{ marginTop: 8 }}>
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
