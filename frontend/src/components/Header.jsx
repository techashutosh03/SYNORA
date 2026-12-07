import React, { useState, useRef, useEffect } from "react";
import {
  Menu,
  Settings as SettingsIcon,
  Activity,
  Terminal,
  TerminalSquare,
  MessageSquare,
  User,
  LogOut,
  PanelLeft,
  Cpu,
} from "lucide-react";
import SynoraLogo from "./SynoraLogo";

export default function Header({
  sidebarOpen,
  setSidebarOpen,
  onOpenSettings,
  activityOpen,
  setActivityOpen,
  health,
  latestMetrics,
  currentView = "chat",
  setCurrentView,
  currentUser = null,
  onOpenAuth,
  onLogout,
}) {
  const isOmniRouteConnected = Boolean(
    health?.omniroute?.online || health?.omniroute?.status === "connected"
  );
  const isOllamaConnected = health?.ollama?.status === "connected";
  const isOnline = isOmniRouteConnected || isOllamaConnected;
  const rssMb =
    latestMetrics?.latest_rss_mb || latestMetrics?.system_resources?.process_memory_rss_mb || null;

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const statusDetail = isOmniRouteConnected
    ? `OmniRoute Online (${health?.omniroute?.models_count || 0} models)`
    : isOllamaConnected
      ? "Local Ollama Connected"
      : "Simulation / Offline Fallback";

  return (
    <header className="h-14 px-4 md:px-6 glass-header flex items-center justify-between z-30 shrink-0">
      {/* Left: Hamburger Menu & Brand */}
      <div className="flex items-center gap-3 relative" ref={menuRef}>
        <button
          onClick={() => setMenuOpen((prev) => !prev)}
          className={`p-2 rounded-lg transition-colors ${
            menuOpen
              ? "bg-[#1C1610] text-[#F3C87B] border border-[#D4963A]/35"
              : "text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-white/5 border border-transparent"
          }`}
          title="System Menu"
          id="btn-toggle-sidebar"
        >
          <Menu className="w-4 h-4" />
        </button>

        {menuOpen && (
          <div className="absolute left-0 top-full mt-2 w-60 rounded-xl bg-[#0C0907] border border-white/10 shadow-2xl p-2 space-y-1 z-50">
            {/* Connection Status */}
            <div
              className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#14100C] border border-white/10 text-xs text-[#F4EDE4]"
              title={statusDetail}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${isOnline ? "bg-[#5FA876]" : "bg-[#D4963A]"}`}
                />
                <span className="font-medium">{isOnline ? "Connected" : "Standby"}</span>
              </div>
              <span className="text-[10px] text-[#857969] truncate max-w-[110px]">
                {isOmniRouteConnected ? "OmniRoute" : isOllamaConnected ? "Ollama" : "Offline"}
              </span>
            </div>

            {/* Activity */}
            <button
              onClick={() => {
                setActivityOpen(!activityOpen);
                setMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                activityOpen
                  ? "bg-[#D4963A]/15 text-[#F3C87B] border border-[#D4963A]/35"
                  : "text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-[#14100C] border border-transparent"
              }`}
              id="btn-model-activity"
            >
              <span className="flex items-center gap-2">
                <Activity className="w-3.5 h-3.5 text-[#D4963A]" />
                <span>Activity</span>
              </span>
              {activityOpen && <span className="text-[10px] text-[#D4963A]">Open</span>}
            </button>

            {/* Settings */}
            <button
              onClick={() => {
                onOpenSettings?.();
                setMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-[#14100C] transition-colors"
              id="btn-settings"
            >
              <SettingsIcon className="w-3.5 h-3.5 text-[#D4963A]" />
              <span>Settings</span>
            </button>

            {/* Mobile Sidebar Toggle */}
            <button
              onClick={() => {
                setSidebarOpen(!sidebarOpen);
                setMenuOpen(false);
              }}
              className="lg:hidden w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-[#14100C] transition-colors"
            >
              <PanelLeft className="w-3.5 h-3.5 text-[#D4963A]" />
              <span>{sidebarOpen ? "Hide Chat History" : "Show Chat History"}</span>
            </button>

            {rssMb !== null && (
              <div className="mt-1 pt-2 border-t border-white/10 px-3 py-1.5 flex items-center justify-between text-[11px] text-[#857969]">
                <span className="flex items-center gap-2">
                  <Cpu className="w-3.5 h-3.5 text-[#D4963A]" />
                  <span>Memory</span>
                </span>
                <span className="font-mono text-[#BFB3A2]">{Math.round(rssMb)} MB</span>
              </div>
            )}
          </div>
        )}

        <SynoraLogo size="sm" showTagline={false} />
      </div>

      {/* Center: Clean Dual Mode Switcher */}
      <div className="flex items-center bg-[#14100C] border border-white/10 rounded-xl p-1">
        <button
          onClick={() => setCurrentView?.("chat")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            currentView === "chat"
              ? "bg-[#D4963A] text-[#070605] font-semibold"
              : "text-[#BFB3A2] hover:text-[#F4EDE4]"
          }`}
          title="Multi-Model Chat"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Chat</span>
        </button>
        <button
          onClick={() => setCurrentView?.("claw")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            currentView === "claw"
              ? "bg-[#D4963A] text-[#070605] font-semibold"
              : "text-[#BFB3A2] hover:text-[#F4EDE4]"
          }`}
          title="Claw Code Autonomous Workspace"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Claw Studio</span>
        </button>
        <button
          onClick={() => setCurrentView?.("cli")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            currentView === "cli"
              ? "bg-[#D4963A] text-[#070605] font-semibold"
              : "text-[#BFB3A2] hover:text-[#F4EDE4]"
          }`}
          title="Secure GitHub Repo CLI Workspace"
        >
          <TerminalSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">CLI</span>
        </button>
      </div>

      {/* Right: Auth / Account */}
      <div className="flex items-center gap-2">
        {currentUser ? (
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-[#14100C] border border-white/10 text-[#BFB3A2] hover:text-[#F4EDE4]"
            title={`Signed in as ${currentUser.email} — Click to sign out`}
          >
            <LogOut className="w-3.5 h-3.5 text-[#D4963A]" />
            <span className="hidden md:inline max-w-[110px] truncate">
              {currentUser.display_name || currentUser.email}
            </span>
          </button>
        ) : (
          <button
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605]"
            id="btn-sign-in"
          >
            <User className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign In</span>
          </button>
        )}
      </div>
    </header>
  );
}
