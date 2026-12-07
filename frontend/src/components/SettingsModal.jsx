import React, { useState, useEffect } from "react";
import {
  X,
  Settings,
  Cpu,
  HardDrive,
  Zap,
  Check,
  Search,
  Filter,
  Radio,
  AlertCircle,
  Copy,
  Layers,
  Sparkles,
  Trash2,
  Database,
  Loader2,
  KeyRound,
  Eye,
  EyeOff,
  Lock,
  Plus,
} from "lucide-react";
import {
  fetchModels,
  selectActiveModels,
  updateSettings,
  triggerDatabaseBackup,
  authDeleteAccount,
  fetchApiKeyStatus,
  saveApiKeys,
  fetchCustomModels,
  addCustomModel,
} from "../services/api";

const API_KEY_FIELDS = [
  {
    key: "OMNIROUTE_API_KEY",
    label: "OmniRoute Gateway Key",
    placeholder: "sk-... (optional for local)",
  },
  { key: "APINEX_API_KEY", label: "Apinex Default Key", placeholder: "sk-apx..." },
  { key: "APINEX_KEY_MUSE_SPARK_1_3", label: "Muse Spark 1.3 (Apinex)", placeholder: "sk-apx..." },
  {
    key: "APINEX_KEY_GEMINI_4_HYDROGEN",
    label: "Gemini 4 Hydrogen (Apinex)",
    placeholder: "sk-apx...",
  },
  {
    key: "APINEX_KEY_GEMINI_3_8_FLASH",
    label: "Gemini 3.8 Flash (Apinex)",
    placeholder: "sk-apx...",
  },
  { key: "APINEX_KEY_QWEN_3_8_MAX", label: "Qwen 3.8 MAX (Apinex)", placeholder: "sk-apx..." },
  {
    key: "APINEX_KEY_DEEPSEEK_V4_PRO",
    label: "DeepSeek V4 Pro (Apinex)",
    placeholder: "sk-apx...",
  },
  { key: "APINEX_KEY_GLM_5_3", label: "GLM 5.3 (Apinex)", placeholder: "sk-apx..." },
];

