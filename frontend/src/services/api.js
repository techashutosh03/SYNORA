/**
 * SYNORA AI + Claw Code API Client
 * Robust, memory-safe communication with the local FastAPI backend.
 */

const API_BASE =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
    ? window.location.port === "8000"
      ? ""
      : "http://127.0.0.1:8000"
    : "";

// ==========================================
// SYSTEM & HEALTH
// ==========================================

export async function fetchHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    if (!res.ok) throw new Error(`Health check failed: ${res.statusText}`);
    return await res.json();
  } catch (err) {
    console.warn("fetchHealth error:", err);
    return null;
  }
}

export async function fetchSettings() {
  try {
    const res = await fetch(`${API_BASE}/api/settings`);
    if (!res.ok) throw new Error(`Fetch settings failed: ${res.statusText}`);
    return await res.json();
  } catch (err) {
    console.warn("fetchSettings error:", err);
    return null;
  }
}

export async function updateSettings(newSettings) {
  const res = await fetch(`${API_BASE}/api/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(newSettings),
  });
  if (!res.ok) throw new Error(`Update settings failed: ${res.statusText}`);
  return await res.json();
}

export async function fetchModels(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await fetch(`${API_BASE}/api/models${query ? `?${query}` : ""}`);
  if (!res.ok) throw new Error(`Fetch models failed: ${res.statusText}`);
  return await res.json();
}

export async function selectActiveModels(modelIds) {
  const res = await fetch(`${API_BASE}/api/models/select`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model_ids: modelIds }),
  });
  if (!res.ok) throw new Error(`Select models failed: ${res.statusText}`);
  return await res.json();
}

export async function fetchConversations(limit = 30) {
  try {
    const res = await fetch(`${API_BASE}/api/conversations?limit=${limit}`);
    if (!res.ok) throw new Error(`Fetch conversations failed: ${res.statusText}`);
    return await res.json();
  } catch (err) {
    console.warn("fetchConversations error:", err);
    return { conversations: [] };
  }
}

export async function fetchConversationTurns(sessionId, limit = 50) {
  const res = await fetch(`${API_BASE}/api/conversations/${sessionId}?limit=${limit}`);
  if (!res.ok) throw new Error(`Fetch conversation turns failed: ${res.statusText}`);
  return await res.json();
}

export async function renameConversation(sessionId, title) {
  const res = await fetch(`${API_BASE}/api/conversations/${sessionId}/title`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  });
  if (!res.ok) throw new Error(`Rename conversation failed: ${res.statusText}`);
  return await res.json();
}

export async function deleteConversation(sessionId) {
  const res = await fetch(`${API_BASE}/api/conversations/${sessionId}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Delete conversation failed: ${res.statusText}`);
  return await res.json();
}

export async function clearAllConversations() {
  const res = await fetch(`${API_BASE}/api/conversations`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Clear conversations failed: ${res.statusText}`);
  return await res.json();
}

export async function fetchMetrics() {
  try {
    const res = await fetch(`${API_BASE}/api/metrics`);
    if (!res.ok) throw new Error(`Fetch metrics failed: ${res.statusText}`);
    return await res.json();
  } catch (err) {
    console.warn("fetchMetrics error:", err);
    return null;
  }
}

// ==========================================
// CHAT & MULTI-MODEL ORCHESTRATION
// ==========================================

export async function sendChatMessage({
  prompt,
  sessionId,
  selectedModels = null,
  simulate = false,
}) {
  const payload = {
    prompt,
    session_id: sessionId,
    selected_models: selectedModels,
    simulate: Boolean(simulate),
  };
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || `Chat request failed: ${res.statusText}`);
  }
  return await res.json();
}

/**
 * SSE Streaming for SYNORA Multi-Model Chat
 * Handles routing, stage_start, stage_complete, synthesis_start, token, done, error
 */
