import React from "react";
import {
  Menu,
  Settings as SettingsIcon,
  Activity,
  Terminal,
  TerminalSquare,
  MessageSquare,
  Send,
  User,
  LogOut,
} from "lucide-react";
import SynoraLogo from "./SynoraLogo";

export default function Header({
  sidebarOpen,
  setSidebarOpen,
  onOpenSettings,
  activityOpen,
  setActivityOpen,
  health,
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

  return (
    <header className="h-14 px-4 md:px-6 glass-header flex items-center justify-between z-30 shrink-0">
      {/* Left: Sidebar Toggle & Brand */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-2 rounded-lg text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-white/5 transition-colors"
          title="Toggle Sidebar"
          id="btn-toggle-sidebar"
        >
          <Menu className="w-4 h-4" />
        </button>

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
        <button
          onClick={() => setCurrentView?.("sellbird")}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
            currentView === "sellbird"
              ? "bg-[#D4963A] text-[#070605] font-semibold"
              : "text-[#BFB3A2] hover:text-[#F4EDE4]"
          }`}
          title="Sellbird Outreach Sidecar"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sellbird</span>
        </button>
      </div>

      {/* Right: Compact Status, Activity, Settings */}
      <div className="flex items-center gap-2">
        <div
          className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#14100C] border border-white/10 text-[11px] text-[#BFB3A2]"
          title={
            isOmniRouteConnected
              ? `OmniRoute Online (${health?.omniroute?.models_count || 0} models)`
              : isOllamaConnected
                ? "Local Ollama Connected"
                : "Simulation / Offline Fallback"
          }
        >
          <span className={`h-2 w-2 rounded-full ${isOnline ? "bg-[#5FA876]" : "bg-[#D4963A]"}`} />
          <span>{isOnline ? "Connected" : "Standby"}</span>
        </div>

        <button
          onClick={() => setActivityOpen(!activityOpen)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
            activityOpen
              ? "bg-[#D4963A]/15 border-[#D4963A]/45 text-[#F3C87B]"
              : "bg-[#14100C] border-white/10 text-[#BFB3A2] hover:text-[#F4EDE4] hover:border-white/20"
          }`}
          title="Model Activity"
          id="btn-model-activity"
        >
          <Activity className="w-3.5 h-3.5 text-[#D4963A]" />
          <span className="hidden sm:inline">Activity</span>
        </button>

        <button
          onClick={onOpenSettings}
          className="p-2 rounded-lg text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-white/5 transition-colors border border-transparent hover:border-white/10"
          title="Settings"
          id="btn-settings"
        >
          <SettingsIcon className="w-4 h-4" />
        </button>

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
