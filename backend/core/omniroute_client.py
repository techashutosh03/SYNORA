import os
import time
import json
import httpx
from typing import Dict, Any, List, Optional, AsyncGenerator
from pydantic import BaseModel

from backend.config import settings

# Battle-tested cloud models exposed through OmniRoute with zero API key configuration needed
VERIFIED_FREE_MODELS: List[str] = [
    "ddgw/claude-haiku-4-5",     # Anthropic Claude 4.5 Haiku
    "ddgw/gpt-5.4-mini",         # OpenAI GPT-5.4 Mini
    "ddgw/gpt-5.6-luna",         # OpenAI GPT-5.6 Luna
    "ddgw/mistral-small-2603",   # Mistral Small 4
    "ddgw/tinfoil/gpt-oss-120b", # Open-source 120B reasoning model
    "ddgw/tinfoil/gemma4-31b",   # Google Gemma 4 31B
]

# Canonical mapping from SYNORA generic/role identifiers to exact OmniRoute models
MODEL_ALIAS_MAP: Dict[str, str] = {
    # Auto & general combos
    "omniroute-auto": "ddgw/claude-haiku-4-5",
    "omniroute": "ddgw/claude-haiku-4-5",
    "auto": "ddgw/claude-haiku-4-5",
    "auto/chat": "ddgw/claude-haiku-4-5",
    "auto/best-chat": "ddgw/claude-haiku-4-5",
    "auto/best-fast": "ddgw/gpt-5.4-mini",
    "auto/fast": "ddgw/gpt-5.4-mini",
    "auto/coding": "ddgw/gpt-5.4-mini",
    "auto/best-coding": "ddgw/gpt-5.4-mini",
    "auto/reasoning": "ddgw/claude-haiku-4-5",
    "auto/best-reasoning": "ddgw/claude-haiku-4-5",
    "auto/best-free": "ddgw/claude-haiku-4-5",

    # Flagship aliases
    "omniroute-claude": "ddgw/claude-haiku-4-5",
    "omniroute-claude-3.5-sonnet": "ddgw/claude-haiku-4-5",
    "omniroute-gpt": "ddgw/gpt-5.4-mini",
    "omniroute-gpt-4o": "ddgw/gpt-5.4-mini",
    "omniroute-mistral": "ddgw/mistral-small-2603",
    "omniroute-gemma": "ddgw/tinfoil/gemma4-31b",
    "omniroute-deepseek-v3": "ddgw/tinfoil/gpt-oss-120b",
    "omniroute-llama-3.3-70b": "ddgw/tinfoil/gpt-oss-120b",

    # Apinex Cloud Models
    "glm-5.3": "free/glm-5.3",
    "GLM 5.3": "free/glm-5.3",
    "glm-5.3-flash": "free/glm-5.3-flash",
    "GLM-5.3 Flash": "free/glm-5.3-flash",
    "apinex/glm-5.3-flash": "free/glm-5.3-flash",
    "deepseek-v4.1-flash": "free/deepseek-v4.1-flash",
    "DeepSeek V4.1 Flash 1017": "free/deepseek-v4.1-flash",
    "deepseek-v4-flash": "free/deepseek-v4-flash-0731",
    "DeepSeek V4 Flash": "free/deepseek-v4-flash-0731",
    "deepseek-v4-pro": "free/deepseek-v4-pro-0813",
    "DeepSeek V4 Pro": "free/deepseek-v4-pro-0813",
    "muse-spark-1.3": "free/muse-spark-1.3",
    "Muse Spark 1.3": "free/muse-spark-1.3",
    "gemini-4-hydrogen": "free/gemini-4-hydrogen",
    "Gemini 4 Hydrogen": "free/gemini-4-hydrogen",
    "gemini-3.8-flash": "free/gemini-3.8-flash",
    "Gemini 3.8 Flash": "free/gemini-3.8-flash",
    "qwen-3.8-max": "free/qwen-3.8-max",
    "Qwen 3.8 MAX": "free/qwen-3.8-max",

    # Local Ollama model redirects when routing through OmniRoute
    "qwen2.5-coder:7b": "ddgw/gpt-5.4-mini",
    "qwen2.5-coder:1.5b": "ddgw/gpt-5.4-mini",
    "deepseek-r1:7b": "ddgw/claude-haiku-4-5",
    "deepseek-r1:1.5b": "ddgw/claude-haiku-4-5",
    "llama3.2:3b": "ddgw/claude-haiku-4-5",
    "llama3.2:1b": "ddgw/claude-haiku-4-5",
    "mistral:7b": "ddgw/mistral-small-2603",
    "gemma2:2b": "ddgw/tinfoil/gemma4-31b",
    "phi3.5:3.8b": "ddgw/gpt-5.4-mini",
}