export async function streamChatMessage({
  prompt,
  sessionId,
  customModels = null,
  simulate = false,
  attachments = [],
  signal = null,
  onRouting,
  onStageStart,
  onStageComplete,
  onSynthesisStart,
  onToken,
  onDone,
  onError,
}) {
  const payload = {
    prompt,
    session_id: sessionId,
    custom_models: customModels,
    simulate: Boolean(simulate),
    attachments: attachments || [],
  };

  try {
    const res = await fetch(`${API_BASE}/api/chat/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData.detail || errData.message || `Stream request failed: ${res.statusText}`
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (!block.trim()) continue;

        let currentEvent = null;
        let dataStr = null;

        const lines = block.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith("event:")) {
            currentEvent = trimmed.slice(6).trim();
          } else if (trimmed.startsWith("data:")) {
            dataStr = trimmed.slice(5).trim();
          }
        }

        if (!dataStr) continue;

        try {
          const parsed = JSON.parse(dataStr);
          const eventType = currentEvent || parsed.event;

          switch (eventType) {
            case "routing":
              onRouting?.(parsed);
              break;
            case "stage_start":
              onStageStart?.(parsed);
              break;
            case "stage_complete":
              onStageComplete?.(parsed);
              break;
            case "synthesis_start":
              onSynthesisStart?.(parsed);
              break;
            case "token":
              if (parsed.delta) {
                onToken?.(parsed.delta);
              } else if (parsed.token) {
                onToken?.(parsed.token);
              }
              break;
            case "done":
              onDone?.(parsed);
              break;
            case "error":
              onError?.(parsed);
              break;
            default:
              break;
          }
        } catch (e) {
          console.warn("Failed parsing chat SSE block:", dataStr, e);
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      console.log("Chat stream aborted by user");
      return;
    }
    onError?.(err);
  }
}

// ==========================================
// 🦞 CLAW CODE AGENT HARNESS CLIENT
// ==========================================

/**
 * SSE Streaming for Claw Code Autonomous Loop
 */
export async function streamAgentTask({
  task,
  modelId = "qwen2.5-coder:7b",
  maxTurns = 12,
  workspaceRoot = null,
  signal = null,
  onStart,
  onThought,
  onToolStart,
  onToolResult,
  onComplete,
  onError,
}) {
  const payload = {
    task,
    model_id: modelId,
    max_turns: maxTurns,
    workspace_root: workspaceRoot,
  };

  try {
    const res = await fetch(`${API_BASE}/api/agent/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData.detail || errData.message || `Agent stream request failed: ${res.statusText}`
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (!block.trim()) continue;

        let currentEvent = null;
        let dataStr = null;

        const lines = block.split("\n");
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith("event:")) {
            currentEvent = trimmed.slice(6).trim();
          } else if (trimmed.startsWith("data:")) {
            dataStr = trimmed.slice(5).trim();
          }
        }

        if (!dataStr) continue;

        try {
          const data = JSON.parse(dataStr);
          const eventType = currentEvent || data.event;

          switch (eventType) {
            case "start":
              onStart?.(data);
              break;
            case "thought":
              onThought?.(data);
              break;
            case "tool_start":
              onToolStart?.(data);
              break;
            case "tool_result":
              onToolResult?.(data);
              break;
            case "complete":
              onComplete?.(data);
              break;
            case "error":
              onError?.(data);
              break;
            default:
              break;
          }
        } catch (e) {
          console.warn("Failed parsing agent SSE event:", dataStr, e);
        }
      }
    }
  } catch (err) {
    if (err.name === "AbortError") {
      console.log("Agent stream aborted by user");
      return;
    }
    onError?.(err);
  }
}

export async function fetchAgentTools() {
  const res = await fetch(`${API_BASE}/api/agent/tools`);
  if (!res.ok) throw new Error("Failed to fetch agent tools");
  return await res.json();
}

export async function executeSlashCommand({ command, workspaceRoot = null }) {
  const res = await fetch(`${API_BASE}/api/claw/slash`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ command, workspace_root: workspaceRoot }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      errData.detail || errData.message || `Slash command execution failed: ${res.statusText}`
    );
  }
  return await res.json();
}

export async function fetchClawStatus() {
  const res = await fetch(`${API_BASE}/api/claw/status`);
  if (!res.ok) throw new Error(`Failed to fetch Claw status: ${res.statusText}`);
  return await res.json();
}

export async function fetchClawDoctor() {
  const res = await fetch(`${API_BASE}/api/claw/doctor`);
  if (!res.ok) throw new Error(`Failed to run Claw doctor: ${res.statusText}`);
  return await res.json();
}

export async function fetchClawDiff(path = null) {
  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  const res = await fetch(`${API_BASE}/api/claw/diff${query}`);
  if (!res.ok) throw new Error(`Failed to fetch git diff: ${res.statusText}`);
  return await res.json();
}

export async function setClawWorkspace(path) {
  const res = await fetch(`${API_BASE}/api/claw/workspace`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      errData.detail || errData.message || `Failed to set workspace: ${res.statusText}`
    );
  }
  return await res.json();
}

export async function fetchClawPermissions() {
  const res = await fetch(`${API_BASE}/api/agent/permissions`);
  if (!res.ok) throw new Error("Failed to fetch permissions");
  return await res.json();
}

export async function updateClawPermissions(mode) {
  const res = await fetch(`${API_BASE}/api/agent/permissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) throw new Error("Failed to update permissions");
  return await res.json();
}

export async function executeDirectTool(toolName, argumentsObj = {}) {
  const res = await fetch(`${API_BASE}/api/agent/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool_name: toolName, arguments: argumentsObj }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to execute tool directly");
  }
  return await res.json();
}

