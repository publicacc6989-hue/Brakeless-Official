import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Send } from 'lucide-react';
import {
  MP_CHAT_MAX_LENGTH,
  MultiplayerChatMessage,
  MultiplayerRoomSummary,
} from '../game/multiplayerTypes';

interface MultiplayerChatHudProps {
  room: MultiplayerRoomSummary;
  messages: MultiplayerChatMessage[];
  offsetBelowDevFps?: boolean;
  onSendMessage: (text: string) => void;
}

export const MultiplayerChatHud: React.FC<MultiplayerChatHudProps> = ({
  room,
  messages,
  offsetBelowDevFps = false,
  onSendMessage,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const visibleMessages = messages.slice(-4);

  useEffect(() => {
    if (!collapsed && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, collapsed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (!isTyping && e.code === 'KeyT' && !e.repeat) {
        e.preventDefault();
        setCollapsed(false);
        window.setTimeout(() => {
          inputRef.current?.focus();
        }, 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) {
      inputRef.current?.blur();
      return;
    }
    onSendMessage(cleaned);
    setDraft('');
    inputRef.current?.blur();
  };

  return (
    <div
      data-testid="multiplayer-chat-hud"
      data-no-fullscreen-trigger="true"
      onPointerDown={(e) => e.stopPropagation()}
      className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(270px,46vw)] pointer-events-auto select-none ${
        offsetBelowDevFps ? 'top-7' : 'top-2'
      }`}
    >
      <div className="bg-stone-950/72 backdrop-blur-sm border border-stone-800/90 rounded-lg shadow-lg overflow-hidden">
        {/* Compact 1-line Header */}
        <div className="flex items-center justify-between gap-1.5 px-2 py-1 border-b border-stone-800/70">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            <span className="text-[10px] font-semibold text-stone-200 truncate">
              {room.name}
            </span>
            <span className="text-[9px] font-mono-num text-amber-300 shrink-0">
              {room.playerCount}/{room.maxPlayers}
            </span>
          </div>
          <button
            type="button"
            aria-label={collapsed ? 'Expand room chat' : 'Collapse room chat'}
            onClick={(e) => {
              e.currentTarget.blur();
              setCollapsed((prev) => !prev);
            }}
            className="text-stone-400 hover:text-stone-100 p-0.5 cursor-pointer shrink-0"
          >
            {collapsed ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronUp className="w-3 h-3" />
            )}
          </button>
        </div>

        {!collapsed && (
          <>
            {/* Compact Scrollable Recent Messages */}
            <div
              ref={listRef}
              className="px-2 py-1 max-h-[54px] overflow-y-auto space-y-0.5 text-[10px] leading-tight"
            >
              {visibleMessages.length === 0 ? (
                <div className="text-stone-500 italic">Press T to chat…</div>
              ) : (
                visibleMessages.map((msg) => (
                  <div key={msg.id} className="break-words">
                    {msg.system ? (
                      <span className="text-amber-300/90">{msg.text}</span>
                    ) : (
                      <>
                        <span className="font-semibold text-sky-300">{msg.senderName}: </span>
                        <span className="text-stone-100">{msg.text}</span>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Tiny Single-Line Input */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-1 px-1.5 py-1 border-t border-stone-800/70 bg-stone-900/50"
            >
              <input
                ref={inputRef}
                type="text"
                maxLength={MP_CHAT_MAX_LENGTH}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') {
                    setDraft('');
                    e.currentTarget.blur();
                  }
                }}
                onKeyUp={(e) => e.stopPropagation()}
                placeholder="Chat (T)…"
                aria-label="Multiplayer room chat message"
                className="flex-1 min-w-0 bg-transparent text-[10px] text-stone-100 placeholder:text-stone-500 focus:outline-none px-1"
              />
              <button
                type="submit"
                aria-label="Send chat message"
                className="p-1 text-amber-400 hover:text-amber-300 cursor-pointer shrink-0"
              >
                <Send className="w-3 h-3" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