class OmniRouteClient:
    """
    Client for OmniRoute High-Performance AI Router & Proxy Gateway.
    Enables SYNORA to leverage 376+ LLM providers, auto-fallbacks, circuit breakers,
    and intelligent multi-model combo routing via standard OpenAI-compatible endpoints.
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout: Optional[float] = None
    ):
        self._base_url = base_url
        self._api_key = api_key
        self._timeout = timeout

    @property
    def base_url(self) -> str:
        return (self._base_url or settings.OMNIROUTE_BASE_URL).rstrip("/")

    @property
    def api_key(self) -> str:
        return self._api_key if self._api_key is not None else settings.OMNIROUTE_API_KEY

    @property
    def timeout(self) -> float:
        return self._timeout if self._timeout is not None else settings.OMNIROUTE_TIMEOUT_SECONDS

    def _headers(self) -> Dict[str, str]:
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "SYNORA-AI-Agent/0.5.0 (OmniRoute-Integrated)"
        }
        key = self.api_key or settings.OMNIROUTE_API_KEY
        if key:
            headers["Authorization"] = f"Bearer {key}"
        return headers

    def resolve_model(self, model: str) -> str:
        """Resolves alias or generic model ID to concrete OmniRoute model."""
        if not model:
            return VERIFIED_FREE_MODELS[0]
        return MODEL_ALIAS_MAP.get(model, model)

    async def check_health(self) -> Dict[str, Any]:
        """Checks if OmniRoute gateway is running and returns available models count."""
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                res = await client.get(f"{self.base_url}/models", headers=self._headers())
                if res.status_code == 200:
                    data = res.json()
                    models_list = data.get("data", []) or data.get("models", [])
                    ids = [m.get("id") for m in models_list if isinstance(m, dict) and "id" in m]
                    return {
                        "status": "connected",
                        "online": True,
                        "base_url": self.base_url,
                        "models_count": len(ids),
                        "models": ids
                    }
                if res.status_code == 401:
                    # OmniRoute is online; /v1/models requires auth, while free ddgw/* models work on /v1/chat/completions
                    return {
                        "status": "connected",
                        "online": True,
                        "base_url": self.base_url,
                        "models_count": len(VERIFIED_FREE_MODELS),
                        "models": list(VERIFIED_FREE_MODELS),
                        "auth_required_for_catalog": True,
                    }
                return {
                    "status": "error",
                    "online": False,
                    "status_code": res.status_code,
                    "message": f"OmniRoute returned HTTP {res.status_code}: {res.text[:150]}"
                }
        except httpx.ConnectError:
            return {
                "status": "disconnected",
                "online": False,
                "message": f"Could not connect to OmniRoute at {self.base_url}. Ensure OmniRoute is running ('npm run dev')."
            }
        except Exception as e:
            return {
                "status": "error",
                "online": False,
                "message": f"{type(e).__name__}: {str(e)}"
            }

    async def list_models(self) -> List[Dict[str, Any]]:
        """Fetches all models exposed by OmniRoute."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.get(f"{self.base_url}/models", headers=self._headers())
                if res.status_code == 200:
                    data = res.json()
                    return data.get("data", []) or data.get("models", [])
        except Exception:
            pass
        return []

    def _target_endpoint_and_headers(self, target_model: str) -> tuple[str, Dict[str, str]]:
        """Routes custom user-added APIs or Apinex models directly using their configured API key."""
        try:
            from backend.database.sqlite import get_custom_api_model_secret
            custom = get_custom_api_model_secret(target_model)
            if custom and custom.get("api_key"):
                headers = {
                    "Content-Type": "application/json",
                    "User-Agent": "SYNORA-AI-Agent/0.5.0 (Custom-API)",
                    "Authorization": f"Bearer {custom['api_key']}",
                }
                return custom["base_url"].rstrip("/"), headers
        except Exception:
            pass

        apx_key = settings.get_apinex_key(target_model)
        if apx_key:
            headers = {
                "Content-Type": "application/json",
                "User-Agent": "SYNORA-AI-Agent/0.5.0 (Apinex-Direct)",
                "Authorization": f"Bearer {apx_key}",
            }
            return settings.APINEX_BASE_URL.rstrip("/"), headers
        return self.base_url, self._headers()

    async def _post_chat(
        self,
        client: httpx.AsyncClient,
        target_model: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[str] = None,
        temperature: Optional[float] = None,
        stream: bool = False
    ) -> httpx.Response:
        payload: Dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "stream": stream
        }
        if tools:
            payload["tools"] = tools
            payload["tool_choice"] = tool_choice or "auto"
        if temperature is not None:
            payload["temperature"] = temperature

        endpoint_base, headers = self._target_endpoint_and_headers(target_model)
        return await client.post(
            f"{endpoint_base}/chat/completions",
            json=payload,
            headers=headers
        )

    async def chat_completion(
        self,
        model: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[str] = None,
        temperature: Optional[float] = None,
        stream: bool = False
    ) -> Dict[str, Any]:
        """
        Executes a chat completion through OmniRoute's /v1/chat/completions.
        Automatically resolves model aliases and handles transparent fallback across
        OmniRoute's flagship provider pool so requests never fail unexpectedly.
        """
        start = time.perf_counter()
        target_model = self.resolve_model(model)

        # Candidates to try in sequence: target model first, then verified free fallbacks
        candidates: List[str] = [target_model]
        for fb in VERIFIED_FREE_MODELS:
            if fb not in candidates:
                candidates.append(fb)

        last_error: Optional[str] = None
        last_status_code: Optional[int] = None

        for idx, candidate in enumerate(candidates):
            try:
                async with httpx.AsyncClient(timeout=self.timeout) as client:
                    resp = await self._post_chat(
                        client=client,
                        target_model=candidate,
                        messages=messages,
                        tools=tools,
                        tool_choice=tool_choice,
                        temperature=temperature,
                        stream=stream
                    )
                    elapsed_ms = (time.perf_counter() - start) * 1000

                    if resp.status_code == 200:
                        data = resp.json()
                        choices = data.get("choices", [])
                        msg = choices[0].get("message", {}) if choices else {}
                        content = msg.get("content", "") or ""
                        tool_calls = msg.get("tool_calls", []) or []
                        return {
                            "success": True,
                            "content": content,
                            "tool_calls": tool_calls,
                            "raw": data,
                            "elapsed_ms": elapsed_ms,
                            "provider": "omniroute",
                            "model": candidate,
                            "requested_model": model
                        }
                    else:
                        last_status_code = resp.status_code
                        last_error = f"OmniRoute HTTP {resp.status_code}: {resp.text}"
                        # If unknown model (400) or upstream provider issue (502/503), try next fallback candidate
                        if resp.status_code in (400, 404, 500, 502, 503) and idx < len(candidates) - 1:
                            continue
            except httpx.ConnectError:
                # Connection refused - OmniRoute might be down or booting
                elapsed_ms = (time.perf_counter() - start) * 1000
                # Try auto-booting OmniRoute if managed
                try:
                    from backend.core.omniroute_process import omniroute_process_manager
                    if await omniroute_process_manager.ensure_online_async(wait_seconds=6.0):
                        # Retry once with target_model
                        async with httpx.AsyncClient(timeout=self.timeout) as retry_client:
                            retry_resp = await self._post_chat(
                                client=retry_client,
                                target_model=target_model,
                                messages=messages,
                                tools=tools,
                                tool_choice=tool_choice,
                                temperature=temperature,
                                stream=stream
                            )
                            if retry_resp.status_code == 200:
                                data = retry_resp.json()
                                choices = data.get("choices", [])
                                msg = choices[0].get("message", {}) if choices else {}
                                return {
                                    "success": True,
                                    "content": msg.get("content", "") or "",
                                    "tool_calls": msg.get("tool_calls", []) or [],
                                    "raw": data,
                                    "elapsed_ms": (time.perf_counter() - start) * 1000,
                                    "provider": "omniroute",
                                    "model": target_model,
                                    "requested_model": model
                                }
                except Exception:
                    pass

                return {
                    "success": False,
                    "content": "",
                    "tool_calls": [],
                    "error": f"Connection refused to OmniRoute at {self.base_url}. Ensure OmniRoute is running ('npm run dev').",
                    "is_connection_error": True,
                    "elapsed_ms": elapsed_ms,
                    "provider": "omniroute"
                }
            except Exception as e:
                elapsed_ms = (time.perf_counter() - start) * 1000
                last_error = f"{type(e).__name__}: {str(e)}"
                if idx < len(candidates) - 1:
                    continue

        elapsed_ms = (time.perf_counter() - start) * 1000
        return {
            "success": False,
            "content": "",
            "tool_calls": [],
            "error": last_error or "Unknown OmniRoute error",
            "status_code": last_status_code,
            "elapsed_ms": elapsed_ms,
            "provider": "omniroute",
            "model": target_model
        }

    async def generate_image(
        self,
        model: str,
        prompt: str,
        size: str = "1024x1024"
    ) -> Dict[str, Any]:
        """Generates an image via OmniRoute's /v1/images/generations endpoint."""
        start = time.perf_counter()
        payload = {"model": model, "prompt": prompt, "size": size, "n": 1}
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                res = await client.post(
                    f"{self.base_url}/images/generations",
                    json=payload,
                    headers=self._headers(),
                )
                elapsed_ms = (time.perf_counter() - start) * 1000
                if res.status_code == 200:
                    data = res.json()
                    items = data.get("data", [])
                    first = items[0] if items else {}
                    url = first.get("url")
                    b64 = first.get("b64_json")
                    if b64 and not url:
                        url = f"data:image/png;base64,{b64}"
                    return {
                        "success": True,
                        "media_type": "image",
                        "url": url,
                        "model": model,
                        "elapsed_ms": elapsed_ms,
                    }
                return {
                    "success": False,
                    "error": f"Image API HTTP {res.status_code}: {res.text[:250]}",
                    "status_code": res.status_code,
                    "elapsed_ms": elapsed_ms,
                }
        except Exception as exc:
            return {"success": False, "error": f"{type(exc).__name__}: {exc}"}

    async def generate_video(
        self,
        model: str,
        prompt: str
    ) -> Dict[str, Any]:
        """Generates a video via OmniRoute's /v1/videos/generations endpoint."""
        start = time.perf_counter()
        payload = {"model": model, "prompt": prompt}
        try:
            async with httpx.AsyncClient(timeout=180.0) as client:
                res = await client.post(
                    f"{self.base_url}/videos/generations",
                    json=payload,
                    headers=self._headers(),
                )
                elapsed_ms = (time.perf_counter() - start) * 1000
                if res.status_code == 200:
                    data = res.json()
                    items = data.get("data", [])
                    first = items[0] if items else {}
                    url = first.get("url") or data.get("url") or data.get("video_url")
                    return {
                        "success": True,
                        "media_type": "video",
                        "url": url,
                        "model": model,
                        "elapsed_ms": elapsed_ms,
                    }
                return {
                    "success": False,
                    "error": f"Video API HTTP {res.status_code}: {res.text[:250]}",
                    "status_code": res.status_code,
                    "elapsed_ms": elapsed_ms,
                }
        except Exception as exc:
            return {"success": False, "error": f"{type(exc).__name__}: {exc}"}

omniroute_client = OmniRouteClient()