export default function SettingsModal({
  isOpen,
  onClose,
  settings,
  onSettingsUpdated,
  health,
  currentUser = null,
  authToken = null,
  onAccountDeleted,
  onNotify,
}) {
  const [models, setModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(true);
  const [activeCategory, setActiveCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedModelIds, setSelectedModelIds] = useState([]);
  const [backingUp, setBackingUp] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [isSimulated, setIsSimulated] = useState(settings?.allow_simulation || false);
  const [saving, setSaving] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [keyStatus, setKeyStatus] = useState({});
  const [keyDrafts, setKeyDrafts] = useState({});
  const [visibleKeys, setVisibleKeys] = useState({});
  const [savingKeys, setSavingKeys] = useState(false);

  const [customModels, setCustomModels] = useState([]);
  const [newApiName, setNewApiName] = useState("");
  const [newApiModelId, setNewApiModelId] = useState("");
  const [newApiBaseUrl, setNewApiBaseUrl] = useState("");
  const [newApiKey, setNewApiKey] = useState("");
  const [showNewApiKey, setShowNewApiKey] = useState(false);
  const [addingCustomApi, setAddingCustomApi] = useState(false);

  useEffect(() => {
    setIsSimulated(settings?.allow_simulation || false);
  }, [settings]);

  useEffect(() => {
    if (isOpen) {
      loadModelCatalog();
      fetchApiKeyStatus()
        .then((res) => {
          if (res?.keys) setKeyStatus(res.keys);
        })
        .catch(() => {});
      fetchCustomModels()
        .then((res) => {
          if (Array.isArray(res?.models)) setCustomModels(res.models);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  const loadModelCatalog = async () => {
    setLoadingModels(true);
    try {
      const res = await fetchModels();
      const all = res.models || [];
      setModels(all);
      const active = all.filter((m) => m.is_active).map((m) => m.id);
      setSelectedModelIds(
        active.length > 0 ? active : ["qwen2.5-coder:7b", "deepseek-r1:7b", "llama3.1:8b"]
      );
    } catch (err) {
      console.error("Failed to load models:", err);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleToggleModel = (id) => {
    setSelectedModelIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((m) => m !== id) : prev) : [...prev, id]
    );
  };

  const handleSaveApiKeys = async () => {
    const nonEmpty = Object.fromEntries(
      Object.entries(keyDrafts).filter(([, v]) => typeof v === "string" && v.trim().length > 0)
    );
    if (Object.keys(nonEmpty).length === 0) return;
    setSavingKeys(true);
    try {
      await saveApiKeys(nonEmpty);
      const refreshed = await fetchApiKeyStatus().catch(() => null);
      if (refreshed?.keys) setKeyStatus(refreshed.keys);
      setKeyDrafts({});
      await loadModelCatalog();
      window.dispatchEvent(new CustomEvent("synora:models-updated"));
      onSettingsUpdated?.();
      onNotify?.("success", "API keys saved and activated.");
    } catch (err) {
      onNotify?.("error", err.message || "Failed to save API keys");
    } finally {
      setSavingKeys(false);
    }
  };

  const handleAddCustomApi = async () => {
    if (
      !newApiName.trim() ||
      !newApiModelId.trim() ||
      !newApiBaseUrl.trim() ||
      !newApiKey.trim() ||
      addingCustomApi
    )
      return;
    setAddingCustomApi(true);
    try {
      await addCustomModel({
        display_name: newApiName.trim(),
        model_id: newApiModelId.trim(),
        base_url: newApiBaseUrl.trim(),
        api_key: newApiKey.trim(),
      });
      const updatedList = await fetchCustomModels().catch(() => null);
      if (Array.isArray(updatedList?.models)) setCustomModels(updatedList.models);
      setNewApiName("");
      setNewApiModelId("");
      setNewApiBaseUrl("");
      setNewApiKey("");
      await loadModelCatalog();
      window.dispatchEvent(new CustomEvent("synora:models-updated"));
      onSettingsUpdated?.();
      onNotify?.("success", "New API added to Chatbox model selector.");
    } catch (err) {
      onNotify?.("error", err.message || "Failed to add custom API");
    } finally {
      setAddingCustomApi(false);
    }
  };

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const nonEmptyKeys = Object.fromEntries(
        Object.entries(keyDrafts).filter(([, v]) => typeof v === "string" && v.trim().length > 0)
      );
      if (Object.keys(nonEmptyKeys).length > 0) {
        await saveApiKeys(nonEmptyKeys);
        setKeyDrafts({});
      }
      await updateSettings({ allow_simulation: isSimulated });
      await selectActiveModels(selectedModelIds);
      onSettingsUpdated?.();
      onClose();
    } catch (err) {
      console.error("Failed to update settings:", err);
    } finally {
      setSaving(false);
    }
  };

  const categories = ["all", "coding", "reasoning", "creative", "general", "math"];

  const filteredModels = models.filter((m) => {
    const spec = (m.specialty || (m.specialties && m.specialties[0]) || "general").toLowerCase();
    const matchesCat = activeCategory === "all" || spec.includes(activeCategory);
    const matchesSearch =
      searchQuery === "" ||
      (m.name && m.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (m.id && m.id.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  const copyDownloadCommand = () => {
    navigator.clipboard.writeText(
      "ollama pull qwen2.5-coder:7b && ollama pull deepseek-r1:7b && ollama pull llama3.1:8b"
    );
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-2xl bg-[#0C0907] border border-white/10 rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#14100C]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#D4963A]/15 border border-[#D4963A]/35 text-[#D4963A]">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F4EDE4] tracking-wide">
                SYNORA AI Settings
              </h2>
              <p className="text-xs text-[#857969]">
                Manage Models, M2 Memory Guardrails & Inference
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#857969] hover:text-[#F4EDE4] hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-[#BFB3A2]">
          {/* Simulation Toggle Section */}
          <div className="p-4 rounded-xl bg-[#14100C] border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-[#F4EDE4] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-[#D4963A]" />
                  <span>Simulation & Rapid UI Development Mode</span>
                </div>
                <p className="text-xs text-[#857969] leading-relaxed">
                  Generates realistic multi-model orchestration responses locally without waiting
                  for large model downloads.
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={isSimulated}
                  onChange={(e) => setIsSimulated(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-[#1C1610] border border-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-[#070605] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[#F4EDE4] after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#D4963A]"></div>
              </label>
            </div>
          </div>

          {/* Model Catalog Selector */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#F4EDE4] flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#D4963A]" />
                  <span>Active Model Pool ({selectedModelIds.length} active)</span>
                </h3>
                <p className="text-[#857969] text-xs">
                  Select which models participate in SYNORA's dynamic router.
                </p>
              </div>

              <div className="text-xs font-mono text-[#F3C87B]">{models.length} Cataloged</div>
            </div>

            {/* Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1 rounded-lg text-xs capitalize transition-colors ${
                    activeCategory === cat
                      ? "bg-[#D4963A] text-[#070605] font-semibold"
                      : "bg-[#14100C] border border-white/10 text-[#BFB3A2] hover:text-[#F4EDE4]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Search Box */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#857969]" />
              <input
                type="text"
                placeholder="Search models by name or id..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#14100C] border border-white/10 text-xs text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
              />
            </div>

            {/* Models Grid */}
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {loadingModels ? (
                <div className="py-8 text-center text-[#857969]">Loading catalog...</div>
              ) : (
                filteredModels.map((m) => {
                  const isChecked = selectedModelIds.includes(m.id);
                  const providerLabel =
                    m.provider === "apinex"
                      ? "Apinex Cloud"
                      : m.provider === "omniroute"
                        ? "OmniRoute"
                        : "Ollama";
                  return (
                    <div
                      key={m.id}
                      onClick={() => handleToggleModel(m.id)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        isChecked
                          ? "bg-[#1C1610] border-[#D4963A]/40 text-[#F4EDE4]"
                          : "bg-[#14100C]/70 border-white/10 text-[#BFB3A2] hover:bg-[#14100C] hover:text-[#F4EDE4]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            isChecked
                              ? "bg-[#D4963A] border-[#D4963A] text-[#070605]"
                              : "border-white/20 bg-[#0C0907]"
                          }`}
                        >
                          {isChecked && <Check className="w-3 h-3" />}
                        </div>
                        <div>
                          <div className="font-semibold text-xs flex items-center gap-1.5">
                            {m.name}
                            <span className="font-mono text-[10px] text-[#F3C87B]">
                              ({m.parameter_size || m.parameters || "Cloud"})
                            </span>
                          </div>
                          <div className="text-[10px] text-[#857969] font-mono">
                            {m.id} •{" "}
                            <span className="capitalize">
                              {m.specialty || (m.specialties && m.specialties[0]) || "general"}
                            </span>
                            {` • ${providerLabel}`}
                          </div>
                        </div>
                      </div>

                      <span className="px-2 py-0.5 rounded text-[10px] uppercase font-mono bg-[#0C0907] border border-white/10 text-[#BFB3A2]">
                        {m.recommended_role}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* API Keys (Bring Your Own Key) */}
          <div className="p-4 rounded-xl bg-[#14100C] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#F4EDE4] flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-[#D4963A]" />
                  <span>API Keys (Bring Your Own Key)</span>
                </h3>
                <p className="text-xs text-[#857969]">
                  Active keys are locked and hidden—everyone can use them, no one can view or change
                  them. Add a key to any open slot below to share it.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveApiKeys}
                disabled={
                  savingKeys ||
                  !Object.values(keyDrafts).some(
                    (v) => typeof v === "string" && v.trim().length > 0
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-[#D4963A] hover:bg-[#E5A94C] disabled:opacity-40 text-[#070605] font-semibold text-xs flex items-center gap-1.5 transition-colors"
              >
                {savingKeys && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{savingKeys ? "Saving..." : "Save API Keys"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {API_KEY_FIELDS.map((field) => {
                const st = keyStatus[field.key];
                const isLocked = Boolean(st?.configured);
                const isVisible = Boolean(visibleKeys[field.key]);
                return (
                  <div key={field.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-medium text-[#BFB3A2] truncate">
                        {field.label}
                      </label>
                      {isLocked && (
                        <span className="flex items-center gap-1 text-[10px] font-medium text-[#90CFA3] shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          <span>Active</span>
                        </span>
                      )}
                    </div>
                    {isLocked ? (
                      <div className="w-full px-2.5 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs text-[#857969] flex items-center justify-between select-none">
                        <span>Connected &amp; Protected</span>
                        <Lock className="w-3.5 h-3.5 text-[#D4963A]" />
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          type={isVisible ? "text" : "password"}
                          value={keyDrafts[field.key] || ""}
                          onChange={(e) =>
                            setKeyDrafts((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder}
                          className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs font-mono text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleKeys((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                          }
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#857969] hover:text-[#F4EDE4]"
                          title={isVisible ? "Hide key" : "Show key"}
                        >
                          {isVisible ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {/* Add New API / Model directly to Chatbox */}
            <div className="pt-3 mt-3 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#F4EDE4] flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-[#D4963A]" />
                    <span>Add New API to Chatbox</span>
                  </div>
                  <p className="text-[11px] text-[#857969]">
                    Connect any OpenAI-compatible API model. Once added, it appears in the Chatbox
                    for everyone while the key stays hidden and locked.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomApi}
                  disabled={
                    addingCustomApi ||
                    !newApiName.trim() ||
                    !newApiModelId.trim() ||
                    !newApiBaseUrl.trim() ||
                    !newApiKey.trim()
                  }
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-[#D4963A] hover:bg-[#E5A94C] disabled:opacity-40 text-[#070605] font-semibold text-xs flex items-center gap-1.5 transition-colors"
                >
                  {addingCustomApi ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Plus className="w-3 h-3" />
                  )}
                  <span>{addingCustomApi ? "Adding..." : "Add API"}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "OpenAI", url: "https://api.openai.com/v1" },
                  { label: "Groq", url: "https://api.groq.com/openai/v1" },
                  { label: "OpenRouter", url: "https://openrouter.ai/api/v1" },
                  { label: "Together", url: "https://api.together.xyz/v1" },
                  { label: "DeepSeek", url: "https://api.deepseek.com/v1" },
                  { label: "Apinex", url: "https://api.apinex.bond/v1" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setNewApiBaseUrl(preset.url)}
                    className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                      newApiBaseUrl === preset.url
                        ? "bg-[#D4963A]/20 border-[#D4963A]/50 text-[#F3C87B]"
                        : "bg-[#0C0907] border-white/10 text-[#857969] hover:text-[#F4EDE4]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newApiName}
                  onChange={(e) => setNewApiName(e.target.value)}
                  placeholder="Display Name (e.g. GPT-4o / Groq Llama)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                />
                <input
                  type="text"
                  value={newApiModelId}
                  onChange={(e) => setNewApiModelId(e.target.value)}
                  placeholder="Model ID (e.g. gpt-4o)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs font-mono text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                />
                <input
                  type="url"
                  value={newApiBaseUrl}
                  onChange={(e) => setNewApiBaseUrl(e.target.value)}
                  placeholder="Base URL (e.g. https://api.openai.com/v1)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs font-mono text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                />
                <div className="relative">
                  <input
                    type={showNewApiKey ? "text" : "password"}
                    value={newApiKey}
                    onChange={(e) => setNewApiKey(e.target.value)}
                    placeholder="API Key (sk-...)"
                    className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 text-xs font-mono text-[#F4EDE4] placeholder-[#857969] focus:outline-none focus:border-[#D4963A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewApiKey((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#857969] hover:text-[#F4EDE4]"
                    title={showNewApiKey ? "Hide key" : "Show key"}
                  >
                    {showNewApiKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {customModels.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {customModels.map((cm) => (
                    <div
                      key={cm.model_id}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0C0907] border border-white/10 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#F4EDE4]">{cm.display_name}</span>
                        <span className="ml-2 font-mono text-[10px] text-[#857969]">
                          {cm.model_id}
                        </span>
                      </div>
                      <span className="flex items-center gap-1 text-[10px] text-[#90CFA3] shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Active &amp; Protected</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Ollama Terminal Setup Command */}
          <div className="p-3.5 rounded-xl bg-[#14100C] border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#F4EDE4] flex items-center gap-1.5 text-xs">
                <HardDrive className="w-3.5 h-3.5 text-[#D4963A]" />
                <span>Starter Trio Download Command</span>
              </span>
              <button
                onClick={copyDownloadCommand}
                className="flex items-center gap-1 text-[11px] text-[#F3C87B] hover:text-[#E5A94C]"
              >
                {copiedCmd ? (
                  <Check className="w-3 h-3 text-[#90CFA3]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedCmd ? "Copied" : "Copy Command"}</span>
              </button>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#070605] border border-white/10 text-[11px] font-mono text-[#BFB3A2] overflow-x-auto">
              ollama pull qwen2.5-coder:7b && ollama pull deepseek-r1:7b && ollama pull llama3.1:8b
            </pre>
          </div>
        </div>

        {/* Account & Database Maintenance */}
        <div className="px-6 py-4 border-t border-white/10 bg-[#0C0907]/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backingUp}
              onClick={async () => {
                setBackingUp(true);
                try {
                  const res = await triggerDatabaseBackup();
                  onNotify?.("success", `Backup created: ${res.backup_path}`);
                } catch (err) {
                  onNotify?.("error", err.message);
                } finally {
                  setBackingUp(false);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14100C] border border-white/10 text-xs text-[#BFB3A2] hover:text-[#F4EDE4] disabled:opacity-50"
            >
              {backingUp ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5 text-[#D4963A]" />
              )}
              <span>Backup Database</span>
            </button>

            {currentUser && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C95B5B]/15 border border-[#C95B5B]/35 text-xs text-[#E58A8A] hover:bg-[#C95B5B]/25"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </button>
            )}
          </div>
        </div>

        {confirmDeleteOpen && (
          <div className="px-6 py-4 bg-[#C95B5B]/10 border-t border-[#C95B5B]/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#E58A8A]">
              Permanently delete account <strong>{currentUser?.email}</strong>? This cannot be
              undone.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-1 rounded-lg bg-[#14100C] text-[#BFB3A2]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={async () => {
                  setDeletingAccount(true);
                  try {
                    await authDeleteAccount(authToken);
                    setConfirmDeleteOpen(false);
                    onAccountDeleted?.();
                    onClose();
                    onNotify?.("success", "Account deleted.");
                  } catch (err) {
                    onNotify?.("error", err.message);
                  } finally {
                    setDeletingAccount(false);
                  }
                }}
                className="px-3 py-1 rounded-lg bg-[#C95B5B] text-white font-semibold disabled:opacity-50"
              >
                {deletingAccount ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-end gap-3 bg-[#0C0907]">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs text-[#BFB3A2] hover:text-[#F4EDE4] hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSaveSettings}
            disabled={saving}
            className="px-5 py-2 rounded-xl bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] font-semibold text-xs transition-colors"
          >
            {saving ? "Saving..." : "Apply Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
