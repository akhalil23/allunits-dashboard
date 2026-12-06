import { useState, useCallback } from 'react';
import { answer, type AdvisorView } from '@/lib/healthcare/advisor/engine';

export interface HCChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  topic?: string;
  timestamp: Date;
}

/**
 * Healthcare demonstration Advisor (local). It makes no network or backend call: each answer is computed in the
 * browser from the offline demonstration dataset by a deterministic engine. The live AI Advisor is deferred.
 */
export function useHealthcareAdvisor() {
  const [messages, setMessages] = useState<HCChatMessage[]>([]);
  const isLoading = false;

  const sendMessage = useCallback((userText: string, view: AdvisorView) => {
    const now = new Date(); const a = answer(userText, view);
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: 'user', content: userText, timestamp: now },
      { id: crypto.randomUUID(), role: 'assistant', content: a.text, topic: a.topic, timestamp: now },
    ]);
  }, []);

  const clearMessages = useCallback(() => setMessages([]), []);
  return { messages, isLoading, sendMessage, clearMessages };
}
