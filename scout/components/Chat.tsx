'use client';

import { useChat } from '@ai-sdk/react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export default function Chat() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status } = useChat();

  return (
    <div className="mx-auto flex h-[calc(100vh-62px)] w-full max-w-3xl flex-col px-6">
      <div className="flex-1 space-y-6 overflow-y-auto py-6">
        {messages.length === 0 ? (
          <div className="mt-20 text-center">
            <p className="font-display text-2xl italic text-ink/75">
              Ask the desk anything about the batch.
            </p>
            <p className="mt-3 text-[11px] uppercase tracking-[0.18em] text-ink/45">
              e.g. “Which creators get the most engagement?”
            </p>
          </div>
        ) : null}
        {messages.map(message =>
          message.role === 'user' ? (
            <div key={message.id} className="text-right">
              <div className="inline-block max-w-[85%] bg-ink px-4 py-2.5 text-left text-[13px] leading-relaxed text-paper">
                {message.parts.map((part, i) =>
                  part.type === 'text' ? <span key={`${message.id}-${i}`}>{part.text}</span> : null,
                )}
              </div>
            </div>
          ) : (
            <div
              key={message.id}
              className="max-w-[92%] border-l-2 border-accent pl-4 text-[13px] leading-relaxed"
            >
              {message.parts.map((part, i) => {
                if (part.type === 'text') {
                  return (
                    <div
                      key={`${message.id}-${i}`}
                      className="[&_p]:my-2 [&_strong]:font-bold [&_table]:my-3 [&_table]:w-full [&_td]:border-b [&_td]:border-ink/10 [&_td]:py-1 [&_td]:pr-4 [&_td]:tabular-nums [&_th]:border-b-2 [&_th]:border-ink [&_th]:py-1 [&_th]:pr-4 [&_th]:text-left [&_th]:text-[10px] [&_th]:uppercase [&_th]:tracking-[0.14em]"
                    >
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
                    </div>
                  );
                }
                if (part.type.startsWith('tool-')) {
                  return (
                    <p
                      key={`${message.id}-${i}`}
                      className="my-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-accent"
                    >
                      ✓ checked the data — {part.type.replace('tool-', '')}
                    </p>
                  );
                }
                return null;
              })}
            </div>
          ),
        )}
        {status !== 'ready' && messages.length > 0 ? (
          <p className="animate-pulse text-[10px] uppercase tracking-[0.2em] text-ink/45">
            Working the numbers…
          </p>
        ) : null}
      </div>
      <form
        className="flex items-center gap-3 border-t-2 border-ink py-4"
        onSubmit={e => {
          e.preventDefault();
          if (!input.trim() || status !== 'ready') return;
          sendMessage({ text: input });
          setInput('');
        }}
      >
        <input
          className="flex-1 border-b border-ink/35 bg-transparent px-1 py-2 text-[13px] outline-none transition-colors placeholder:text-ink/35 focus:border-accent"
          value={input}
          placeholder="Which creators get the most engagement?"
          onChange={e => setInput(e.currentTarget.value)}
        />
        <button
          type="submit"
          disabled={status !== 'ready'}
          className="bg-ink px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-paper transition-colors hover:bg-accent disabled:opacity-40"
        >
          Ask
        </button>
      </form>
    </div>
  );
}
