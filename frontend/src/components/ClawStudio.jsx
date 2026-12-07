import React, { useState, useEffect, useRef } from "react";
import {
  Terminal,
  Play,
  Square,
  Folder,
  GitBranch,
  Shield,
  Stethoscope,
  CheckCircle2,
  AlertTriangle,
  FileCode,
  Sparkles,
  Copy,
  RefreshCw,
  Layers,
  Cpu,
  FileText,
  CornerDownLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Code2,
  Trash2,
  Check,
  Search,
  Zap,
  HelpCircle,
  Clock,
  ArrowRight,
} from "lucide-react";
import {
  streamAgentTask,
  executeSlashCommand,
  fetchClawStatus,
  fetchClawDoctor,
  fetchClawDiff,
  setClawWorkspace,
  updateClawPermissions,
  executeDirectTool,
  fetchCustomModels,
} from "../services/api";

/**
 * Safely stringify any value to prevent React child rendering errors
 */
function safeString(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val, null, 2);
  } catch (e) {
    return String(val);
  }
}

export default function ClawStudio({ health, settings }) {
  const [workspacePath, setWorkspacePath] = useState(".");
  const [workspaceInfo, setWorkspaceInfo] = useState(null);
  const [gitStatus, setGitStatus] = useState("");
  const [memoryFiles, setMemoryFiles] = useState([]);
  const [permissionMode, setPermissionMode] = useState("autonomous");
  const [selectedModel, setSelectedModel] = useState("ddgw/claude-haiku-4-5");
  const [customModels, setCustomModels] = useState([]);

  useEffect(() => {
    const loadCustom = () => {
      fetchCustomModels()
        .then((res) => {
          if (Array.isArray(res?.models)) setCustomModels(res.models);
        })
        .catch(() => {});
    };
    loadCustom();
    window.addEventListener("synora:models-updated", loadCustom);
    return () => window.removeEventListener("synora:models-updated", loadCustom);
  }, []);

  const [prompt, setPrompt] = useState("");
  const [isExecuting, setIsExecuting] = useState(false);
  const [streamEvents, setStreamEvents] = useState([]);
  const [activeTab, setActiveTab] = useState("stream"); // 'stream' | 'diff' | 'memory' | 'direct'

  const [gitDiff, setGitDiff] = useState("");
  const [diffLoading, setDiffLoading] = useState(false);

  const [directCommand, setDirectCommand] = useState("");
  const [directOutput, setDirectOutput] = useState("");
  const [directLoading, setDirectLoading] = useState(false);

  const [doctorReport, setDoctorReport] = useState(null);
  const [doctorLoading, setDoctorLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const scrollContainerRef = useRef(null);
  const textareaRef = useRef(null);
  const abortControllerRef = useRef(null);

  const loadWorkspaceStatus = async () => {
    try {
      const data = await fetchClawStatus();
      if (data) {
        setWorkspaceInfo(data);
        setWorkspacePath(data.workspace_root || ".");
        setGitStatus(safeString(data.git_status || "Clean"));
        setMemoryFiles(Array.isArray(data.memory_files) ? data.memory_files : []);
        setPermissionMode(data.permission_mode || "autonomous");
      }
    } catch (err) {
      console.warn("Could not load workspace status:", err);
    }
  };

  useEffect(() => {
    loadWorkspaceStatus();
    return () => {
      // Abort any pending stream on unmount
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [streamEvents]);

  const handleSetWorkspace = async () => {
    if (!workspacePath.trim()) return;
    try {
      await setClawWorkspace(workspacePath.trim());
      await loadWorkspaceStatus();
    } catch (err) {
      alert(`Failed to set workspace: ${err.message}`);
    }
  };

  const handleModeChange = async (newMode) => {
    try {
      await updateClawPermissions(newMode);
      setPermissionMode(newMode);
    } catch (err) {
      console.error("Failed to change permission mode:", err);
    }
  };

  const handleRunDoctor = async () => {
    setDoctorLoading(true);
    try {
      const res = await fetchClawDoctor();
      const outputText = safeString(res?.output || "Doctor preflight finished.");
      setDoctorReport(outputText);
      setActiveTab("stream");
      setStreamEvents((prev) => [
        ...prev,
        {
          id: Date.now(),
          type: "tool_result",
          tool: "/doctor",
          output: outputText,
          success: Boolean(res?.success),
          duration_ms: 120,
        },
      ]);
    } catch (err) {
      alert(`Doctor preflight failed: ${err.message}`);
    } finally {
      setDoctorLoading(false);
    }
  };

  const handleLoadDiff = async () => {
    setDiffLoading(true);
    setActiveTab("diff");
    try {
      const res = await fetchClawDiff();
      setGitDiff(
        safeString(
          res?.output || res?.error || "No uncommitted diffs found. Working tree is clean."
        )
      );
    } catch (err) {
      setGitDiff(`Error fetching diff: ${err.message}`);
    } finally {
      setDiffLoading(false);
    }
  };

  // Internal executor for slash commands
  const runSlashCommandInternal = async (cmd) => {
    setIsExecuting(true);
    setStreamEvents((prev) => [...prev, { id: Date.now(), type: "user_command", content: cmd }]);

    try {
      const res = await executeSlashCommand({ command: cmd, workspaceRoot: workspacePath });
      setStreamEvents((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          type: "tool_result",
          tool: cmd,
          output: safeString(res?.output || "Done."),
          success: Boolean(res?.success),
          duration_ms: 80,
        },
      ]);
      await loadWorkspaceStatus();
    } catch (err) {
      setStreamEvents((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          type: "error",
          output: `Command failed: ${err?.message || safeString(err)}`,
        },
      ]);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleRunSlash = (cmd) => {
    if (isExecuting) return;
    runSlashCommandInternal(cmd);
  };

  const handleExecuteTask = async (taskText) => {
    const textToRun = (taskText || prompt).trim();
    if (!textToRun || isExecuting) return;

    setPrompt("");

    // If starts with /, dispatch slash command cleanly
    if (textToRun.startsWith("/")) {
      await runSlashCommandInternal(textToRun);
      return;
    }

    setIsExecuting(true);
    setStreamEvents((prev) => [...prev, { id: Date.now(), type: "user_task", content: textToRun }]);

    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    try {
      await streamAgentTask({
        task: textToRun,
        modelId: selectedModel || "auto",
        workspaceRoot: workspacePath,
        signal: abortController.signal,
        onStart: (d) => {
          setStreamEvents((prev) => [
            ...prev,
            {
              id: Date.now(),
              type: "start",
              model: safeString(d?.model || selectedModel || "auto"),
            },
          ]);
        },
        onThought: (d) => {
          setStreamEvents((prev) => [
            ...prev,
            { id: Date.now(), type: "thought", content: safeString(d?.content) },
          ]);
        },
        onToolStart: (d) => {
          setStreamEvents((prev) => [
            ...prev,
            {
              id: Date.now(),
              type: "tool_start",
              tool: safeString(d?.tool),
              arguments: d?.arguments,
            },
          ]);
        },
        onToolResult: (d) => {
          setStreamEvents((prev) => [
            ...prev,
            {
              id: Date.now(),
              type: "tool_result",
              tool: safeString(d?.tool),
              output: safeString(d?.output),
              success: Boolean(d?.success),
              duration_ms: typeof d?.duration_ms === "number" ? d.duration_ms : 0,
            },
          ]);
        },
        onComplete: (d) => {
          setStreamEvents((prev) => [
            ...prev,
            {
              id: Date.now(),
              type: "complete",
              final_response: safeString(d?.final_response),
              total_time_ms: typeof d?.total_time_ms === "number" ? d.total_time_ms : 0,
            },
          ]);
          setIsExecuting(false);
          loadWorkspaceStatus();
        },
        onError: (d) => {
          const errMsg = d?.message ? safeString(d.message) : safeString(d);
          setStreamEvents((prev) => [...prev, { id: Date.now(), type: "error", output: errMsg }]);
          setIsExecuting(false);
        },
      });
    } catch (err) {
      if (err.name === "AbortError") {
        setStreamEvents((prev) => [
          ...prev,
          { id: Date.now(), type: "error", output: "Task execution stopped by user." },
        ]);
      } else {
        setStreamEvents((prev) => [
          ...prev,
          { id: Date.now(), type: "error", output: err?.message || safeString(err) },
        ]);
      }
      setIsExecuting(false);
    } finally {
      abortControllerRef.current = null;
    }
  };

  const handleStopExecution = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setIsExecuting(false);
  };

  const handleRunDirect = async () => {
    if (!directCommand.trim() || directLoading) return;
    setDirectLoading(true);
    try {
      const res = await executeDirectTool("bash", { command: directCommand.trim() });
      setDirectOutput(safeString(res?.output || res?.error || "Command executed cleanly."));
    } catch (err) {
      setDirectOutput(`Execution failed: ${err.message}`);
    } finally {
      setDirectLoading(false);
    }
  };

  const handleClearStream = () => {
    setStreamEvents([]);
  };

  const handleCopyText = (id, text) => {
    navigator.clipboard.writeText(safeString(text));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const gitBranchDisplay = String(gitStatus || "").split("\n")[0] || "Clean";

  return (
    <div className="relative flex-1 flex flex-col h-full bg-[#070605] text-[#F4EDE4] overflow-hidden">
      {/* Cosmic Background Artwork Layer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/chat-bg.jpg')" }}
      />
      {/* Balanced Obsidian Vignette for Readability */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 48%, rgba(7, 6, 5, 0.42) 0%, rgba(7, 6, 5, 0.80) 70%, rgba(7, 6, 5, 0.95) 100%)",
        }}
      />

      {/* 1. WORKSPACE & ENVIRONMENT TOP BAR */}
      <div className="relative z-10 px-4 py-2.5 bg-[#0C0907]/90 backdrop-blur-md border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
        {/* Workspace Path Input */}
        <div className="flex items-center gap-2 flex-1 min-w-[260px]">
          <Folder className="w-4 h-4 text-[#D4963A] shrink-0" />
          <input
            type="text"
            value={workspacePath}
            onChange={(e) => setWorkspacePath(e.target.value)}
            className="flex-1 bg-[#14100C] border border-white/10 rounded-lg px-2.5 py-1 text-[#F4EDE4] font-mono text-xs focus:outline-none focus:border-[#D4963A] transition-colors"
            placeholder="/path/to/project"
            aria-label="Workspace path"
          />
          <button
            onClick={handleSetWorkspace}
            className="px-3 py-1 bg-[#1C1610] hover:bg-[#2A2118] text-[#F3C87B] border border-[#D4963A]/35 rounded-lg font-medium transition-colors"
          >
            Set
          </button>
        </div>

        {/* Status & Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-[#14100C] border border-white/10 rounded-lg font-mono text-[11px] text-[#BFB3A2]">
            <GitBranch className="w-3.5 h-3.5 text-[#D4963A]" />
            <span className="truncate max-w-[140px]">{gitBranchDisplay}</span>
          </div>

          <div className="flex items-center gap-1 bg-[#14100C] border border-white/10 rounded-lg p-0.5">
            <button
              onClick={() => handleModeChange("autonomous")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                permissionMode === "autonomous"
                  ? "bg-[#5FA876]/20 text-[#90CFA3] border border-[#5FA876]/40"
                  : "text-[#857969] hover:text-[#F4EDE4]"
              }`}
              title="Auto-approve non-destructive tools"
            >
              Autonomous
            </button>
            <button
              onClick={() => handleModeChange("ask")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                permissionMode === "ask"
                  ? "bg-[#D4963A]/20 text-[#F3C87B] border border-[#D4963A]/45"
                  : "text-[#857969] hover:text-[#F4EDE4]"
              }`}
              title="Ask confirmation before executing writes or shell commands"
            >
              Ask
            </button>
            <button
              onClick={() => handleModeChange("read_only")}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                permissionMode === "read_only"
                  ? "bg-[#C95B5B]/20 text-[#E58A8A] border border-[#C95B5B]/40"
                  : "text-[#857969] hover:text-[#F4EDE4]"
              }`}
              title="Reject all write and bash execution operations"
            >
              Read-Only
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-[#14100C] border border-white/10 rounded-lg px-2 py-1">
            <Cpu className="w-3.5 h-3.5 text-[#D4963A] shrink-0" />
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="bg-transparent text-[11px] font-mono text-[#F4EDE4] outline-none cursor-pointer max-w-[190px]"
              title="Select Model"
            >
              <optgroup
                label="OmniRoute Free (Verified)"
                className="bg-[#14100C] text-[#D4963A] font-semibold"
              >
                <option value="ddgw/claude-haiku-4-5" className="bg-[#14100C] text-[#F4EDE4]">
                  Claude 4.5 Haiku
                </option>
                <option value="ddgw/gpt-5.4-mini" className="bg-[#14100C] text-[#F4EDE4]">
                  GPT-5.4 Mini
                </option>
                <option value="ddgw/gpt-5.6-luna" className="bg-[#14100C] text-[#F4EDE4]">
                  GPT-5.6 Luna
                </option>
                <option value="ddgw/mistral-small-2603" className="bg-[#14100C] text-[#F4EDE4]">
                  Mistral Small 4
                </option>
                <option value="ddgw/tinfoil/gpt-oss-120b" className="bg-[#14100C] text-[#F4EDE4]">
                  GPT-OSS 120B
                </option>
                <option value="ddgw/tinfoil/gemma4-31b" className="bg-[#14100C] text-[#F4EDE4]">
                  Gemma 4 31B
                </option>
              </optgroup>
              {customModels.length > 0 && (
                <optgroup
                  label="Custom Added APIs"
                  className="bg-[#14100C] text-[#D4963A] font-semibold"
                >
                  {customModels.map((cm) => (
                    <option
                      key={cm.model_id}
                      value={cm.model_id}
                      className="bg-[#14100C] text-[#F4EDE4]"
                    >
                      {cm.display_name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Apinex Cloud" className="bg-[#14100C] text-[#D4963A] font-semibold">
                <option value="free/muse-spark-1.3" className="bg-[#14100C] text-[#F4EDE4]">
                  Muse Spark 1.3
                </option>
                <option value="free/gemini-4-hydrogen" className="bg-[#14100C] text-[#F4EDE4]">
                  Gemini 4 Hydrogen
                </option>
                <option value="free/gemini-3.8-flash" className="bg-[#14100C] text-[#F4EDE4]">
                  Gemini 3.8 Flash
                </option>
                <option value="free/qwen-3.8-max" className="bg-[#14100C] text-[#F4EDE4]">
                  Qwen 3.8 MAX
                </option>
                <option value="free/deepseek-v4-pro-0813" className="bg-[#14100C] text-[#F4EDE4]">
                  DeepSeek V4 Pro
                </option>
                <option value="free/glm-5.3" className="bg-[#14100C] text-[#F4EDE4]">
                  GLM 5.3
                </option>
                <option value="free/glm-5.3-flash" className="bg-[#14100C] text-[#F4EDE4]">
                  GLM-5.3 Flash
                </option>
                <option value="free/deepseek-v4.1-flash" className="bg-[#14100C] text-[#F4EDE4]">
                  DeepSeek V4.1 Flash 1017
                </option>
                <option value="free/deepseek-v4-flash-0731" className="bg-[#14100C] text-[#F4EDE4]">
                  DeepSeek V4 Flash
                </option>
              </optgroup>
              <optgroup label="Local Ollama" className="bg-[#14100C] text-[#90CFA3] font-semibold">
                <option value="qwen2.5-coder:7b" className="bg-[#14100C] text-[#F4EDE4]">
                  Qwen 2.5 Coder 7B
                </option>
                <option value="deepseek-r1:7b" className="bg-[#14100C] text-[#F4EDE4]">
                  DeepSeek R1 7B
                </option>
                <option value="llama3.1:8b" className="bg-[#14100C] text-[#F4EDE4]">
                  Llama 3.1 8B
                </option>
              </optgroup>
            </select>
          </div>

          <button
            onClick={handleRunDoctor}
            disabled={doctorLoading}
            className="flex items-center gap-1.5 px-2.5 py-1 bg-[#14100C] hover:bg-[#1C1610] text-[#F3C87B] border border-[#D4963A]/35 rounded-lg font-medium transition-colors"
            title="Run preflight diagnostic check"
          >
            <Stethoscope className={`w-3.5 h-3.5 ${doctorLoading ? "animate-spin" : ""}`} />
            <span>Doctor</span>
          </button>
        </div>
      </div>

      {/* 2. SLASH COMMANDS & VIEW TABS */}
      <div className="relative z-10 px-4 py-2 bg-[#0C0907]/75 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-2 overflow-x-auto text-xs shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
          {["/doctor", "/review", "/diff", "/commit", "/init", "/tools", "/help"].map((cmd) => (
            <button
              key={cmd}
              onClick={() => handleRunSlash(cmd)}
              disabled={isExecuting}
              className="px-2.5 py-1 bg-[#14100C] hover:bg-[#1C1610] text-[#BFB3A2] hover:text-[#F3C87B] border border-white/10 hover:border-[#D4963A]/35 rounded-md font-mono text-[11px] transition-colors whitespace-nowrap disabled:opacity-50"
            >
              {cmd}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setActiveTab("stream")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              activeTab === "stream"
                ? "bg-[#D4963A] text-[#070605] font-semibold"
                : "text-[#BFB3A2] hover:text-[#F4EDE4]"
            }`}
          >
            Stream {streamEvents.length > 0 && `(${streamEvents.length})`}
          </button>
          <button
            onClick={handleLoadDiff}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              activeTab === "diff"
                ? "bg-[#D4963A] text-[#070605] font-semibold"
                : "text-[#BFB3A2] hover:text-[#F4EDE4]"
            }`}
          >
            Git Diff
          </button>
          <button
            onClick={() => setActiveTab("memory")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              activeTab === "memory"
                ? "bg-[#D4963A] text-[#070605] font-semibold"
                : "text-[#BFB3A2] hover:text-[#F4EDE4]"
            }`}
          >
            Guidelines ({memoryFiles.length})
          </button>
          <button
            onClick={() => setActiveTab("direct")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              activeTab === "direct"
                ? "bg-[#D4963A] text-[#070605] font-semibold"
                : "text-[#BFB3A2] hover:text-[#F4EDE4]"
            }`}
          >
            Terminal
          </button>
        </div>
      </div>

      {/* 3. MAIN WORKSPACE VIEWPORT */}
      <div
        ref={scrollContainerRef}
        className="relative z-10 flex-1 min-h-0 overflow-y-auto p-4 md:p-6 space-y-4"
      >
        {/* TAB 1: EXECUTION STREAM */}
        {activeTab === "stream" && (
          <div className="max-w-3xl mx-auto space-y-3">
            {streamEvents.length > 0 && (
              <div className="flex items-center justify-between pb-2 border-b border-white/10 text-xs text-[#BFB3A2]">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#F4EDE4]">Execution Trace</span>
                  {isExecuting && (
                    <span className="flex items-center gap-1.5 text-[#E5A94C]">
                      <span className="w-2 h-2 rounded-full bg-[#D4963A]" />
                      Running...
                    </span>
                  )}
                </div>
                <button
                  onClick={handleClearStream}
                  className="flex items-center gap-1 px-2 py-1 text-[#857969] hover:text-[#C95B5B] hover:bg-[#C95B5B]/10 rounded transition-colors"
                  title="Clear feed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            )}

            {streamEvents.length === 0 ? (
              /* CLEAN EMPTY STATE */
              <div className="py-10 space-y-8 animate-fade-in">
                <div className="text-center space-y-2.5">
                  <div className="inline-flex p-3 rounded-2xl bg-[#14100C]/85 border border-[#D4963A]/35 text-[#D4963A] mb-1">
                    <Terminal className="w-7 h-7" />
                  </div>
                  <h3 className="text-2xl font-bold text-[#F4EDE4] tracking-tight">
                    Claw Code Studio
                  </h3>
                  <p className="text-[#BFB3A2] text-sm max-w-md mx-auto leading-relaxed">
                    Autonomous coding agent for file edits, git workflows, and terminal
                    verification.
                  </p>
                </div>

                {/* 4 Clean Action Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl mx-auto">
                  <button
                    onClick={handleRunDoctor}
                    className="p-4 rounded-xl bg-[#14100C]/80 backdrop-blur-md hover:bg-[#1C1610]/90 border border-white/10 hover:border-[#D4963A]/45 text-left transition-all group flex flex-col justify-between space-y-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-[#F4EDE4] group-hover:text-[#F3C87B] text-xs transition-colors">
                        <Stethoscope className="w-4 h-4 text-[#D4963A]" />
                        <span>Run Diagnostics</span>
                      </div>
                      <p className="text-[#BFB3A2] text-xs mt-1 leading-relaxed">
                        Verify OmniRoute, Ollama, git status, and workspace dependencies.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#D4963A] font-medium group-hover:translate-x-1 transition-transform">
                      <span>Execute /doctor</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </button>

                  <button
                    onClick={() => handleRunSlash("/review")}
                    className="p-4 rounded-xl bg-[#14100C]/80 backdrop-blur-md hover:bg-[#1C1610]/90 border border-white/10 hover:border-[#D4963A]/45 text-left transition-all group flex flex-col justify-between space-y-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-[#F4EDE4] group-hover:text-[#F3C87B] text-xs transition-colors">
                        <Sparkles className="w-4 h-4 text-[#D4963A]" />
                        <span>Code Review</span>
                      </div>
                      <p className="text-[#BFB3A2] text-xs mt-1 leading-relaxed">
                        Audit uncommitted changes for logic bugs and security issues.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#D4963A] font-medium group-hover:translate-x-1 transition-transform">
                      <span>Execute /review</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </button>

                  <button
                    onClick={handleLoadDiff}
                    className="p-4 rounded-xl bg-[#14100C]/80 backdrop-blur-md hover:bg-[#1C1610]/90 border border-white/10 hover:border-[#D4963A]/45 text-left transition-all group flex flex-col justify-between space-y-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-[#F4EDE4] group-hover:text-[#F3C87B] text-xs transition-colors">
                        <GitBranch className="w-4 h-4 text-[#D4963A]" />
                        <span>Inspect Git Diff</span>
                      </div>
                      <p className="text-[#BFB3A2] text-xs mt-1 leading-relaxed">
                        View modified files and line-by-line changes before committing.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#D4963A] font-medium group-hover:translate-x-1 transition-transform">
                      <span>View Diff</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </button>

                  <button
                    onClick={() => handleRunSlash("/tools")}
                    className="p-4 rounded-xl bg-[#14100C]/80 backdrop-blur-md hover:bg-[#1C1610]/90 border border-white/10 hover:border-[#D4963A]/45 text-left transition-all group flex flex-col justify-between space-y-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-[#F4EDE4] group-hover:text-[#F3C87B] text-xs transition-colors">
                        <FileCode className="w-4 h-4 text-[#D4963A]" />
                        <span>Available Tools</span>
                      </div>
                      <p className="text-[#BFB3A2] text-xs mt-1 leading-relaxed">
                        Inspect native tools for shell, file editing, search, and git.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#D4963A] font-medium group-hover:translate-x-1 transition-transform">
                      <span>List Tools</span>
                      <ArrowRight className="w-3 h-3" />
                    </div>
                  </button>
                </div>

                {/* Quick Task Chips */}
                <div className="max-w-2xl mx-auto flex flex-wrap justify-center gap-2">
                  {[
                    "Audit repository git status",
                    "Search for TODO items in backend",
                    "Check project guidelines",
                    "Run backend test suite",
                  ].map((example, i) => (
                    <button
                      key={i}
                      onClick={() => handleExecuteTask(example)}
                      className="px-3 py-1.5 rounded-lg bg-[#14100C]/80 backdrop-blur-md border border-white/10 text-[#BFB3A2] hover:text-[#F3C87B] hover:border-[#D4963A]/40 text-xs transition-colors"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* EVENT LIST */
              streamEvents.map((ev) => {
                const isCopied = copiedId === ev.id;
                const outputText = safeString(ev.output);

                return (
                  <div key={ev.id} className="animate-fade-in space-y-2">
                    {ev.type === "user_task" && (
                      <div className="flex justify-end mb-2">
                        <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-[#241A10]/95 border border-[#D4963A]/35 p-3.5 text-sm text-[#F4EDE4]">
                          <div className="font-semibold text-xs text-[#E5A94C] mb-1 flex items-center gap-1.5">
                            <Terminal className="w-3.5 h-3.5" />
                            <span>Task</span>
                          </div>
                          <p className="whitespace-pre-wrap">{safeString(ev.content)}</p>
                        </div>
                      </div>
                    )}

                    {ev.type === "user_command" && (
                      <div className="flex justify-end mb-2">
                        <div className="rounded-xl bg-[#14100C] border border-[#D4963A]/35 px-3 py-1.5 text-xs font-mono text-[#F3C87B]">
                          {safeString(ev.content)}
                        </div>
                      </div>
                    )}

                    {ev.type === "thought" && (
                      <div className="rounded-xl bg-[#14100C]/85 backdrop-blur-md border border-[#D4963A]/25 p-3 text-xs text-[#BFB3A2] leading-relaxed">
                        <div className="flex items-center justify-between gap-1.5 font-semibold text-[#E5A94C] mb-1">
                          <span className="flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Reasoning</span>
                          </span>
                          <button
                            onClick={() => handleCopyText(ev.id, ev.content)}
                            className="text-[#857969] hover:text-[#F4EDE4] transition-colors p-1"
                            title="Copy thought"
                          >
                            {isCopied ? (
                              <Check className="w-3 h-3 text-[#5FA876]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        <div className="whitespace-pre-wrap font-sans">
                          {safeString(ev.content)}
                        </div>
                      </div>
                    )}

                    {ev.type === "tool_start" && (
                      <div className="rounded-xl bg-[#14100C]/85 backdrop-blur-md border border-white/10 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-[#D4963A]/15 text-[#F3C87B] border border-[#D4963A]/35 rounded font-mono font-medium">
                              {safeString(ev.tool)}
                            </span>
                            <span className="text-[#BFB3A2]">Running tool...</span>
                          </div>
                          <div className="animate-spin w-3.5 h-3.5 border-2 border-[#D4963A] border-t-transparent rounded-full" />
                        </div>
                        {ev.arguments && Object.keys(ev.arguments).length > 0 && (
                          <pre className="p-2 bg-[#0C0907] rounded text-[#BFB3A2] font-mono text-[11px] overflow-x-auto">
                            {safeString(ev.arguments)}
                          </pre>
                        )}
                      </div>
                    )}

                    {ev.type === "tool_result" && (
                      <div className="rounded-xl bg-[#14100C]/88 backdrop-blur-md border border-white/10 p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2 mb-2 border-b border-white/10 pb-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded font-mono font-medium text-[11px] ${
                                ev.success
                                  ? "bg-[#5FA876]/15 text-[#90CFA3] border border-[#5FA876]/35"
                                  : "bg-[#C95B5B]/15 text-[#E58A8A] border border-[#C95B5B]/35"
                              }`}
                            >
                              {safeString(ev.tool)}
                            </span>
                            <span className="text-[#857969] font-mono text-[11px]">
                              {ev.success ? "Success" : "Notice"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {ev.duration_ms != null && (
                              <span className="text-[11px] font-mono text-[#857969]">
                                {Math.round(Number(ev.duration_ms))}ms
                              </span>
                            )}
                            <button
                              onClick={() => handleCopyText(ev.id, ev.output)}
                              className="text-[#857969] hover:text-[#F4EDE4] transition-colors p-1"
                              title="Copy output"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-[#5FA876]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <pre className="p-2.5 bg-[#0C0907] rounded-lg text-[#F4EDE4] font-mono text-[11px] whitespace-pre-wrap max-h-80 overflow-y-auto leading-relaxed">
                          {outputText}
                        </pre>
                      </div>
                    )}

                    {ev.type === "complete" && (
                      <div className="rounded-2xl bg-[#14100C]/90 backdrop-blur-md border border-[#5FA876]/35 p-4 text-xs text-[#F4EDE4]">
                        <div className="flex items-center justify-between gap-2 mb-2 border-b border-white/10 pb-2">
                          <div className="flex items-center gap-2 font-semibold text-[#90CFA3] text-sm">
                            <CheckCircle2 className="w-4 h-4 text-[#5FA876]" />
                            <span>Completed</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {ev.total_time_ms != null && (
                              <span className="text-[#857969] font-mono text-[11px]">
                                {Math.round(Number(ev.total_time_ms))}ms
                              </span>
                            )}
                            <button
                              onClick={() => handleCopyText(ev.id, ev.final_response)}
                              className="text-[#857969] hover:text-[#F4EDE4] transition-colors p-1"
                              title="Copy final response"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-[#5FA876]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="whitespace-pre-wrap font-sans text-sm leading-relaxed mt-2 text-[#F4EDE4]">
                          {safeString(ev.final_response)}
                        </div>
                      </div>
                    )}

                    {ev.type === "error" && (
                      <div className="rounded-xl bg-[#C95B5B]/15 border border-[#C95B5B]/35 p-3 text-xs text-[#E58A8A] flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-[#C95B5B] shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="font-semibold mb-0.5">Notice</div>
                          <div className="whitespace-pre-wrap font-mono text-[11px]">
                            {safeString(ev.output)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: GIT DIFF */}
        {activeTab === "diff" && (
          <div className="max-w-3xl mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-semibold text-[#F4EDE4] flex items-center gap-2 text-sm">
                <GitBranch className="w-4 h-4 text-[#D4963A]" />
                Git Diff
              </h4>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleRunSlash("/commit")}
                  className="flex items-center gap-1.5 px-3 py-1 bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] font-medium text-xs rounded-lg transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Commit (/commit)</span>
                </button>
                <button
                  onClick={handleLoadDiff}
                  disabled={diffLoading}
                  className="flex items-center gap-1.5 px-3 py-1 bg-[#14100C] hover:bg-[#1C1610] text-[#BFB3A2] text-xs rounded-lg transition-colors border border-white/10"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${diffLoading ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>
            <pre className="p-4 bg-[#0C0907]/90 backdrop-blur-md rounded-xl border border-white/10 text-xs font-mono text-[#F4EDE4] whitespace-pre-wrap overflow-x-auto leading-relaxed min-h-[300px]">
              {safeString(gitDiff || 'Click "Refresh" to inspect changes.')}
            </pre>
          </div>
        )}

        {/* TAB 3: PROJECT GUIDELINES */}
        {activeTab === "memory" && (
          <div className="max-w-3xl mx-auto space-y-4">
            <h4 className="font-semibold text-[#F4EDE4] flex items-center gap-2 text-sm">
              <FileText className="w-4 h-4 text-[#D4963A]" />
              Project Guidelines ({memoryFiles.length})
            </h4>
            {memoryFiles.length === 0 ? (
              <div className="p-8 text-center bg-[#14100C]/85 rounded-2xl border border-white/10 text-[#BFB3A2] text-xs">
                No CLAUDE.md or AGENTS.md detected in the active workspace.
                <div className="mt-3">
                  <button
                    onClick={() => handleRunSlash("/init")}
                    className="px-3 py-1.5 bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] rounded-lg text-xs font-semibold"
                  >
                    Run /init
                  </button>
                </div>
              </div>
            ) : (
              memoryFiles.map((f, i) => (
                <div
                  key={i}
                  className="rounded-xl bg-[#14100C]/85 backdrop-blur-md border border-white/10 p-4 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F3C87B] font-mono">
                      {safeString(f.file_name)}
                    </span>
                    <span className="text-[#857969] font-mono">
                      {safeString(f.char_count)} chars
                    </span>
                  </div>
                  <pre className="p-3 bg-[#0C0907] rounded-lg text-[#BFB3A2] font-mono text-[11px] whitespace-pre-wrap max-h-60 overflow-y-auto">
                    {safeString(f.content)}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: DIRECT TERMINAL RUNNER */}
        {activeTab === "direct" && (
          <div className="max-w-3xl mx-auto space-y-3">
            <h4 className="font-semibold text-[#F4EDE4] flex items-center gap-2 text-sm">
              <Terminal className="w-4 h-4 text-[#D4963A]" />
              Terminal Runner
            </h4>
            <div className="flex items-center gap-2">
              <span className="text-[#D4963A] font-mono text-sm">$</span>
              <input
                type="text"
                value={directCommand}
                onChange={(e) => setDirectCommand(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRunDirect()}
                placeholder="git status, git diff, ls -la, python3 -m unittest..."
                className="flex-1 bg-[#14100C] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F4EDE4] font-mono focus:outline-none focus:border-[#D4963A]"
              />
              <button
                onClick={handleRunDirect}
                disabled={directLoading}
                className="px-3 py-1.5 bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] rounded-lg text-xs font-semibold transition-colors"
              >
                {directLoading ? "Running..." : "Run"}
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <span className="text-[10px] text-[#857969] font-mono">Quick:</span>
              {["git status", "git diff", "ls -la", "pwd"].map((cmd) => (
                <button
                  key={cmd}
                  onClick={() => {
                    setDirectCommand(cmd);
                    executeDirectTool("bash", { command: cmd }).then((res) => {
                      setDirectOutput(safeString(res?.output || res?.error));
                    });
                  }}
                  className="px-2 py-0.5 bg-[#14100C] hover:bg-[#1C1610] text-[#BFB3A2] rounded font-mono text-[10px] border border-white/10"
                >
                  {cmd}
                </button>
              ))}
            </div>

            {directOutput && (
              <pre className="p-4 bg-[#0C0907]/90 backdrop-blur-md rounded-xl border border-white/10 text-xs font-mono text-[#F4EDE4] whitespace-pre-wrap overflow-x-auto min-h-[200px]">
                {safeString(directOutput)}
              </pre>
            )}
          </div>
        )}
      </div>

      {/* 4. PROMPT INPUT BAR */}
      <div className="relative z-10 p-4 bg-[#070605]/90 backdrop-blur-md border-t border-white/10 shrink-0">
        <div className="max-w-3xl mx-auto relative glass-input rounded-2xl p-2">
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleExecuteTask();
                }
              }}
              placeholder="Give Claw Code a task (or type /doctor, /review, /diff, /help)..."
              className="flex-1 bg-transparent text-[#F4EDE4] placeholder-[#857969] text-sm resize-none focus:outline-none max-h-40 leading-relaxed py-1.5 px-2 font-mono"
              disabled={isExecuting}
            />

            {isExecuting ? (
              <button
                onClick={handleStopExecution}
                className="p-2.5 rounded-xl bg-[#C95B5B] hover:opacity-90 text-white transition-opacity shrink-0 flex items-center justify-center"
                title="Stop Execution"
              >
                <Square className="w-4 h-4 fill-white" />
              </button>
            ) : (
              <button
                onClick={() => handleExecuteTask()}
                disabled={!prompt.trim()}
                className={`p-2.5 rounded-xl transition-all shrink-0 flex items-center justify-center ${
                  prompt.trim()
                    ? "bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] active:scale-95"
                    : "bg-[#1C1610] text-[#857969] cursor-not-allowed"
                }`}
                title="Execute Task"
              >
                <Play className="w-4 h-4 fill-current" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
