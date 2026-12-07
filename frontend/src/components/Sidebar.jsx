import React, { useState } from "react";
import { Plus, MessageSquare, Search, Cpu, Pencil, Trash2, Check, X } from "lucide-react";

export default function Sidebar({
  conversations = [],
  currentSessionId,
  onSelectSession,
  onNewChat,
  onRenameSession,
  onDeleteSession,
  onClearHistory,
  isOpen,
  latestMetrics,
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const convList = Array.isArray(conversations) ? conversations : [];

  const filtered = convList.filter((conv) => {
    if (!conv) return false;
    const title = conv.title || conv.preview || conv.session_id || conv.user_prompt || "";
    return String(title).toLowerCase().includes(searchTerm.toLowerCase());
  });

  const rssMb =
    latestMetrics?.latest_rss_mb || latestMetrics?.system_resources?.process_memory_rss_mb || null;

  return (
    <aside
      className={`h-full min-h-0 fixed lg:static inset-y-0 left-0 z-40 w-68 bg-[#0C0907] border-r border-white/10 flex flex-col shrink-0 transition-transform duration-300 ease-in-out ${
        isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
      }`}
    >
      {/* New Chat Button */}
      <div className="shrink-0 p-3 border-b border-white/10">
        <button
          onClick={onNewChat}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] font-semibold text-sm active:scale-[0.98] transition-all"
          id="btn-new-chat"
        >
          <Plus className="w-4 h-4" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="shrink-0 px-3 pt-3 pb-1">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#857969]" />
          <input
            type="text"
            placeholder="Search conversations..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#14100C] border border-white/10 text-xs text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]/50"
          />
        </div>
      </div>

      {/* Section Header & Clear All */}
      {convList.length > 0 && (
        <div className="shrink-0 px-3 pt-2 pb-1 flex items-center justify-between text-[11px] text-[#857969]">
          <span className="font-medium tracking-wide">Chat History</span>
          {onClearHistory &&
            (confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmClear(false);
                    onClearHistory();
                  }}
                  className="text-rose-400 hover:text-rose-300 font-medium"
                >
                  Confirm
                </button>
                <span>/</span>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="hover:text-[#F4EDE4]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="hover:text-rose-400 transition-colors"
                title="Clear all chat history"
              >
                Clear all
              </button>
            ))}
        </div>
      )}

      {/* Conversation List */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-1">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-[#857969] text-xs">
            {searchTerm ? "No matching conversations" : "No conversations yet."}
          </div>
        ) : (
          filtered.map((conv) => {
            if (!conv) return null;
            const isSelected = conv.session_id === currentSessionId;
            const isEditing = editingId === conv.session_id;
            const previewText =
              conv.title || conv.preview || conv.user_prompt || "Untitled Conversation";
            let dateStr = "Recent";
            const dateVal = conv.updated_at || conv.last_updated;
            if (dateVal) {
              try {
                dateStr = new Date(dateVal).toLocaleDateString([], {
                  month: "short",
                  day: "numeric",
                });
              } catch {
                dateStr = "Recent";
              }
            }

            if (isEditing) {
              return (
                <div
                  key={conv.session_id}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#1C1610] border border-[#D4963A]/45 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={draftTitle}
                    autoFocus
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && draftTitle.trim()) {
                        onRenameSession?.(conv.session_id, draftTitle.trim());
                        setEditingId(null);
                      } else if (e.key === "Escape") {
                        setEditingId(null);
                      }
                    }}
                    className="flex-1 min-w-0 bg-[#0C0907] border border-white/10 rounded px-2 py-1 text-xs text-[#F4EDE4] focus:outline-none focus:border-[#D4963A]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (draftTitle.trim()) {
                        onRenameSession?.(conv.session_id, draftTitle.trim());
                      }
                      setEditingId(null);
                    }}
                    className="p-1 text-[#D4963A] hover:text-[#F3C87B]"
                    title="Save title"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="p-1 text-[#857969] hover:text-[#F4EDE4]"
                    title="Cancel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={conv.session_id}
                onClick={() => onSelectSession(conv.session_id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectSession(conv.session_id);
                  }
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors group flex items-start gap-2.5 cursor-pointer ${
                  isSelected
                    ? "bg-[#1C1610] text-[#F4EDE4] border border-[#D4963A]/35"
                    : "text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-[#14100C] border border-transparent"
                }`}
              >
                <MessageSquare
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    isSelected ? "text-[#D4963A]" : "text-[#857969] group-hover:text-[#BFB3A2]"
                  }`}
                />

                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{previewText}</div>
                  <div className="flex items-center gap-2 mt-1 text-[10px] text-[#857969]">
                    <span>{dateStr}</span>
                    {conv.turn_count && (
                      <>
                        <span>•</span>
                        <span>{conv.turn_count} turns</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  {onRenameSession && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(conv.session_id);
                        setDraftTitle(previewText);
                      }}
                      className="p-1 rounded hover:bg-white/10 text-[#857969] hover:text-[#F4EDE4]"
                      title="Rename conversation"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  {onDeleteSession && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSession(conv.session_id);
                      }}
                      className="p-1 rounded hover:bg-rose-500/15 text-[#857969] hover:text-rose-400"
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Compact Footer */}
      {rssMb !== null && (
        <div className="shrink-0 px-3.5 py-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-[#857969]">
          <span className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#D4963A]" />
            Memory
          </span>
          <span className="font-mono text-[#BFB3A2]">{Math.round(rssMb)} MB</span>
        </div>
      )}
    </aside>
  );
}
