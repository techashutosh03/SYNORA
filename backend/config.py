import os
from pathlib import Path
from pydantic import BaseModel
from dotenv import load_dotenv

# Load repo root .env if present
repo_root = Path(__file__).resolve().parent.parent
env_path = repo_root / ".env"
if env_path.exists():
    load_dotenv(dotenv_path=env_path)

class Settings(BaseModel):
    PROJECT_NAME: str = "SYNORA AI"
    VERSION: str = "0.5.0"
    TAGLINE: str = "Many Minds. One Intelligence. Supercharged by OmniRoute."
    
    # OmniRoute High-Performance AI Router & Proxy Gateway Settings
    OMNIROUTE_BASE_URL: str = os.getenv("OMNIROUTE_BASE_URL", "http://127.0.0.1:20128/v1")
    OMNIROUTE_API_KEY: str = os.getenv("OMNIROUTE_API_KEY", "")
    OMNIROUTE_ENABLED: bool = os.getenv("OMNIROUTE_ENABLED", "true").lower() == "true"
    OMNIROUTE_TIMEOUT_SECONDS: float = float(os.getenv("OMNIROUTE_TIMEOUT_SECONDS", "300.0"))
    OMNIROUTE_FALLBACK_TO_OLLAMA: bool = os.getenv("OMNIROUTE_FALLBACK_TO_OLLAMA", "true").lower() == "true"
    OMNIROUTE_AUTO_START: bool = os.getenv("SYNORA_AUTO_START_OMNIROUTE", "true").lower() == "true"

    # Apinex Cloud Provider Settings (GLM & DeepSeek V4 series)
    APINEX_BASE_URL: str = os.getenv("APINEX_BASE_URL", "https://api.apinex.bond/v1")
    APINEX_API_KEY: str = os.getenv("APINEX_API_KEY", "")
    APINEX_KEY_GLM_5_3: str = os.getenv("APINEX_KEY_GLM_5_3", "")
    APINEX_KEY_DEEPSEEK_V4_1_FLASH: str = os.getenv("APINEX_KEY_DEEPSEEK_V4_1_FLASH", "")
    APINEX_KEY_DEEPSEEK_V4_FLASH: str = os.getenv("APINEX_KEY_DEEPSEEK_V4_FLASH", "")
    APINEX_KEY_DEEPSEEK_V4_PRO: str = os.getenv("APINEX_KEY_DEEPSEEK_V4_PRO", "")
    APINEX_KEY_MUSE_SPARK_1_3: str = os.getenv("APINEX_KEY_MUSE_SPARK_1_3", "")
    APINEX_KEY_GEMINI_4_HYDROGEN: str = os.getenv("APINEX_KEY_GEMINI_4_HYDROGEN", "")
    APINEX_KEY_GEMINI_3_8_FLASH: str = os.getenv("APINEX_KEY_GEMINI_3_8_FLASH", "")
    APINEX_KEY_QWEN_3_8_MAX: str = os.getenv("APINEX_KEY_QWEN_3_8_MAX", "")

    def get_apinex_key(self, model_id: str) -> str:
        """Returns the model-specific Apinex API key if configured."""
        mapping = {
            "free/glm-5.3": self.APINEX_KEY_GLM_5_3 or self.APINEX_API_KEY,
            "glm-5.3": self.APINEX_KEY_GLM_5_3 or self.APINEX_API_KEY,
            "free/glm-5.3-flash": self.APINEX_API_KEY,
            "glm-5.3-flash": self.APINEX_API_KEY,
            "free/deepseek-v4.1-flash": self.APINEX_KEY_DEEPSEEK_V4_1_FLASH or self.APINEX_API_KEY,
            "deepseek-v4.1-flash": self.APINEX_KEY_DEEPSEEK_V4_1_FLASH or self.APINEX_API_KEY,
            "free/deepseek-v4-flash-0731": self.APINEX_KEY_DEEPSEEK_V4_FLASH or self.APINEX_API_KEY,
            "deepseek-v4-flash": self.APINEX_KEY_DEEPSEEK_V4_FLASH or self.APINEX_API_KEY,
            "free/deepseek-v4-pro-0813": self.APINEX_KEY_DEEPSEEK_V4_PRO or self.APINEX_API_KEY,
            "deepseek-v4-pro": self.APINEX_KEY_DEEPSEEK_V4_PRO or self.APINEX_API_KEY,
            "free/muse-spark-1.3": self.APINEX_KEY_MUSE_SPARK_1_3 or self.APINEX_API_KEY,
            "muse-spark-1.3": self.APINEX_KEY_MUSE_SPARK_1_3 or self.APINEX_API_KEY,
            "free/gemini-4-hydrogen": self.APINEX_KEY_GEMINI_4_HYDROGEN or self.APINEX_API_KEY,
            "gemini-4-hydrogen": self.APINEX_KEY_GEMINI_4_HYDROGEN or self.APINEX_API_KEY,
            "free/gemini-3.8-flash": self.APINEX_KEY_GEMINI_3_8_FLASH or self.APINEX_API_KEY,
            "gemini-3.8-flash": self.APINEX_KEY_GEMINI_3_8_FLASH or self.APINEX_API_KEY,
            "free/qwen-3.8-max": self.APINEX_KEY_QWEN_3_8_MAX or self.APINEX_API_KEY,
            "qwen-3.8-max": self.APINEX_KEY_QWEN_3_8_MAX or self.APINEX_API_KEY,
        }
        return mapping.get(model_id, "")

    # Routing & Provider Strategy ("auto", "omniroute", "ollama", "hybrid")
    DEFAULT_PROVIDER: str = os.getenv("SYNORA_DEFAULT_PROVIDER", "auto")
    DEFAULT_CLAW_MODEL: str = os.getenv("DEFAULT_CLAW_MODEL", "auto")

    # Ollama settings optimized for Apple Silicon M2 (16GB RAM)
    OLLAMA_BASE_URL: str = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
    OLLAMA_KEEP_ALIVE: int = int(os.getenv("OLLAMA_KEEP_ALIVE", "0"))  # 0 unloads immediately from VRAM
    OLLAMA_TIMEOUT_SECONDS: float = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "300.0"))
    
    # M2 Memory Safeguards
    MAX_LOADED_MODELS: int = 1
    ENFORCE_SEQUENTIAL_ORCHESTRATION: bool = True
    
    # Development & Graceful Fallback Inference: Simulation enabled when offline
    ALLOW_SIMULATION: bool = os.getenv("SYNORA_ALLOW_SIMULATION", "true").lower() == "true"
    
    # Defaults
    DEFAULT_STARTER_TRIO: list[str] = [
        "qwen2.5-coder:7b",
        "deepseek-r1:7b",
        "llama3.1:8b"
    ]

settings = Settings()
