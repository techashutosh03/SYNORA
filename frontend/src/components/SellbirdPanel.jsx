import React, { useState, useEffect } from "react";
import {
  Send,
  Play,
  Square,
  ExternalLink,
  Loader2,
  Sparkles,
  RefreshCw,
  Copy,
  Check,
} from "lucide-react";
import {
  fetchSellbirdStatus,
  startSellbird,
  stopSellbird,
  draftSellbirdOutreach,
} from "../services/api";

export default function SellbirdPanel({ onNotify }) {
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [toggling, setToggling] = useState(false);

  const [company, setCompany] = useState("");
  const [offer, setOffer] = useState("");
  const [model, setModel] = useState("ddgw/claude-haiku-4-5");
  const [drafting, setDrafting] = useState(false);
  const [draftOutput, setDraftOutput] = useState("");
  const [copied, setCopied] = useState(false);

  const refreshStatus = async () => {
    setLoadingStatus(true);
    try {
      const s = await fetchSellbirdStatus();
      setStatus(s);
    } catch {
      // ignore
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    refreshStatus();
  }, []);

  const handleToggleServer = async () => {
    setToggling(true);
    try {
      if (status?.running) {
        const res = await stopSellbird();
        setStatus(res);
        onNotify?.("success", "Sellbird stopped.");
      } else {
        const res = await startSellbird();
        setStatus(res);
        if (res.running) onNotify?.("success", "Sellbird dashboard is online.");
        else onNotify?.("error", res.message || "Could not start Sellbird.");
      }
    } catch (err) {
      onNotify?.("error", err.message);
    } finally {
      setToggling(false);
    }
  };

  const handleDraft = async (e) => {
    e?.preventDefault();
    if (!company.trim() || !offer.trim() || drafting) return;
    setDrafting(true);
    setDraftOutput("");
    try {
      const res = await draftSellbirdOutreach({
        company: company.trim(),
        offer: offer.trim(),
        model,
      });
      if (res?.success) {
        setDraftOutput(res.draft || "");
      } else {
        onNotify?.("error", res?.error || "Drafting failed");
      }
    } catch (err) {
      onNotify?.("error", err.message);
    } finally {
      setDrafting(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(draftOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative flex-1 flex flex-col h-full bg-[#070605] text-[#F4EDE4] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/chat-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(7, 6, 5, 0.42) 0%, rgba(7, 6, 5, 0.84) 72%, rgba(7, 6, 5, 0.96) 100%)",
        }}
      />

      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* Sellbird Sidecar Control Card */}
          <div className="rounded-2xl bg-[#14100C]/88 backdrop-blur-md border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-[#D4963A]" />
                <h2 className="text-sm font-semibold">Sellbird Outreach Sidecar</h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                    status?.running
                      ? "bg-[#5FA876]/15 border-[#5FA876]/35 text-[#90CFA3]"
                      : "bg-[#1C1610] border-white/10 text-[#BFB3A2]"
                  }`}
                >
                  {status?.running
                    ? "Online (:5555)"
                    : status?.venv_ready
                      ? "Ready"
                      : "Installing..."}
                </span>
              </div>
              <p className="text-xs text-[#BFB3A2]">
                Local AGPL-3.0 outreach dashboard & fast OmniRoute email drafter.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={refreshStatus}
                disabled={loadingStatus}
                className="p-2 rounded-xl bg-[#0C0907] border border-white/10 text-[#BFB3A2] hover:text-[#F4EDE4]"
                title="Refresh status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
              </button>

              <button
                onClick={handleToggleServer}
                disabled={toggling || !status?.venv_ready}
                className="px-3.5 py-2 rounded-xl bg-[#D4963A] hover:bg-[#E5A94C] disabled:opacity-50 text-[#070605] font-semibold text-xs flex items-center gap-1.5"
              >
                {toggling ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : status?.running ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                <span>{status?.running ? "Stop Sidecar" : "Start Dashboard"}</span>
              </button>

              {status?.running && (
                <a
                  href={status.dashboard_url || status.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-xl bg-[#1C1610] border border-[#D4963A]/35 text-[#F3C87B] text-xs font-medium flex items-center gap-1.5 hover:bg-[#2A2118]"
                >
                  <span>Open</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>

          {/* Fast OmniRoute Outreach Drafter */}
          <div className="rounded-2xl bg-[#14100C]/88 backdrop-blur-md border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Sparkles className="w-4 h-4 text-[#D4963A]" />
                <span>Fast OmniRoute Outreach Drafter</span>
              </div>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="bg-[#0C0907] border border-white/10 text-[#F4EDE4] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#D4963A]"
              >
                <option value="ddgw/claude-haiku-4-5">Claude 4.5 Haiku</option>
                <option value="ddgw/gpt-5.4-mini">GPT-5.4 Mini</option>
                <option value="ddgw/gpt-5.6-luna">GPT-5.6 Luna</option>
                <option value="ddgw/mistral-small-2603">Mistral Small 4</option>
              </select>
            </div>

            <form onSubmit={handleDraft} className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Target company or prospect (e.g. Harbor Dental Studio)"
                className="bg-[#0C0907] border border-white/10 rounded-xl px-3 py-2 text-xs text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={offer}
                  onChange={(e) => setOffer(e.target.value)}
                  placeholder="What you offer (e.g. automated online booking)"
                  className="flex-1 bg-[#0C0907] border border-white/10 rounded-xl px-3 py-2 text-xs text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                />
                <button
                  type="submit"
                  disabled={drafting || !company.trim() || !offer.trim()}
                  className="px-4 py-2 rounded-xl bg-[#D4963A] hover:bg-[#E5A94C] disabled:opacity-50 text-[#070605] font-semibold text-xs flex items-center gap-1.5"
                >
                  {drafting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Draft</span>
                </button>
              </div>
            </form>

            {draftOutput && (
              <div className="relative p-4 rounded-xl bg-[#0C0907] border border-white/10 text-xs text-[#F4EDE4] whitespace-pre-wrap leading-relaxed">
                <button
                  onClick={handleCopy}
                  className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#14100C] border border-white/10 text-[#BFB3A2] hover:text-[#F4EDE4]"
                  title="Copy draft"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#5FA876]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                {draftOutput}
              </div>
            )}
          </div>

          {/* Sellbird Dashboard Launcher when Online */}
          {status?.running && (
            <div className="rounded-2xl border border-[#D4963A]/20 bg-[#0C0907] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-sm font-medium text-[#F5EFE6]">Sellbird Dashboard Ready</h3>
                <p className="text-xs text-[#9C8D7B] max-w-xl">
                  Sellbird blocks embedded iframes (X-Frame-Options: DENY) for token security.
                  Launch the authenticated dashboard in a dedicated tab using the one-click unlock
                  URL.
                </p>
              </div>
              <a
                href={status.dashboard_url || status.url}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 px-4 py-2.5 rounded-xl bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <span>Open Sellbird Dashboard</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
