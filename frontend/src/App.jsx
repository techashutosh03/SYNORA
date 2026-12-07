import React, { useState, useEffect, useRef } from "react";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import ChatArea from "./components/ChatArea";
import ClawStudio from "./components/ClawStudio";
import CliWorkspace from "./components/CliWorkspace";
import SellbirdPanel from "./components/SellbirdPanel";
import ModelActivityDrawer from "./components/ModelActivityDrawer";
import SettingsModal from "./components/SettingsModal";
import AuthModal from "./components/AuthModal";
import { PrivacyPolicyView, TermsOfServiceView, NotFoundView } from "./components/LegalPages";
import ErrorBoundary from "./components/ErrorBoundary";
import {
  fetchHealth,
  fetchSettings,
  updateSettings,
  fetchConversations,
  fetchConversationTurns,
  renameConversation,
  deleteConversation,
  clearAllConversations,
  fetchMetrics,
  sendChatMessage,
  streamChatMessage,
  streamAgentTask,
  generateImage,
  generateVideo,
  authMe,
  trackError,
  trackEvent,
} from "./services/api";

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentView, setCurrentView] = useState("chat"); // 'chat' | 'claw'

  const [health, setHealth] = useState(null);
  const [settings, setSettings] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [conversations, setConversations] = useState([]);

  const [currentSessionId, setCurrentSessionId] = useState(
    () =>
      localStorage.getItem("synora_current_session_id") ||
      "synora-" + Math.random().toString(36).substring(2, 9)
  );
  const [messages, setMessages] = useState([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingStage, setStreamingStage] = useState(null);
  const [streamingText, setStreamingText] = useState("");
  const [activePipeline, setActivePipeline] = useState(null);
  const [latestTurn, setLatestTurn] = useState(null);
  const [selectedPreset, setSelectedPreset] = useState("auto");
  const [selectedModel, setSelectedModel] = useState("ddgw/claude-haiku-4-5");
  const [useSimulation, setUseSimulation] = useState(false);

  const [authToken, setAuthToken] = useState(() => localStorage.getItem("synora_auth_token"));
  const [currentUser, setCurrentUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [legalPage, setLegalPage] = useState(() => {
    const p = typeof window !== "undefined" ? window.location.pathname : "/";
    if (p === "/privacy") return "privacy";
    if (p === "/terms") return "terms";
    if (p !== "/" && p !== "") return "404";
    return null;
  });

  const notify = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const chatAbortControllerRef = useRef(null);

  // Load initial system data, restore auth session, & wire global error tracking
  useEffect(() => {
    refreshAllData();
    if (authToken) {
      authMe(authToken)
        .then((res) => {
          if (res?.user) {
            setCurrentUser(res.user);
            if (!res.user.onboarded) setAuthModalOpen(true);
          }
        })
        .catch(() => {
          localStorage.removeItem("synora_auth_token");
          setAuthToken(null);
        });
    }
    const onErr = (event) => {
      trackError(
        "window.onerror",
        event?.message || "Unknown error",
        event?.error?.stack || "",
        authToken
      );
    };
    const onRej = (event) => {
      trackError(
        "unhandledrejection",
        String(event?.reason || "Unhandled promise rejection"),
        "",
        authToken
      );
    };
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);

    const interval = setInterval(() => {
      fetchHealth()
        .then((h) => {
          if (h) setHealth(h);
        })
        .catch(() => null);
    }, 5000);
    return () => {
      clearInterval(interval);
      window.removeEventListener("error", onErr);
      window.removeEventListener("unhandledrejection", onRej);
      if (chatAbortControllerRef.current) {
        chatAbortControllerRef.current.abort();
      }
    };
  }, []);

  const refreshAllData = async () => {
    try {
      const [hData, sData, mData, cData] = await Promise.all([
        fetchHealth().catch(() => null),
        fetchSettings().catch(() => null),
        fetchMetrics().catch(() => null),
        fetchConversations().catch(() => ({ conversations: [] })),
      ]);

      if (hData) setHealth(hData);
      if (sData) setSettings(sData);
      if (mData) setMetrics(mData);
      if (cData?.conversations) {
        setConversations(cData.conversations);
        const savedId = localStorage.getItem("synora_current_session_id");
        if (savedId && cData.conversations.some((c) => c.session_id === savedId)) {
          handleSelectSession(savedId);
        }
      }
    } catch (err) {
      console.warn("Error refreshing system data:", err);
    }
  };

  // Persist active session ID
  useEffect(() => {
    if (currentSessionId) {
      localStorage.setItem("synora_current_session_id", currentSessionId);
    }
  }, [currentSessionId]);

  // Switch session
  const handleSelectSession = async (sessionId) => {
    setCurrentView("chat");
    setCurrentSessionId(sessionId);
    setStreamingText("");
    setStreamingStage(null);

    try {
      const res = await fetchConversationTurns(sessionId);
      if (res?.turns) {
        const formatted = [];
        for (const t of res.turns) {
          formatted.push({
            role: "user",
            content: t.user_prompt || "",
          });
          formatted.push({
            role: "assistant",
            content: t.final_response || "",
            models_used: t.models_used || [],
            total_time_ms: t.total_time_ms,
            memory_rss_mb: t.memory_rss_mb,
            orchestration_stages: t.orchestration_trace?.stages || [],
            evaluation: t.orchestration_trace?.evaluation || {},
            is_simulated: false,
          });
        }
        setMessages(formatted);
      }
    } catch (err) {
      console.error("Failed loading session turns:", err);
    }
  };

  // Start new chat
  const handleNewChat = () => {
    setCurrentView("chat");
    const newId = "synora-" + Math.random().toString(36).substring(2, 9);
    setCurrentSessionId(newId);
    setMessages([]);
    setStreamingText("");
    setStreamingStage(null);
    setLatestTurn(null);
    setActivePipeline(null);
    setIsGenerating(false);
  };

  // Rename a conversation
  const handleRenameSession = async (sessionId, newTitle) => {
    try {
      await renameConversation(sessionId, newTitle);
      setConversations((prev) =>
        prev.map((c) =>
          c.session_id === sessionId ? { ...c, title: newTitle, preview: newTitle } : c
        )
      );
    } catch (err) {
      console.error("Failed renaming conversation:", err);
    }
  };

  // Delete a conversation
  const handleDeleteSession = async (sessionId) => {
    try {
      await deleteConversation(sessionId);
      setConversations((prev) => prev.filter((c) => c.session_id !== sessionId));
      if (sessionId === currentSessionId) {
        handleNewChat();
      }
    } catch (err) {
      console.error("Failed deleting conversation:", err);
    }
  };

  // Clear all conversation history
  const handleClearHistory = async () => {
    try {
      await clearAllConversations();
      setConversations([]);
      handleNewChat();
    } catch (err) {
      console.error("Failed clearing chat history:", err);
    }
  };

  // Quick toggle for simulation mode
  const handleToggleSimulation = async () => {
    const nextSim = !useSimulation;
    setUseSimulation(nextSim);
    try {
      await updateSettings({ allow_simulation: nextSim });
      setSettings((prev) => ({ ...prev, allow_simulation: nextSim }));
    } catch (err) {
      console.error("Failed toggling simulation:", err);
    }
  };

  // Send message with streaming
  const handleSendMessage = async (userPrompt, attachments = []) => {
    if ((!userPrompt?.trim() && (!attachments || attachments.length === 0)) || isGenerating) return;

    // Add user message immediately with attachments
    const userMsg = { role: "user", content: userPrompt, attachments: attachments || [] };
    setMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);
    setStreamingText("");
    setStreamingStage({
      stage_name: "Routing & Multi-Factor Fitness Analysis...",
      model_id: "Intelligent Router",
    });

    const abortController = new AbortController();
    chatAbortControllerRef.current = abortController;

    // Image / Video Generation mode
    if (selectedPreset === "image" || selectedPreset === "video") {
      try {
        const res =
          selectedPreset === "image"
            ? await generateImage({ prompt: userPrompt, model: selectedModel })
            : await generateVideo({ prompt: userPrompt, model: selectedModel });

        if (res?.success && res?.url) {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: "",
              media_type: selectedPreset,
              media_url: res.url,
              models_used: [selectedModel],
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: res?.error || `${selectedPreset} generation failed.`,
              error: true,
            },
          ]);
        }
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: err?.message || `${selectedPreset} generation failed.`,
            error: true,
          },
        ]);
      } finally {
        setIsGenerating(false);
        setStreamingStage(null);
        chatAbortControllerRef.current = null;
      }
      return;
    }

    // Direct autonomous agent execution if user selected 'agent' preset
    if (selectedPreset === "agent") {
      try {
        await streamAgentTask({
          task: userPrompt,
          modelId: selectedModel || "ddgw/claude-haiku-4-5",
          workspaceRoot: ".",
          signal: abortController.signal,
          onStart: (d) => {
            setStreamingStage({
              stage_name: "Claw Code Agent: Initializing Execution Loop",
              model_id: d?.model || "qwen2.5-coder:7b",
            });
          },
          onThought: (d) => {
            setStreamingText((prev) => prev + "\n🧠 " + (d?.content || ""));
          },
          onToolStart: (d) => {
            setStreamingStage({
              stage_name: `Claw Tool: ${d?.tool}`,
              model_id: "tool_executor",
            });
          },
          onToolResult: (d) => {
            const preview =
              typeof d?.output === "string"
                ? d.output.slice(0, 150)
                : JSON.stringify(d?.output || "");
            setStreamingText((prev) => prev + `\n🛠️ [${d?.tool}] ${preview}`);
          },
          onComplete: (d) => {
            const assistantMsg = {
              role: "assistant",
              content: d?.final_response || "Task completed successfully.",
              models_used: ["qwen2.5-coder:7b"],
              execution_mode: "agent",
              simulated: true,
              error: false,
            };
            setMessages((prev) => [...prev, assistantMsg]);
            setIsGenerating(false);
            setStreamingText("");
            setStreamingStage(null);
            refreshAllData();
          },
          onError: (err) => {
            setIsGenerating(false);
            setStreamingText("");
            setStreamingStage(null);
            setActivePipeline(null);
            const errMsg =
              typeof err === "string" ? err : err?.message || JSON.stringify(err, null, 2);
            setMessages((prev) => [
              ...prev,
              {
                role: "assistant",
                content: `⚠️ Agent execution notice: ${errMsg}`,
                error: true,
              },
            ]);
          },
        });
      } catch (err) {
        setIsGenerating(false);
        setStreamingText("");
        setStreamingStage(null);
        setActivePipeline(null);
      } finally {
        chatAbortControllerRef.current = null;
      }
      return;
    }

    const customModels = selectedModel ? [selectedModel] : null;

    let accumulatedText = "";
    let currentStages = [];
    const isSim = Boolean(useSimulation);

    try {
      await streamChatMessage({
        prompt: userPrompt,
        sessionId: currentSessionId,
        customModels,
        simulate: isSim,
        attachments: attachments || [],
        signal: abortController.signal,
        onRouting: (data) => {
          setStreamingStage({
            stage_name: `Routing: ${String(data.task_type || "GENERAL").toUpperCase()} (${data.complexity || "standard"})`,
            model_id: "Router",
          });
          setActivePipeline({
            stages: data.stages || [],
            currentStageIndex: 0,
            isRunning: true,
          });
        },
        onStageStart: (data) => {
          setStreamingStage({
            stage_name: `Executing Stage ${data.stage_index + 1}: ${data.stage_name}`,
            model_id: data.model_id,
            role: data.role,
          });
          setActivePipeline((prev) => ({
            ...prev,
            currentStageIndex: data.stage_index,
            isRunning: true,
          }));
        },
        onStageComplete: (data) => {
          currentStages.push(data);
        },
        onSynthesisStart: (data) => {
          setStreamingStage({
            stage_name: "Synthesizing Consensus Response...",
            model_id: "SYNORA Synthesis Engine",
          });
        },
        onToken: (chunk) => {
          accumulatedText += chunk;
          setStreamingText(accumulatedText);
        },
        onDone: (result) => {
          const assistantMsg = {
            role: "assistant",
            content: result.final_response || accumulatedText,
            models_used: result.models_used || [],
            total_time_ms: result.total_time_ms,
            routing_time_ms: result.routing_time_ms,
            memory_rss_mb: result.memory_rss_mb,
            evaluation: result.evaluation,
            synthesis_insights: result.synthesis_insights,
            orchestration_stages: result.orchestration_stages || currentStages,
            execution_mode: result.execution_mode || (isSim ? "simulated" : "real"),
            simulated: result.simulated ?? isSim,
            is_simulated: result.simulated ?? isSim,
            error: false,
          };

          setMessages((prev) => [...prev, assistantMsg]);
          setLatestTurn(result);
          setIsGenerating(false);
          setStreamingText("");
          setStreamingStage(null);
          setActivePipeline((prev) => ({ ...prev, isRunning: false }));

          fetchConversations().then((cData) => {
            if (cData?.conversations) setConversations(cData.conversations);
          });
          fetchMetrics().then((mData) => {
            if (mData) setMetrics(mData);
          });
        },
        onError: (err) => {
          console.warn("Inference notice from backend:", err);
          const errorTitle = err?.error || err?.detail?.error || "Model Notice";
          const modelId = err?.model || err?.detail?.model;
          const installCmd = err?.install_command || err?.detail?.install_command;
          const suggestedInstall = err?.suggested_install || err?.detail?.suggested_install;
          let errorMessage = typeof err === "string" ? err : err?.message || err?.detail?.message;

          if (!errorMessage || typeof errorMessage !== "string") {
            errorMessage =
              'Ollama local models are offline or loading. Enable "Sim: ON" in the header to run in zero-install mode.';
          }

          if (suggestedInstall && Array.isArray(suggestedInstall) && suggestedInstall.length > 0) {
            errorMessage += `\n\nInstall using:\n\`\`\`bash\n${suggestedInstall.join("\n")}\n\`\`\``;
          } else if (installCmd && !errorMessage.includes("ollama pull")) {
            errorMessage += `\n\nInstall using:\n\`\`\`bash\n${installCmd}\n\`\`\``;
          }

          const assistantMsg = {
            role: "assistant",
            error: true,
            content: `### ${errorTitle}\n\n${errorMessage}`,
            models_used: modelId ? [modelId] : [],
            simulated: false,
            execution_mode: "real",
            orchestration_stages: [],
          };

          setMessages((prev) => [...prev, assistantMsg]);
          setIsGenerating(false);
          setStreamingText("");
          setStreamingStage(null);
          setActivePipeline((prev) => ({ ...prev, isRunning: false }));
        },
      });
    } catch (err) {
      console.error("Fatal send message error:", err);
      setIsGenerating(false);
      setStreamingText("");
      setStreamingStage(null);
      setActivePipeline((prev) => ({ ...prev, isRunning: false }));
    } finally {
      chatAbortControllerRef.current = null;
    }
  };

  const handleStopGeneration = () => {
    if (chatAbortControllerRef.current) {
      chatAbortControllerRef.current.abort();
    }
    setIsGenerating(false);
    setStreamingStage(null);
    if (streamingText) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: streamingText + "\n\n*(Generation stopped by user)*",
        },
      ]);
      setStreamingText("");
    }
  };

  const handleAuthSuccess = (tok, usr) => {
    if (tok) {
      localStorage.setItem("synora_auth_token", tok);
      setAuthToken(tok);
    }
    setCurrentUser(usr);
  };

  const handleLogout = () => {
    localStorage.removeItem("synora_auth_token");
    setAuthToken(null);
    setCurrentUser(null);
    notify("success", "Signed out.");
  };

  if (legalPage === "privacy") {
    return (
      <PrivacyPolicyView
        onBack={() => {
          window.history.pushState({}, "", "/");
          setLegalPage(null);
        }}
      />
    );
  }
  if (legalPage === "terms") {
    return (
      <TermsOfServiceView
        onBack={() => {
          window.history.pushState({}, "", "/");
          setLegalPage(null);
        }}
      />
    );
  }
  if (legalPage === "404") {
    return (
      <NotFoundView
        onBack={() => {
          window.history.pushState({}, "", "/");
          setLegalPage(null);
        }}
      />
    );
  }

  return (
    <ErrorBoundary onReset={handleNewChat}>
      <div className="h-screen max-h-screen w-screen max-w-screen flex overflow-hidden bg-[#070605] text-[#F4EDE4] font-sans relative fixed inset-0">
        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg ${
              toast.type === "error"
                ? "bg-[#1C1010] border-[#C95B5B]/50 text-[#E58A8A]"
                : "bg-[#14100C] border-[#D4963A]/50 text-[#F3C87B]"
            }`}
          >
            {toast.message}
          </div>
        )}

        {/* Left Sidebar */}
        <Sidebar
          isOpen={sidebarOpen}
          conversations={conversations}
          currentSessionId={currentSessionId}
          onSelectSession={handleSelectSession}
          onNewChat={handleNewChat}
          onRenameSession={handleRenameSession}
          onDeleteSession={handleDeleteSession}
          onClearHistory={handleClearHistory}
          latestMetrics={metrics}
          health={health}
        />

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative z-10">
          <Header
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
            activityOpen={activityOpen}
            setActivityOpen={setActivityOpen}
            onOpenSettings={() => setSettingsOpen(true)}
            health={health}
            settings={settings}
            onToggleSimulation={handleToggleSimulation}
            latestMetrics={metrics}
            currentView={currentView}
            setCurrentView={setCurrentView}
            currentUser={currentUser}
            onOpenAuth={() => setAuthModalOpen(true)}
            onLogout={handleLogout}
          />

          {currentView === "claw" ? (
            <ClawStudio health={health} settings={settings} />
          ) : currentView === "cli" ? (
            <CliWorkspace />
          ) : currentView === "sellbird" ? (
            <SellbirdPanel onNotify={notify} />
          ) : (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <ChatArea
                messages={messages}
                isGenerating={isGenerating}
                streamingStage={streamingStage}
                streamingText={streamingText}
                onSelectPrompt={handleSendMessage}
                onSendMessage={handleSendMessage}
                onStopGeneration={handleStopGeneration}
                isSimulated={useSimulation}
                onToggleSimulation={handleToggleSimulation}
                selectedPreset={selectedPreset}
                setSelectedPreset={setSelectedPreset}
                selectedModel={selectedModel}
                setSelectedModel={setSelectedModel}
              />
            </div>
          )}
        </main>

        {/* Right Drawer: Model Activity */}
        <ModelActivityDrawer
          isOpen={activityOpen}
          onClose={() => setActivityOpen(false)}
          activePipeline={activePipeline}
          latestTurn={latestTurn}
          metrics={metrics}
          health={health}
        />

        {/* Settings Modal */}
        <SettingsModal
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          onSettingsUpdated={refreshAllData}
          health={health}
          currentUser={currentUser}
          authToken={authToken}
          onAccountDeleted={handleLogout}
          onNotify={notify}
        />

        {/* Auth / Onboarding Modal */}
        <AuthModal
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={handleAuthSuccess}
          onOpenLegal={(page) => {
            setAuthModalOpen(false);
            window.history.pushState({}, "", `/${page}`);
            setLegalPage(page);
          }}
          onNotify={notify}
          currentUser={currentUser}
          token={authToken}
        />
      </div>
    </ErrorBoundary>
  );
}
