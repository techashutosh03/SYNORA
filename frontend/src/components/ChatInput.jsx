import React, { useState, useRef, useEffect } from "react";
import {
  Send,
  Square,
  Layers,
  Cpu,
  Zap,
  Paperclip,
  Mic,
  MicOff,
  X,
  FileText,
  FileCode,
  Film,
  File,
} from "lucide-react";
import { fetchCustomModels } from "../services/api";

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export default function ChatInput({
  onSendMessage,
  isGenerating,
  onStopGeneration,
  isSimulated,
  onToggleSimulation,
  selectedPreset,
  setSelectedPreset,
  selectedModel = "ddgw/claude-haiku-4-5",
  setSelectedModel,
}) {
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [customModels, setCustomModels] = useState([]);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const recognitionRef = useRef(null);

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

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const toggleVoiceCommand = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert(
        "Voice recognition is not supported in this browser. Please use Chrome, Edge, or Safari."
      );
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;

    const basePrompt = prompt ? `${prompt.trim()} ` : "";

    recognition.onresult = (event) => {
      let transcript = "";
      let isFinal = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          isFinal = true;
        }
      }
      const combined = (basePrompt + transcript).trim();
      setPrompt(combined);

      if (isFinal && combined) {
        setIsListening(false);
        onSendMessage(combined, attachments);
        setPrompt("");
        setAttachments([]);
      }
    };

    recognition.onerror = () => {
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [prompt]);

  const processFile = async (file) => {
    const isImage =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name);
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(file.name);
    const isCodeOrMarkdown =
      file.type.startsWith("text/") ||
      /\.(md|txt|py|js|ts|jsx|tsx|json|csv|html|css|yaml|yml|sh|sql|rs|go|c|cpp|h)$/i.test(
        file.name
      );

    let category = "document";
    if (isImage) category = "image";
    else if (isVideo) category = "video";
    else if (file.name.endsWith(".md")) category = "markdown";
    else if (isCodeOrMarkdown) category = "code";

    return new Promise((resolve) => {
      const reader = new FileReader();

      if (isCodeOrMarkdown && !isImage) {
        reader.onload = (e) => {
          resolve({
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            name: file.name,
            size: file.size,
            type: file.type || "text/plain",
            category,
            text_content: e.target.result,
            content: e.target.result,
          });
        };
        reader.readAsText(file);
      } else {
        reader.onload = (e) => {
          resolve({
            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            name: file.name,
            size: file.size,
            type: file.type || (isVideo ? "video/mp4" : "image/png"),
            category,
            data_url: e.target.result,
            content: e.target.result,
          });
        };
        reader.readAsDataURL(file);
      }
    });
  };

  const handleFilesAdded = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const newItems = [];
    for (let i = 0; i < fileList.length; i++) {
      try {
        const item = await processFile(fileList[i]);
        newItems.push(item);
      } catch (err) {
        console.error("Failed reading file:", fileList[i].name, err);
      }
    }
    setAttachments((prev) => [...prev, ...newItems]);
  };

  const handleFileChange = (e) => {
    handleFilesAdded(e.target.files);
    e.target.value = "";
  };

  const handleRemoveAttachment = (id) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFilesAdded(e.dataTransfer.files);
    }
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if ((!prompt.trim() && attachments.length === 0) || isGenerating) return;

    onSendMessage(prompt.trim(), attachments);
    setPrompt("");
    setAttachments([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      className="w-full"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        className="hidden"
        accept="*/*"
      />

      <div
        className={`glass-input rounded-2xl p-2.5 transition-all relative ${
          isDragging ? "border-[#D4963A] bg-[#1C1610] ring-2 ring-[#D4963A]/30" : ""
        }`}
      >
        {/* Compact Mode, Model Selector & Simulation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1.5 pb-2 border-b border-white/10 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#D4963A]" />
              <select
                value={selectedPreset}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedPreset(next);
                  if (setSelectedModel) {
                    if (next === "image") setSelectedModel("pollinations/flux");
                    else if (next === "video") setSelectedModel("veo-free/veo");
                    else if (
                      selectedModel?.startsWith("pollinations/") ||
                      selectedModel?.startsWith("veo") ||
                      selectedModel?.startsWith("fal-ai/") ||
                      selectedModel?.startsWith("openai/gpt-image")
                    ) {
                      setSelectedModel("ddgw/claude-haiku-4-5");
                    }
                  }
                }}
                className="bg-[#0C0907] border border-white/10 text-[#F4EDE4] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#D4963A]"
                aria-label="Mode"
              >
                <option value="auto">Direct Chat</option>
                <option value="agent">Claw Code Agent</option>
                <option value="image">Image Generation</option>
                <option value="video">Video Generation</option>
              </select>
            </div>

            {setSelectedModel && (
              <div className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[#D4963A]" />
                {selectedPreset === "image" ? (
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="bg-[#0C0907] border border-white/10 text-[#F4EDE4] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#D4963A] max-w-[220px]"
                    aria-label="Select Image Model"
                  >
                    <optgroup label="OmniRoute Image Models">
                      <option value="pollinations/flux">Flux Schnell (Pollinations)</option>
                      <option value="pollinations/klein">FLUX.2 Klein 4B</option>
                      <option value="pollinations/zimage">Z-Image Turbo</option>
                      <option value="pollinations/qwen-image">Qwen Image Plus</option>
                      <option value="pollinations/gpt-image-2">GPT Image 2</option>
                      <option value="openai/gpt-image-1">GPT Image 1 (OpenAI)</option>
                      <option value="fal-ai/flux-2-pro">FLUX.2 Pro (Fal)</option>
                      <option value="fal-ai/ideogram/v3">Ideogram V3 (Fal)</option>
                    </optgroup>
                  </select>
                ) : selectedPreset === "video" ? (
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="bg-[#0C0907] border border-white/10 text-[#F4EDE4] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#D4963A] max-w-[220px]"
                    aria-label="Select Video Model"
                  >
                    <optgroup label="OmniRoute Video Models">
                      <option value="veo-free/veo">VEO 3.1 (Free)</option>
                      <option value="veo-free/seedance">Seedance (Free)</option>
                      <option value="veo-3.1-generate-001">Veo 3.1 (Vertex)</option>
                      <option value="veo-3.1-fast-generate-001">Veo 3.1 Fast (Vertex)</option>
                      <option value="fal-ai/veo3.1/lite">Veo 3.1 Lite (Fal)</option>
                      <option value="xai/grok-imagine-video/text-to-video">
                        Grok Imagine Video
                      </option>
                      <option value="agnes/agnes-video-2.5-flash">Agnes Video 2.5 Flash</option>
                    </optgroup>
                  </select>
                ) : (
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="bg-[#0C0907] border border-white/10 text-[#F4EDE4] text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#D4963A] max-w-[230px]"
                    aria-label="Select Model"
                    title="Select model"
                  >
                    {customModels.length > 0 && (
                      <optgroup label="Custom Added APIs">
                        {customModels.map((cm) => (
                          <option key={cm.model_id} value={cm.model_id}>
                            {cm.display_name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="OmniRoute Free (Active)">
                      <option value="ddgw/claude-haiku-4-5">Claude 4.5 Haiku</option>
                      <option value="ddgw/gpt-5.4-mini">GPT-5.4 Mini</option>
                      <option value="ddgw/gpt-5.6-luna">GPT-5.6 Luna</option>
                      <option value="ddgw/mistral-small-2603">Mistral Small 4</option>
                      <option value="ddgw/tinfoil/gpt-oss-120b">GPT-OSS 120B</option>
                      <option value="ddgw/tinfoil/gemma4-31b">Gemma 4 31B</option>
                    </optgroup>
                    <optgroup label="OmniRoute Playground (Free w/ Chromium)">
                      <option value="cfp/zai-org/glm-5.2">GLM 5.2 (Cloudflare)</option>
                      <option value="cfp/moonshotai/kimi-k2.7-code">Kimi K2.7 Code</option>
                      <option value="cfp/deepseek-ai/deepseek-v4-pro-0813">DeepSeek V4 Pro</option>
                      <option value="cfp/deepseek-ai/deepseek-v4-flash-0731">
                        DeepSeek V4 Flash
                      </option>
                      <option value="cfp/qwen/qwen2.5-coder-32b-instruct">
                        Qwen 2.5 Coder 32B
                      </option>
                      <option value="cfp/meta-llama/llama-3.3-70b-instruct-fp8-fast">
                        Llama 3.3 70B
                      </option>
                      <option value="cfp/nvidia/nemotron-3-120b-a12b">Nemotron 3 120B</option>
                      <option value="cfp/google/gemma-4-26b-a4b-it">Gemma 4 26B</option>
                    </optgroup>
                    <optgroup label="Apinex Cloud">
                      <option value="free/muse-spark-1.3">Muse Spark 1.3</option>
                      <option value="free/gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                      <option value="free/gemini-3.8-flash">Gemini 3.8 Flash</option>
                      <option value="free/qwen-3.8-max">Qwen 3.8 MAX</option>
                      <option value="free/deepseek-v4-pro-0813">DeepSeek V4 Pro</option>
                      <option value="free/glm-5.3">GLM 5.3</option>
                      <option value="free/glm-5.3-flash">GLM-5.3 Flash</option>
                      <option value="free/deepseek-v4.1-flash">DeepSeek V4.1 Flash 1017</option>
                      <option value="free/deepseek-v4-flash-0731">DeepSeek V4 Flash</option>
                    </optgroup>
                    <optgroup label="Local Ollama">
                      <option value="qwen2.5-coder:7b">Qwen 2.5 Coder 7B</option>
                      <option value="deepseek-r1:7b">DeepSeek R1 7B</option>
                      <option value="llama3.1:8b">Llama 3.1 8B</option>
                    </optgroup>
                  </select>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleSimulation}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors border ${
              isSimulated
                ? "bg-[#D4963A]/15 text-[#F3C87B] border-[#D4963A]/40"
                : "bg-[#0C0907] text-[#857969] hover:text-[#F4EDE4] border-white/10"
            }`}
            title="Toggle Simulation Mode"
          >
            <Zap className={`w-3 h-3 ${isSimulated ? "text-[#D4963A]" : "text-[#857969]"}`} />
            <span>{isSimulated ? "Simulation" : "Live"}</span>
          </button>
        </div>

        {/* Attachment Chips */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-1.5 py-2 border-b border-white/10 max-h-36 overflow-y-auto">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 bg-[#0C0907] border border-[#D4963A]/30 rounded-lg px-2.5 py-1.5 text-xs text-[#F4EDE4]"
              >
                {att.category === "image" && att.data_url ? (
                  <img
                    src={att.data_url}
                    alt={att.name}
                    className="w-6 h-6 rounded object-cover border border-white/10"
                  />
                ) : att.category === "video" ? (
                  <Film className="w-4 h-4 text-[#C95B5B] shrink-0" />
                ) : att.category === "markdown" ? (
                  <FileText className="w-4 h-4 text-[#5FA876] shrink-0" />
                ) : att.category === "code" ? (
                  <FileCode className="w-4 h-4 text-[#E5A94C] shrink-0" />
                ) : (
                  <File className="w-4 h-4 text-[#D4963A] shrink-0" />
                )}

                <div className="flex flex-col min-w-0">
                  <span className="truncate max-w-[140px] font-medium text-[11px]">{att.name}</span>
                  <span className="text-[9px] text-[#857969]">{formatFileSize(att.size)}</span>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(att.id)}
                  className="text-[#857969] hover:text-[#C95B5B] p-0.5 rounded transition-colors"
                  title="Remove attachment"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Text Input Row */}
        <div className="flex items-end gap-2 pt-2 px-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-[#0C0907] hover:bg-[#1C1610] text-[#BFB3A2] hover:text-[#F3C87B] transition-colors shrink-0 flex items-center justify-center border border-white/10 hover:border-[#D4963A]/40"
            title="Attach file"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={toggleVoiceCommand}
            disabled={isGenerating}
            className={`p-2.5 rounded-xl transition-colors shrink-0 flex items-center justify-center border ${
              isListening
                ? "bg-[#C95B5B]/20 border-[#C95B5B] text-[#E58A8A]"
                : "bg-[#0C0907] hover:bg-[#1C1610] border-white/10 hover:border-[#D4963A]/40 text-[#BFB3A2] hover:text-[#F3C87B]"
            }`}
            title={isListening ? "Stop voice command" : "Voice command"}
            id="btn-voice-command"
          >
            {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? "Listening... speak your command"
                : "Ask anything, use voice, or drop files here..."
            }
            className="flex-1 bg-transparent text-[#F4EDE4] placeholder-[#857969] text-sm resize-none focus:outline-none max-h-48 leading-relaxed py-1.5 px-1"
            disabled={isGenerating}
          />

          {isGenerating ? (
            <button
              onClick={onStopGeneration}
              className="p-2.5 rounded-xl bg-[#C95B5B] hover:opacity-90 text-white transition-opacity shrink-0 flex items-center justify-center"
              title="Stop Generation"
            >
              <Square className="w-4 h-4 fill-white" />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!prompt.trim() && attachments.length === 0}
              className={`p-2.5 rounded-xl transition-all shrink-0 flex items-center justify-center ${
                prompt.trim() || attachments.length > 0
                  ? "bg-[#D4963A] hover:bg-[#E5A94C] text-[#070605] active:scale-95"
                  : "bg-[#1C1610] text-[#857969] cursor-not-allowed"
              }`}
              title="Send message"
              id="btn-send-message"
            >
              <Send className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
