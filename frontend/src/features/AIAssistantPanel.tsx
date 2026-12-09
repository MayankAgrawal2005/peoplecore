'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { notifyError, notifySuccess } from '@/lib/notify';
import { Bot, Check, Send, Sparkles, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  isMockMode?: boolean;
  citations?: Array<{ title: string; score: number }>;
}

interface AgentProposal {
  approvalId: string | null;
  state: string;
  message: string;
  requires_confirmation: boolean;
  proposed_action?: {
    leave_code: string;
    start_date: string;
    end_date: string;
    days_count: number;
  };
}

export function AIAssistantPanel() {
  const [query, setQuery] = useState('');
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [agentPrompt, setAgentPrompt] = useState('');
  const [proposal, setProposal] = useState<AgentProposal | null>(null);

  const chatMutation = useMutation({
    mutationFn: (message: string) =>
      apiRequest<{
        conversationId: string;
        message: { id: string; content: string; isMockMode: boolean };
        citations: Array<{ title: string; score: number }>;
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ conversationId, message }),
      }),
    onSuccess: (res, sentText) => {
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: sentText },
        {
          id: res.message.id,
          role: 'assistant',
          content: res.message.content,
          isMockMode: res.message.isMockMode,
          citations: res.citations,
        },
      ]);
      setQuery('');
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'AI request failed'),
  });

  const proposeMutation = useMutation({
    mutationFn: (message: string) =>
      apiRequest<AgentProposal>('/ai/agent/leave/propose', {
        method: 'POST',
        body: JSON.stringify({ message }),
      }),
    onSuccess: (res) => {
      setProposal(res);
      setAgentPrompt('');
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Agent proposal failed'),
  });

  const confirmMutation = useMutation({
    mutationFn: (confirm: boolean) =>
      apiRequest('/ai/agent/leave/confirm', {
        method: 'POST',
        body: JSON.stringify({ approvalId: proposal?.approvalId, confirm }),
      }),
    onSuccess: (_, confirmed) => {
      notifySuccess(confirmed ? 'Leave request submitted for approval!' : 'Proposal cancelled.');
      setProposal(null);
    },
    onError: (err) => notifyError(err instanceof ApiError ? err.message : 'Confirmation failed'),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* HR Policy Q&A Assistant */}
      <div className="rounded-2xl border bg-[var(--bg-surface)] flex flex-col h-[520px]">
        <div className="border-b px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <h3 className="font-semibold">PeopleCore HR Assistant</h3>
          </div>
          <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            AI Demo / Mock Mode
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <p className="text-sm text-[var(--text-secondary)]">
              Ask about company leave policies, attendance rules, or onboarding steps. Responses are
              grounded in authorized policy documents.
            </p>
          )}
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-3.5 text-sm ${
                m.role === 'user'
                  ? 'ml-8 bg-teal-700 text-white'
                  : 'mr-8 border bg-[var(--bg-muted)]/60'
              }`}
            >
              <p>{m.content}</p>
              {m.citations && m.citations.length > 0 && (
                <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                  Sources: {m.citations.map((c) => c.title).join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim()) chatMutation.mutate(query);
          }}
          className="border-t p-3 flex gap-2"
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask an HR policy question..."
            className="flex-1 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={chatMutation.isPending}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      {/* Stateful Leave Assistance Agent */}
      <div className="rounded-2xl border bg-[var(--bg-surface)] p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-teal-700 dark:text-teal-400" />
          <h3 className="font-semibold">Leave Assistance Agent</h3>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          Describe your leave request in natural language (e.g., &ldquo;Help me apply for casual
          leave next Monday and Tuesday&rdquo;). Nothing is submitted without your explicit confirmation.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (agentPrompt.trim()) proposeMutation.mutate(agentPrompt);
          }}
          className="flex gap-2"
        >
          <input
            value={agentPrompt}
            onChange={(e) => setAgentPrompt(e.target.value)}
            placeholder="e.g., Casual leave next Monday and Tuesday"
            className="flex-1 rounded-xl border bg-[var(--bg-canvas)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={proposeMutation.isPending}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            Propose
          </button>
        </form>

        {proposal && (
          <div className="rounded-xl border bg-[var(--bg-muted)]/60 p-4 space-y-3 text-sm">
            <p className="font-semibold">Agent State: {proposal.state}</p>
            <p>{proposal.message}</p>
            {proposal.proposed_action && (
              <div className="rounded-lg border bg-[var(--bg-surface)] p-3 text-xs space-y-1">
                <p>Leave Code: {proposal.proposed_action.leave_code}</p>
                <p>
                  Dates: {proposal.proposed_action.start_date} to {proposal.proposed_action.end_date} (
                  {proposal.proposed_action.days_count} day(s))
                </p>
              </div>
            )}
            {proposal.requires_confirmation && proposal.approvalId && (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm & Submit
                </button>
                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
