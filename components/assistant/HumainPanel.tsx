'use client';

/**
 * Humain assistant (Phase 5).
 *
 * Local Mode answers from the browser database with the
 * deterministic helper. Live Mode calls the authenticated server
 * proxy so the Anthropic key stays on the server.
 */
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Bot, Send, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDemo } from '@/lib/demo/context';
import { localHumainAnswer } from '@/lib/ai/local';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const SUGGESTIONS = ['suggestionLeave', 'suggestionAttendance', 'suggestionLaw'];

export function HumainPanel() {
  const t = useTranslations('humain');
  const locale = useLocale();
  const { demo, isDemo, mounted } = useDemo();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, sending]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || sending) return;

    setMessages((current) => [
      ...current,
      { id: `u-${Date.now()}`, role: 'user', text },
    ]);
    setInput('');
    setSending(true);

    try {
      if (isDemo && demo) {
        const answer = localHumainAnswer(text, demo, locale);
        setMessages((current) => [
          ...current,
          { id: `a-${Date.now()}`, role: 'assistant', text: answer },
        ]);
        return;
      }

      const response = await fetch('/api/humain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: text, locale }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        answer?: string;
        error?: string;
      };
      const answer = payload.answer;
      if (!response.ok || !answer) {
        const key =
          payload.error === 'humain_not_configured'
            ? 'notConfigured'
            : payload.error === 'rate_limited'
              ? 'rateLimited'
              : 'error';
        setMessages((current) => [
          ...current,
          { id: `a-${Date.now()}`, role: 'assistant', text: t(key) },
        ]);
        return;
      }
      setMessages((current) => [
        ...current,
        { id: `a-${Date.now()}`, role: 'assistant', text: answer },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        { id: `a-${Date.now()}`, role: 'assistant', text: t('error') },
      ]);
    } finally {
      setSending(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void ask(input);
    }
  }

  if (!mounted) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="fixed bottom-20 end-4 z-40 flex h-12 items-center gap-2 rounded-full bg-primary px-4 text-sm font-bold text-on-primary shadow-lg transition-colors hover:bg-muted sm:bottom-5"
        aria-label={t('open')}
        aria-expanded={open}
      >
        <Bot className="h-4 w-4" />
        <span className="hidden sm:inline">Humain</span>
      </button>

      {open && (
        <div
          className="fixed inset-x-0 bottom-0 z-50 h-[min(80vh,620px)] rounded-t-3xl border border-line bg-surface shadow-xl sm:inset-x-auto sm:bottom-20 sm:end-4 sm:w-[410px] sm:rounded-3xl"
          role="dialog"
          aria-modal="true"
          aria-label={t('title')}
        >
          <div className="flex items-center justify-between border-b border-rule px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-b from-brand-500 to-brand-600 text-on-primary">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-bold text-ink">{t('title')}</p>
                <p className="text-xs text-muted">
                  {isDemo ? t('localBadge') : t('liveBadge')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMessages([])}
                className="rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"
                aria-label={t('clear')}
                disabled={messages.length === 0}
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-muted transition-colors hover:bg-raised hover:text-ink"
                aria-label={t('close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            ref={scrollRef}
            className="h-[calc(100%-8.6rem)] space-y-3 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="rounded-xl bg-raised p-3 text-sm text-muted">
                  {t('greeting')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void ask(t(key))}
                      className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-muted transition-colors hover:bg-raised hover:text-ink"
                    >
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={
                  message.role === 'user'
                    ? 'ms-auto max-w-[85%] rounded-2xl rounded-ee-sm bg-gradient-to-b from-brand-500 to-brand-600 px-3 py-2 text-sm text-on-primary'
                    : 'me-auto max-w-[92%] whitespace-pre-line rounded-2xl rounded-es-sm bg-raised px-3 py-2 text-sm text-ink'
                }
              >
                {message.text}
              </div>
            ))}

            {sending && (
              <div className="me-auto w-fit rounded-2xl bg-raised px-3 py-2 text-sm text-muted">
                {t('thinking')}
              </div>
            )}
          </div>

          <form
            onSubmit={onSubmit}
            className="flex items-center gap-2 border-t border-rule p-3"
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={1000}
              placeholder={t('placeholder')}
              className="field min-w-0 flex-1"
              aria-label={t('placeholder')}
            />
            <Button
              type="submit"
              size="icon"
              disabled={sending || !input.trim()}
              aria-label={t('send')}
            >
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