export async function generateImage({ prompt, model = "pollinations/flux", size = "1024x1024" }) {
  const res = await fetch(`${API_BASE}/api/media/image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, model, size }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Image generation failed");
  }
  return await res.json();
}

export async function generateVideo({ prompt, model = "veo-free/veo" }) {
  const res = await fetch(`${API_BASE}/api/media/video`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, model }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Video generation failed");
  }
  return await res.json();
}

export async function cloneGitHubRepo(repoUrl) {
  const res = await fetch(`${API_BASE}/api/cli/github/clone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo_url: repoUrl }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to clone repository");
  }
  return await res.json();
}

export async function fetchCliWorkspaces() {
  const res = await fetch(`${API_BASE}/api/cli/workspaces`);
  if (!res.ok) return { workspaces: [] };
  return await res.json();
}

export async function selectCliWorkspace(workspaceName) {
  const res = await fetch(`${API_BASE}/api/cli/workspaces/select`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workspace_name: workspaceName }),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to select workspace");
  }
  return await res.json();
}

export async function uploadCliWorkspace(folderName, fileEntries) {
  const form = new FormData();
  form.append("folder_name", folderName);
  for (const entry of fileEntries) {
    form.append("paths", entry.relativePath);
    form.append("files", entry.file);
  }
  const res = await fetch(`${API_BASE}/api/cli/workspaces/upload`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to upload project folder");
  }
  return await res.json();
}

export async function readCliWorkspaceFile(workspaceName, filePath) {
  const res = await fetch(
    `${API_BASE}/api/cli/workspaces/${encodeURIComponent(workspaceName)}/file?path=${encodeURIComponent(filePath)}`
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to read file");
  }
  return await res.json();
}

export async function writeCliWorkspaceFile(workspaceName, filePath, content) {
  const res = await fetch(
    `${API_BASE}/api/cli/workspaces/${encodeURIComponent(workspaceName)}/file`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: filePath, content }),
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.detail || errData.message || "Failed to save file");
  }
  return await res.json();
}

function authHeaders(token) {
  return token
    ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` }
    : { "Content-Type": "application/json" };
}

async function handleJsonRes(res, fallbackMsg) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.message || fallbackMsg);
  }
  return data;
}

export async function authSignup({ email, password, displayName }) {
  const res = await fetch(`${API_BASE}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, display_name: displayName || "" }),
  });
  return handleJsonRes(res, "Signup failed");
}

export async function authLogin({ email, password }) {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return handleJsonRes(res, "Login failed");
}

export async function authMe(token) {
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    headers: authHeaders(token),
  });
  return handleJsonRes(res, "Session expired");
}

export async function authVerifyEmail({ email, code }) {
  const res = await fetch(`${API_BASE}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code }),
  });
  return handleJsonRes(res, "Verification failed");
}

export async function authResendVerification(email) {
  const res = await fetch(`${API_BASE}/api/auth/resend-verification`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return handleJsonRes(res, "Resend failed");
}

export async function authForgotPassword(email) {
  const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  return handleJsonRes(res, "Password reset request failed");
}

export async function authResetPassword({ email, code, newPassword }) {
  const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, code, new_password: newPassword }),
  });
  return handleJsonRes(res, "Password reset failed");
}

export async function authCompleteOnboarding({ token, displayName }) {
  const res = await fetch(`${API_BASE}/api/auth/onboarding`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify({ display_name: displayName || "" }),
  });
  return handleJsonRes(res, "Onboarding failed");
}

export async function authDeleteAccount(token) {
  const res = await fetch(`${API_BASE}/api/auth/account`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  return handleJsonRes(res, "Account deletion failed");
}

export async function trackEvent(eventName, properties = {}, token = null) {
  try {
    await fetch(`${API_BASE}/api/telemetry/event`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ event_name: eventName, properties }),
    });
  } catch {
    // non-fatal
  }
}

export async function trackError(source, message, stack = "", token = null) {
  try {
    await fetch(`${API_BASE}/api/telemetry/error`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ source, message: String(message || ""), stack: String(stack || "") }),
    });
  } catch {
    // non-fatal
  }
}

export async function triggerDatabaseBackup() {
  const res = await fetch(`${API_BASE}/api/system/backup`, { method: "POST" });
  return handleJsonRes(res, "Backup failed");
}

export async function fetchApiKeyStatus() {
  const res = await fetch(`${API_BASE}/api/settings/keys`);
  return handleJsonRes(res, "Failed to fetch API key status");
}

export async function saveApiKeys(keys) {
  const res = await fetch(`${API_BASE}/api/settings/keys`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keys }),
  });
  return handleJsonRes(res, "Failed to save API keys");
}

export async function fetchCustomModels() {
  try {
    const res = await fetch(`${API_BASE}/api/settings/custom-models`);
    if (!res.ok) return { models: [] };
    return await res.json();
  } catch {
    return { models: [] };
  }
}

export async function addCustomModel({ model_id, display_name, base_url, api_key }) {
  const res = await fetch(`${API_BASE}/api/settings/custom-models`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model_id, display_name, base_url, api_key }),
  });
  return handleJsonRes(res, "Failed to add custom API model");
}
