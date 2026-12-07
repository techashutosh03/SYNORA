import sqlite3
import json
import os
import uuid
import re
from typing import List, Dict, Any, Optional

DB_FILE = os.path.join(os.path.dirname(__file__), "synora.db")

def init_db():
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT DEFAULT 'default',
            turn_index INTEGER DEFAULT 0,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            user_prompt TEXT NOT NULL,
            final_response TEXT NOT NULL,
            task_type TEXT,
            complexity TEXT,
            models_used TEXT,
            total_time_ms REAL,
            memory_rss_mb REAL DEFAULT 0.0,
            orchestration_trace TEXT
        )
    """)
    # Check for existing table schema and migrate missing columns
    cursor.execute("PRAGMA table_info(chat_history)")
    existing_cols = {row[1] for row in cursor.fetchall()}
    
    if "session_id" not in existing_cols:
        cursor.execute("ALTER TABLE chat_history ADD COLUMN session_id TEXT DEFAULT 'default'")
    if "turn_index" not in existing_cols:
        cursor.execute("ALTER TABLE chat_history ADD COLUMN turn_index INTEGER DEFAULT 0")
    if "memory_rss_mb" not in existing_cols:
        cursor.execute("ALTER TABLE chat_history ADD COLUMN memory_rss_mb REAL DEFAULT 0.0")

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_session_id ON chat_history(session_id)")

    # Approvals table for cross-worker durable approvals
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pending_approvals (
            action_id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            user_id TEXT DEFAULT 'default_user',
            workspace_root TEXT DEFAULT '.',
            tool_name TEXT NOT NULL,
            arguments TEXT,
            reason TEXT,
            diff_preview TEXT,
            command_preview TEXT,
            status TEXT DEFAULT 'pending',
            created_at REAL NOT NULL,
            expires_at REAL NOT NULL
        )
    """)
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_approval_session ON pending_approvals(session_id)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_approval_status ON pending_approvals(status)")

    cursor.execute("PRAGMA table_info(pending_approvals)")
    pa_cols = {row[1] for row in cursor.fetchall()}
    if "user_id" not in pa_cols:
        cursor.execute("ALTER TABLE pending_approvals ADD COLUMN user_id TEXT DEFAULT 'default_user'")

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_api_keys (
            key_name TEXT PRIMARY KEY,
            key_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS custom_api_models (
            model_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    if "workspace_root" not in pa_cols:
        cursor.execute("ALTER TABLE pending_approvals ADD COLUMN workspace_root TEXT DEFAULT '.'")
    if "diff_preview" not in pa_cols:
        cursor.execute("ALTER TABLE pending_approvals ADD COLUMN diff_preview TEXT")
    if "command_preview" not in pa_cols:
        cursor.execute("ALTER TABLE pending_approvals ADD COLUMN command_preview TEXT")

    # Routing telemetry table to measure routing accuracy and track overrides
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS routing_telemetry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            prompt TEXT NOT NULL,
            selected_workflow TEXT NOT NULL,
            confidence REAL NOT NULL,
            reason TEXT,
            user_override TEXT,
            is_correct INTEGER DEFAULT 1,
            feedback_weight REAL DEFAULT 1.0,
            feedback_timestamp DATETIME,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_routing_session ON routing_telemetry(session_id)")

    cursor.execute("PRAGMA table_info(routing_telemetry)")
    rt_cols = {row[1] for row in cursor.fetchall()}
    if "feedback_weight" not in rt_cols:
        cursor.execute("ALTER TABLE routing_telemetry ADD COLUMN feedback_weight REAL DEFAULT 1.0")
    if "feedback_timestamp" not in rt_cols:
        cursor.execute("ALTER TABLE routing_telemetry ADD COLUMN feedback_timestamp DATETIME")

    # Model tool-calling success rate metrics
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS model_tool_metrics (
            model_id TEXT PRIMARY KEY,
            calls_attempted INTEGER DEFAULT 0,
            calls_succeeded INTEGER DEFAULT 0,
            success_rate REAL DEFAULT 1.0,
            last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Conversation sessions metadata table for auto-naming and persistent titles
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS conversation_sessions (
            session_id TEXT PRIMARY KEY,
            title TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_conv_updated ON conversation_sessions(updated_at)")

    # Users table for authentication, email verification, password reset & onboarding
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            display_name TEXT DEFAULT '',
            is_verified INTEGER DEFAULT 0,
            verification_code TEXT,
            reset_code TEXT,
            onboarded INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # Local analytics & error tracking tables
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS app_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_name TEXT NOT NULL,
            user_id TEXT,
            properties TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS app_errors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source TEXT NOT NULL,
            message TEXT NOT NULL,
            stack TEXT,
            user_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    conn.commit()
    conn.close()

# -------------------------------------------------------------
# Sensitive Data Redaction
# -------------------------------------------------------------

SENSITIVE_PATTERNS = [
    (r"(Bearer\s+)[A-Za-z0-9_\-\.]{15,}", r"\1[REDACTED]"),
    (r"(sk-[a-zA-Z0-9_\-]{15,})", r"[REDACTED_API_KEY]"),
    (r"(ghp_[a-zA-Z0-9]{20,})", r"[REDACTED_GITHUB_TOKEN]"),
    (r"(\b(?:password|passwd|secret|api_key|token)\s*[:=]\s*['\"])[^'\"]+(['\"])", r"\1[REDACTED]\2"),
    (r"-----BEGIN [A-Z ]+ PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+ PRIVATE KEY-----", r"[PRIVATE_KEY_REDACTED]")
]

def redact_sensitive_data(text: str) -> str:
    """Sanitizes text by masking API keys, bearer tokens, passwords, and private keys."""
    if not text or not isinstance(text, str):
        return text
    import re
    sanitized = text
    for pattern, replacement in SENSITIVE_PATTERNS:
        sanitized = re.sub(pattern, replacement, sanitized, flags=re.IGNORECASE)
    return sanitized

def redact_sensitive_object(obj: Any) -> Any:
    """Recursively redacts sensitive patterns across dicts, lists, and primitives."""
    if isinstance(obj, str):
        return redact_sensitive_data(obj)
    elif isinstance(obj, dict):
        return {k: redact_sensitive_object(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [redact_sensitive_object(item) for item in obj]
    return obj

def detect_conversation_title(prompt: str, response: str = "", task_type: str = "") -> str:
    """
    Automatically detects and generates a clean, concise (3-6 words, <= 45 chars)
    human-friendly title for the chat based on intent and content.
    """
    if not prompt or not prompt.strip():
        return "New Conversation"

    clean = prompt.strip()

    # 1. Detect GitHub / Git repository URLs
    repo_match = re.search(r'github\.com/([^/\s]+)/([^/\s\.]+)', clean)
    if repo_match:
        return f"{repo_match.group(2)} Repository"

    # 2. Clean out multi-line blocks / code blocks
    clean = re.sub(r'```[\s\S]*?```', '', clean).strip()
    first_line = clean.split('\n')[0].strip()
    if first_line:
        clean = first_line

    # 3. Handle short generic phrases
    lower = clean.lower()
    if any(k in lower for k in ("fix this code", "fix it", "fix code", "debug code", "solve this", "fix this", "find the bug", "debug this")):
        return "Code Fix & Debugging"
    if "secret key" in lower or ("api key" in lower and "redact" in lower):
        return "Security Credential Test"
    if "i am running locally" in lower or "running locally" in lower or ("ollama" in lower and "offline" in lower):
        return "Local Model Verification"

    # 4. Strip conversational fillers and request prefixes
    prefixes = [
        r'^(can you|could you|please|help me( with)?|i want to|i need to|how to|how do i|tell me about|what is|what are|explain|write a|create a|generate a|build a|add (a )?feature (in which|where)?)\s+',
        r'^(hey|hi|hello|greetings)\s*,?\s*',
        r'^(say:\s*|say\s+)',
    ]
    for pattern in prefixes:
        clean = re.sub(pattern, '', clean, flags=re.IGNORECASE).strip()

    clean = re.sub(r'(\s+please|\s+thanks|\s+thank you)[\.!?]*$', '', clean, flags=re.IGNORECASE).strip()

    # If stripped to empty, fallback to prompt first line
    if not clean:
        clean = prompt.strip().split('\n')[0].strip()

    words = clean.split()
    if len(words) > 6:
        clean = " ".join(words[:6])

    if len(clean) > 42:
        clean = clean[:42].rstrip(" ,.-;:_")

    def title_case_word(w: str) -> str:
        upper = w.upper()
        if upper in ("API", "HTTP", "HTTPS", "SQL", "LLM", "AI", "URL", "UI", "DB", "REST", "JSON", "CLI", "REPL", "M2", "GPU", "VRAM"):
            return upper
        if w.lower() in ("a", "an", "the", "in", "on", "of", "and", "or", "for", "with", "to"):
            return w.lower()
        return w.capitalize()

    title_words = [title_case_word(w) for w in clean.split()]
    if title_words:
        title_words[0] = title_words[0].capitalize()
        title = " ".join(title_words)
    else:
        title = "General Conversation"

    return re.sub(r'[?!.,;:]+$', '', title).strip() or "General Conversation"

def update_session_title(session_id: str, title: str) -> bool:
    """Updates or overrides the conversation title for a given session."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO conversation_sessions (session_id, title, updated_at)
        VALUES (?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(session_id) DO UPDATE SET title = excluded.title, updated_at = CURRENT_TIMESTAMP
    """, (session_id, title.strip()))
    conn.commit()
    conn.close()
    return True

def delete_session_history(session_id: str) -> int:
    """Deletes all turns and session metadata for a single conversation session."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM chat_history WHERE session_id = ?", (session_id,))
    deleted = cursor.rowcount or 0
    cursor.execute("DELETE FROM conversation_sessions WHERE session_id = ?", (session_id,))
    conn.commit()
    conn.close()
    return deleted

def clear_all_sessions() -> int:
    """Deletes all conversation history and session metadata."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM chat_history")
    deleted = cursor.rowcount or 0
    cursor.execute("DELETE FROM conversation_sessions")
    conn.commit()
    conn.close()
    return deleted

def save_api_key(key_name: str, key_value: str) -> None:
    """Persists or clears a user-configured API key in SQLite."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_api_keys (
            key_name TEXT PRIMARY KEY,
            key_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS custom_api_models (
            model_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cleaned = (key_value or "").strip()
    if cleaned:
        cursor.execute("""
            INSERT INTO user_api_keys (key_name, key_value, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key_name) DO UPDATE SET key_value = excluded.key_value, updated_at = CURRENT_TIMESTAMP
        """, (key_name, cleaned))
    else:
        cursor.execute("DELETE FROM user_api_keys WHERE key_name = ?", (key_name,))
    conn.commit()
    conn.close()

def get_saved_api_keys() -> Dict[str, str]:
    """Returns all user-configured API keys stored in SQLite."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS user_api_keys (
            key_name TEXT PRIMARY KEY,
            key_value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS custom_api_models (
            model_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("SELECT key_name, key_value FROM user_api_keys")
    rows = cursor.fetchall()
    conn.close()
    return {row[0]: row[1] for row in rows}

def add_custom_api_model(model_id: str, display_name: str, base_url: str, api_key: str) -> bool:
    """Adds a new custom API model if its model_id does not already exist (immutable once added)."""
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS custom_api_models (
            model_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("SELECT 1 FROM custom_api_models WHERE model_id = ?", (model_id,))
    if cursor.fetchone():
        conn.close()
        return False
    cursor.execute("""
        INSERT INTO custom_api_models (model_id, display_name, base_url, api_key)
        VALUES (?, ?, ?, ?)
    """, (model_id, display_name, base_url, api_key))
    conn.commit()
    conn.close()
    return True

def list_custom_api_models() -> List[Dict[str, str]]:
    """Lists user-added custom API models without exposing their API keys."""
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS custom_api_models (
            model_id TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            base_url TEXT NOT NULL,
            api_key TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    cursor.execute("SELECT model_id, display_name, base_url, created_at FROM custom_api_models ORDER BY created_at DESC")
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows

def get_custom_api_model_secret(model_id: str) -> Optional[Dict[str, str]]:
    """Internal-only lookup for routing a custom API model request."""
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT base_url, api_key FROM custom_api_models WHERE model_id = ?", (model_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None

def save_chat_record(
    user_prompt: str,
    final_response: str,
    task_type: str,
    complexity: str,
    models_used: List[str],
    total_time_ms: float,
    orchestration_trace: Dict[str, Any],
    session_id: Optional[str] = None,
    memory_rss_mb: float = 0.0
) -> int:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    
    sid = session_id or str(uuid.uuid4())
    
    # Calculate turn index within session
    cursor.execute("SELECT COUNT(*) FROM chat_history WHERE session_id = ?", (sid,))
    turn_index = cursor.fetchone()[0]

    # Pre-storage redaction to prevent accidental credential leakage in persistent SQLite
    clean_prompt = redact_sensitive_data(user_prompt)
    clean_response = redact_sensitive_data(final_response)
    clean_trace = redact_sensitive_object(orchestration_trace)

    cursor.execute("""
        INSERT INTO chat_history (
            session_id, turn_index, user_prompt, final_response, task_type, complexity, models_used, total_time_ms, memory_rss_mb, orchestration_trace
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        sid,
        turn_index,
        clean_prompt,
        clean_response,
        task_type,
        complexity,
        json.dumps(models_used),
        total_time_ms,
        memory_rss_mb,
        json.dumps(clean_trace)
    ))
    record_id = cursor.lastrowid

    # Auto-detect and persist conversation title
    cursor.execute("SELECT title FROM conversation_sessions WHERE session_id = ?", (sid,))
    s_row = cursor.fetchone()
    if not s_row or not s_row[0]:
        auto_title = detect_conversation_title(clean_prompt, clean_response, task_type)
        cursor.execute("""
            INSERT INTO conversation_sessions (session_id, title, updated_at)
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(session_id) DO UPDATE SET title = excluded.title, updated_at = CURRENT_TIMESTAMP
        """, (sid, auto_title))
    else:
        cursor.execute("UPDATE conversation_sessions SET updated_at = CURRENT_TIMESTAMP WHERE session_id = ?", (sid,))

    conn.commit()
    conn.close()
    return record_id

def get_session_history(session_id: str, limit: int = 10) -> List[Dict[str, Any]]:
    """Retrieves chronological conversation turns for a given session."""
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, session_id, turn_index, timestamp, user_prompt, final_response, task_type, complexity, models_used, total_time_ms, memory_rss_mb, orchestration_trace
        FROM chat_history
        WHERE session_id = ?
        ORDER BY turn_index ASC
        LIMIT ?
    """, (session_id, limit))
    rows = cursor.fetchall()
    results = []
    for row in rows:
        results.append({
            "id": row["id"],
            "session_id": row["session_id"],
            "turn_index": row["turn_index"],
            "timestamp": row["timestamp"],
            "user_prompt": row["user_prompt"],
            "final_response": row["final_response"],
            "task_type": row["task_type"],
            "complexity": row["complexity"],
            "models_used": json.loads(row["models_used"]) if row["models_used"] else [],
            "total_time_ms": row["total_time_ms"],
            "memory_rss_mb": row["memory_rss_mb"],
            "orchestration_trace": json.loads(row["orchestration_trace"]) if row["orchestration_trace"] else {}
        })
    conn.close()
    return results


_MEMORY_STOPWORDS = {
    "a_stop_unused", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how",
    "tell", "me", "please", "can", "could", "would", "should", "will", "do", "does", "did",
    "have", "has", "had", "value", "of", "in", "on", "at", "to", "for", "from", "with",
    "by", "about", "as", "into", "like", "through", "after", "before", "between",
    "and", "or", "but", "if", "then", "so", "than", "that", "this", "these", "those",
    "it", "its", "my", "your", "our", "their", "i", "you", "we", "they",
    "remember", "recall", "previous", "earlier", "chat", "last", "time", "someday",
    "define", "defined", "suppose", "say", "know", "current", "continue",
}


def extract_memory_keywords(query: str) -> List[str]:
    """Extracts meaningful keywords (including single-letter variables like 'a', 'x') from a query."""
    import re
    tokens = re.findall(r"[A-Za-z0-9_.-]+", (query or "").lower())
    seen = set()
    keywords: List[str] = []
    for tok in tokens:
        if tok in _MEMORY_STOPWORDS:
            continue
        if tok not in seen:
            seen.add(tok)
            keywords.append(tok)
    return keywords


def search_chat_memory(
    query: str,
    exclude_session_id: Optional[str] = None,
    limit: int = 4,
    scan_limit: int = 300,
) -> List[Dict[str, Any]]:
    """
    Searches past chat turns across all sessions for keyword matches (including short variable names
    like 'a' or 'x') so any model can recall previously defined facts.
    """
    import re
    keywords = extract_memory_keywords(query)
    if not keywords:
        return []

    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    if exclude_session_id:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            WHERE session_id != ?
            ORDER BY id DESC
            LIMIT ?
        """, (exclude_session_id, scan_limit))
    else:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            ORDER BY id DESC
            LIMIT ?
        """, (scan_limit,))
    rows = cursor.fetchall()
    conn.close()

    patterns = [(kw, re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)) for kw in keywords]
    scored: List[tuple[int, int, Dict[str, Any]]] = []
    for row in rows:
        haystack = f"{row['user_prompt'] or ''}\n{row['final_response'] or ''}"
        score = sum(1 for _, pat in patterns if pat.search(haystack))
        if score > 0:
            scored.append((
                score,
                row["id"],
                {
                    "id": row["id"],
                    "session_id": row["session_id"],
                    "turn_index": row["turn_index"],
                    "timestamp": row["timestamp"],
                    "user_prompt": row["user_prompt"],
                    "final_response": row["final_response"],
                },
            ))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]

def get_all_sessions(limit: int = 50) -> List[Dict[str, Any]]:
    """Retrieves active sessions with auto-detected title, message preview, and turn counts."""
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("""
        SELECT c1.session_id, 
               COUNT(*) as turn_count, 
               MAX(c1.timestamp) as last_updated,
               cs.title as stored_title,
               (SELECT user_prompt FROM chat_history c2 WHERE c2.session_id = c1.session_id ORDER BY id ASC LIMIT 1) as first_prompt,
               (SELECT final_response FROM chat_history c3 WHERE c3.session_id = c1.session_id ORDER BY id DESC LIMIT 1) as latest_response
        FROM chat_history c1
        LEFT JOIN conversation_sessions cs ON c1.session_id = cs.session_id
        GROUP BY c1.session_id
        ORDER BY last_updated DESC
        LIMIT ?
    """, (limit,))
    rows = cursor.fetchall()
    results = []
    needs_commit = False
    for row in rows:
        session_id = row["session_id"]
        stored_title = row["stored_title"]
        first_prompt = row["first_prompt"] or ""
        latest_response = row["latest_response"] or ""

        if stored_title and stored_title.strip():
            title = stored_title.strip()
        else:
            title = detect_conversation_title(first_prompt, latest_response)
            try:
                cursor.execute("""
                    INSERT INTO conversation_sessions (session_id, title, updated_at)
                    VALUES (?, ?, ?)
                    ON CONFLICT(session_id) DO UPDATE SET title = excluded.title
                """, (session_id, title, row["last_updated"]))
                needs_commit = True
            except Exception:
                pass

        results.append({
            "session_id": session_id,
            "title": title,
            "preview": title,
            "user_prompt": first_prompt,
            "first_prompt": first_prompt,
            "latest_response": latest_response,
            "turn_count": row["turn_count"],
            "last_updated": row["last_updated"],
            "updated_at": row["last_updated"]
        })
    if needs_commit:
        conn.commit()
    conn.close()
    return results




_MEMORY_STOPWORDS = {
    "a_stop_unused", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how",
    "tell", "me", "please", "can", "could", "would", "should", "will", "do", "does", "did",
    "have", "has", "had", "value", "of", "in", "on", "at", "to", "for", "from", "with",
    "by", "about", "as", "into", "like", "through", "after", "before", "between",
    "and", "or", "but", "if", "then", "so", "than", "that", "this", "these", "those",
    "it", "its", "my", "your", "our", "their", "i", "you", "we", "they",
    "remember", "recall", "previous", "earlier", "chat", "last", "time", "someday",
    "define", "defined", "suppose", "say", "know", "current", "continue",
}


def extract_memory_keywords(query: str) -> List[str]:
    """Extracts meaningful keywords (including single-letter variables like 'a', 'x') from a query."""
    import re
    tokens = re.findall(r"[A-Za-z0-9_.-]+", (query or "").lower())
    seen = set()
    keywords: List[str] = []
    for tok in tokens:
        if tok in _MEMORY_STOPWORDS:
            continue
        if tok not in seen:
            seen.add(tok)
            keywords.append(tok)
    return keywords


def search_chat_memory(
    query: str,
    exclude_session_id: Optional[str] = None,
    limit: int = 4,
    scan_limit: int = 300,
) -> List[Dict[str, Any]]:
    """
    Searches past chat turns across all sessions for keyword matches (including short variable names
    like 'a' or 'x') so any model can recall previously defined facts.
    """
    import re
    keywords = extract_memory_keywords(query)
    if not keywords:
        return []

    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    if exclude_session_id:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            WHERE session_id != ?
            ORDER BY id DESC
            LIMIT ?
        """, (exclude_session_id, scan_limit))
    else:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            ORDER BY id DESC
            LIMIT ?
        """, (scan_limit,))
    rows = cursor.fetchall()
    conn.close()

    patterns = [(kw, re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)) for kw in keywords]
    scored: List[tuple[int, int, Dict[str, Any]]] = []
    for row in rows:
        haystack = f"{row['user_prompt'] or ''}\n{row['final_response'] or ''}"
        score = sum(1 for _, pat in patterns if pat.search(haystack))
        if score > 0:
            scored.append((
                score,
                row["id"],
                {
                    "id": row["id"],
                    "session_id": row["session_id"],
                    "turn_index": row["turn_index"],
                    "timestamp": row["timestamp"],
                    "user_prompt": row["user_prompt"],
                    "final_response": row["final_response"],
                },
            ))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]

def get_recent_history(limit: int = 50) -> List[Dict[str, Any]]:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, session_id, turn_index, timestamp, user_prompt, final_response, task_type, complexity, models_used, total_time_ms, memory_rss_mb, orchestration_trace
        FROM chat_history
        ORDER BY id DESC
        LIMIT ?
    """, (limit,))
    rows = cursor.fetchall()
    results = []
    for row in rows:
        results.append({
            "id": row["id"],
            "session_id": row["session_id"] if "session_id" in row.keys() else "legacy",
            "turn_index": row["turn_index"] if "turn_index" in row.keys() else 0,
            "timestamp": row["timestamp"],
            "user_prompt": row["user_prompt"],
            "final_response": row["final_response"],
            "task_type": row["task_type"],
            "complexity": row["complexity"],
            "models_used": json.loads(row["models_used"]) if row["models_used"] else [],
            "total_time_ms": row["total_time_ms"],
            "memory_rss_mb": row["memory_rss_mb"] if "memory_rss_mb" in row.keys() else 0.0,
            "orchestration_trace": json.loads(row["orchestration_trace"]) if row["orchestration_trace"] else {}
        })
    conn.close()
    return results




_MEMORY_STOPWORDS = {
    "a_stop_unused", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how",
    "tell", "me", "please", "can", "could", "would", "should", "will", "do", "does", "did",
    "have", "has", "had", "value", "of", "in", "on", "at", "to", "for", "from", "with",
    "by", "about", "as", "into", "like", "through", "after", "before", "between",
    "and", "or", "but", "if", "then", "so", "than", "that", "this", "these", "those",
    "it", "its", "my", "your", "our", "their", "i", "you", "we", "they",
    "remember", "recall", "previous", "earlier", "chat", "last", "time", "someday",
    "define", "defined", "suppose", "say", "know", "current", "continue",
}


def extract_memory_keywords(query: str) -> List[str]:
    """Extracts meaningful keywords (including single-letter variables like 'a', 'x') from a query."""
    import re
    tokens = re.findall(r"[A-Za-z0-9_.-]+", (query or "").lower())
    seen = set()
    keywords: List[str] = []
    for tok in tokens:
        if tok in _MEMORY_STOPWORDS:
            continue
        if tok not in seen:
            seen.add(tok)
            keywords.append(tok)
    return keywords


def search_chat_memory(
    query: str,
    exclude_session_id: Optional[str] = None,
    limit: int = 4,
    scan_limit: int = 300,
) -> List[Dict[str, Any]]:
    """
    Searches past chat turns across all sessions for keyword matches (including short variable names
    like 'a' or 'x') so any model can recall previously defined facts.
    """
    import re
    keywords = extract_memory_keywords(query)
    if not keywords:
        return []

    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    if exclude_session_id:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            WHERE session_id != ?
            ORDER BY id DESC
            LIMIT ?
        """, (exclude_session_id, scan_limit))
    else:
        cursor.execute("""
            SELECT id, session_id, turn_index, timestamp, user_prompt, final_response
            FROM chat_history
            ORDER BY id DESC
            LIMIT ?
        """, (scan_limit,))
    rows = cursor.fetchall()
    conn.close()

    patterns = [(kw, re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)) for kw in keywords]
    scored: List[tuple[int, int, Dict[str, Any]]] = []
    for row in rows:
        haystack = f"{row['user_prompt'] or ''}\n{row['final_response'] or ''}"
        score = sum(1 for _, pat in patterns if pat.search(haystack))
        if score > 0:
            scored.append((
                score,
                row["id"],
                {
                    "id": row["id"],
                    "session_id": row["session_id"],
                    "turn_index": row["turn_index"],
                    "timestamp": row["timestamp"],
                    "user_prompt": row["user_prompt"],
                    "final_response": row["final_response"],
                },
            ))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]

def save_pending_approval_db(
    action_id: str,
    session_id: str,
    user_id: str,
    tool_name: str,
    arguments: Dict[str, Any],
    reason: str,
    created_at: float,
    expires_at: float,
    workspace_root: str = ".",
    diff_preview: Optional[str] = None,
    command_preview: Optional[str] = None
) -> None:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO pending_approvals (
            action_id, session_id, user_id, workspace_root, tool_name, arguments, reason,
            diff_preview, command_preview, status, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
    """, (
        action_id, session_id, user_id, workspace_root, tool_name,
        json.dumps(arguments), reason, diff_preview, command_preview,
        created_at, expires_at
    ))
    conn.commit()
    conn.close()

def update_approval_status_db(action_id: str, status: str) -> bool:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("UPDATE pending_approvals SET status = ? WHERE action_id = ?", (status, action_id))
    changed = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return changed

def get_approval_record_db(action_id: str) -> Optional[Dict[str, Any]]:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM pending_approvals WHERE action_id = ?", (action_id,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    if d.get("arguments"):
        try:
            d["arguments"] = json.loads(d["arguments"])
        except Exception:
            pass
    return d

def get_active_pending_approvals_db(session_id: Optional[str] = None, user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    query = "SELECT * FROM pending_approvals WHERE status = 'pending'"
    params = []
    if session_id:
        query += " AND session_id = ?"
        params.append(session_id)
    if user_id:
        query += " AND user_id = ?"
        params.append(user_id)
    query += " ORDER BY created_at DESC"
    cursor.execute(query, tuple(params))
    rows = cursor.fetchall()
    conn.close()
    results = []
    for r in rows:
        d = dict(r)
        if d.get("arguments"):
            try:
                d["arguments"] = json.loads(d["arguments"])
            except Exception:
                pass
        results.append(d)
    return results

def cleanup_pending_approvals_db(session_id: Optional[str] = None, reason: str = "cancelled") -> int:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    if session_id:
        cursor.execute("UPDATE pending_approvals SET status = ? WHERE session_id = ? AND status = 'pending'", (reason, session_id))
    else:
        cursor.execute("UPDATE pending_approvals SET status = ? WHERE status = 'pending'", (reason,))
    count = cursor.rowcount
    conn.commit()
    conn.close()
    return count

# -------------------------------------------------------------
# Routing Telemetry & Feedback
# -------------------------------------------------------------

def record_routing_telemetry(
    session_id: str,
    prompt: str,
    selected_workflow: str,
    confidence: float,
    reason: str,
    user_override: Optional[str] = None
) -> int:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    # Pre-storage redaction to prevent secret/PII persistence in telemetry
    clean_prompt = redact_sensitive_data(prompt)
    clean_reason = redact_sensitive_data(reason)
    cursor.execute("""
        INSERT INTO routing_telemetry (
            session_id, prompt, selected_workflow, confidence, reason, user_override, is_correct, feedback_weight
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1.0)
    """, (
        session_id, clean_prompt, selected_workflow, confidence, clean_reason, user_override,
        0 if user_override and user_override != selected_workflow else 1
    ))
    rec_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return rec_id

def update_routing_feedback(
    session_id: str,
    user_override: Optional[str],
    is_correct: bool = True,
    feedback_weight: float = 0.85
) -> bool:
    """
    Treats user feedback as an informative signal rather than absolute uncalibrated truth.
    Stores feedback_weight (default 0.85) to calibrate confidence metrics.
    """
    conn = sqlite3.connect(DB_FILE)
    try:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE routing_telemetry
            SET user_override = ?, is_correct = ?, feedback_weight = ?, feedback_timestamp = CURRENT_TIMESTAMP
            WHERE session_id = ?
        """, (user_override, 1 if is_correct else 0, feedback_weight, session_id))
        changed = cursor.rowcount > 0
        conn.commit()
        return changed
    finally:
        conn.close()

def get_routing_accuracy_metrics() -> Dict[str, Any]:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("""
        SELECT COUNT(*), SUM(is_correct),
               SUM(is_correct * COALESCE(feedback_weight, 1.0)),
               SUM(COALESCE(feedback_weight, 1.0))
        FROM routing_telemetry
    """)
    row = cursor.fetchone()
    total = row[0] or 0
    correct = row[1] or 0
    weighted_correct = row[2] or 0.0
    weighted_total = row[3] or 0.0

    cursor.execute("""
        SELECT selected_workflow, COUNT(*) as cnt, SUM(is_correct) as correct_cnt,
               SUM(is_correct * COALESCE(feedback_weight, 1.0)) as w_correct,
               SUM(COALESCE(feedback_weight, 1.0)) as w_total
        FROM routing_telemetry
        GROUP BY selected_workflow
    """)
    workflow_stats = {}
    for wf, cnt, c_cnt, w_c, w_t in cursor.fetchall():
        c_cnt = c_cnt or 0
        w_c = w_c or 0.0
        w_t = w_t or 1.0
        workflow_stats[wf] = {
            "total": cnt,
            "correct": c_cnt,
            "accuracy": round((c_cnt / cnt) * 100, 2) if cnt > 0 else 100.0,
            "weighted_accuracy": round((w_c / w_t) * 100, 2) if w_t > 0 else 100.0
        }

    conn.close()
    overall_acc = round((correct / total) * 100, 2) if total > 0 else 100.0
    weighted_acc = round((weighted_correct / weighted_total) * 100, 2) if weighted_total > 0 else 100.0
    return {
        "total_routes_recorded": total,
        "correct_routes": correct,
        "overall_accuracy_pct": overall_acc,
        "weighted_accuracy_pct": weighted_acc,
        "workflows": workflow_stats
    }

# -------------------------------------------------------------
# Model Tool Calling Empirical Metrics
# -------------------------------------------------------------

def record_model_tool_call(model_id: str, success: bool) -> float:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("SELECT calls_attempted, calls_succeeded FROM model_tool_metrics WHERE model_id = ?", (model_id,))
    row = cursor.fetchone()
    if row:
        attempted, succeeded = row[0] + 1, row[1] + (1 if success else 0)
        rate = round(succeeded / attempted, 3)
        cursor.execute("""
            UPDATE model_tool_metrics
            SET calls_attempted = ?, calls_succeeded = ?, success_rate = ?, last_updated = CURRENT_TIMESTAMP
            WHERE model_id = ?
        """, (attempted, succeeded, rate, model_id))
    else:
        attempted = 1
        succeeded = 1 if success else 0
        rate = 1.0 if success else 0.0
        cursor.execute("""
            INSERT INTO model_tool_metrics (model_id, calls_attempted, calls_succeeded, success_rate)
            VALUES (?, ?, ?, ?)
        """, (model_id, attempted, succeeded, rate))
    conn.commit()
    conn.close()
    return rate

def get_model_tool_stats(model_id: Optional[str] = None) -> Dict[str, Any]:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    if model_id:
        cursor.execute("SELECT model_id, calls_attempted, calls_succeeded, success_rate FROM model_tool_metrics WHERE model_id = ?", (model_id,))
        row = cursor.fetchone()
        conn.close()
        if row:
            return {"model_id": row[0], "attempted": row[1], "succeeded": row[2], "success_rate": row[3]}
        return {"model_id": model_id, "attempted": 0, "succeeded": 0, "success_rate": 0.95}

    cursor.execute("SELECT model_id, calls_attempted, calls_succeeded, success_rate FROM model_tool_metrics ORDER BY success_rate DESC")
    rows = cursor.fetchall()
    conn.close()
    return {
        r[0]: {"attempted": r[1], "succeeded": r[2], "success_rate": r[3]}
        for r in rows
    }

# -------------------------------------------------------------
# Data Retention & Privacy Management
# -------------------------------------------------------------

def prune_chat_history(retention_days: int = 30, max_records: Optional[int] = 1000) -> int:
    """
    Prunes chat history older than retention_days or beyond max_records limit.
    Prevents persistent database bloat and enforces privacy data minimization.
    """
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    deleted_count = 0

    # 1. Prune by retention days
    cursor.execute("""
        DELETE FROM chat_history
        WHERE timestamp < datetime('now', '-' || ? || ' days')
    """, (retention_days,))
    deleted_count += cursor.rowcount

    # 2. Prune by max_records (keep newest max_records)
    if max_records and max_records > 0:
        cursor.execute("""
            DELETE FROM chat_history
            WHERE id NOT IN (
                SELECT id FROM chat_history ORDER BY id DESC LIMIT ?
            )
        """, (max_records,))
        deleted_count += cursor.rowcount

    conn.commit()
    conn.close()
    return deleted_count

def prune_old_telemetry(retention_days: int = 30, max_records: Optional[int] = 5000) -> int:
    """
    Prunes routing telemetry older than retention_days or beyond max_records limit.
    Ensures user prompt telemetry is not retained indefinitely.
    """
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    deleted_count = 0

    cursor.execute("""
        DELETE FROM routing_telemetry
        WHERE timestamp < datetime('now', '-' || ? || ' days')
    """, (retention_days,))
    deleted_count += cursor.rowcount

    if max_records and max_records > 0:
        cursor.execute("""
            DELETE FROM routing_telemetry
            WHERE id NOT IN (
                SELECT id FROM routing_telemetry ORDER BY id DESC LIMIT ?
            )
        """, (max_records,))
        deleted_count += cursor.rowcount

    conn.commit()
    conn.close()
    return deleted_count

def prune_expired_approvals() -> int:
    """Marks pending approvals whose expires_at epoch timestamp has passed as expired."""
    import time
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    now = time.time()
    cursor.execute("""
        UPDATE pending_approvals
        SET status = 'expired'
        WHERE status = 'pending' AND expires_at < ?
    """, (now,))
    count = cursor.rowcount
    conn.commit()
    conn.close()
    return count


# -------------------------------------------------------------
# User Authentication, Onboarding, Telemetry & Database Backups
# -------------------------------------------------------------

def _hash_password(password: str, salt: Optional[str] = None) -> str:
    import hashlib, secrets
    salt_hex = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 120_000)
    return f"{salt_hex}${dk.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    import hmac
    try:
        salt_hex, _ = stored_hash.split("$", 1)
        return hmac.compare_digest(_hash_password(password, salt_hex), stored_hash)
    except Exception:
        return False


def create_user(email: str, password: str, display_name: str = "") -> Dict[str, Any]:
    import uuid, secrets
    clean_email = email.strip().lower()
    user_id = f"usr_{uuid.uuid4().hex[:12]}"
    verification_code = secrets.token_hex(3).upper()  # 6-char hex code
    pw_hash = _hash_password(password)

    conn = sqlite3.connect(DB_FILE)
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO users (id, email, password_hash, display_name, is_verified, verification_code, onboarded)
            VALUES (?, ?, ?, ?, 0, ?, 0)
            """,
            (user_id, clean_email, pw_hash, display_name.strip(), verification_code),
        )
        conn.commit()
    except sqlite3.IntegrityError:
        raise ValueError("An account with this email already exists.")
    finally:
        conn.close()

    return {
        "id": user_id,
        "email": clean_email,
        "display_name": display_name.strip(),
        "is_verified": False,
        "onboarded": False,
        "verification_code": verification_code,
    }


def authenticate_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    clean_email = email.strip().lower()
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM users WHERE email = ?", (clean_email,))
    row = cursor.fetchone()
    conn.close()
    if not row or not _verify_password(password, row["password_hash"]):
        return None
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"] or "",
        "is_verified": bool(row["is_verified"]),
        "onboarded": bool(row["onboarded"]),
    }


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM users WHERE id = ?", (user_id,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    return {
        "id": row["id"],
        "email": row["email"],
        "display_name": row["display_name"] or "",
        "is_verified": bool(row["is_verified"]),
        "onboarded": bool(row["onboarded"]),
    }


def verify_user_email(email: str, code: str) -> bool:
    clean_email = email.strip().lower()
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE users SET is_verified = 1, verification_code = NULL WHERE email = ? AND verification_code = ?",
        (clean_email, code.strip().upper()),
    )
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return ok


def resend_verification_code(email: str) -> Optional[str]:
    import secrets
    clean_email = email.strip().lower()
    new_code = secrets.token_hex(3).upper()
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE users SET verification_code = ? WHERE email = ? AND is_verified = 0",
        (new_code, clean_email),
    )
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return new_code if ok else None


def create_password_reset(email: str) -> Optional[str]:
    import secrets
    clean_email = email.strip().lower()
    reset_code = secrets.token_hex(3).upper()
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("UPDATE users SET reset_code = ? WHERE email = ?", (reset_code, clean_email))
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return reset_code if ok else None


def reset_user_password(email: str, code: str, new_password: str) -> bool:
    clean_email = email.strip().lower()
    new_hash = _hash_password(new_password)
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute(
        "UPDATE users SET password_hash = ?, reset_code = NULL WHERE email = ? AND reset_code = ?",
        (new_hash, clean_email, code.strip().upper()),
    )
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return ok


def complete_onboarding(user_id: str, display_name: Optional[str] = None) -> bool:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    if display_name is not None:
        cursor.execute(
            "UPDATE users SET onboarded = 1, display_name = ? WHERE id = ?",
            (display_name.strip(), user_id),
        )
    else:
        cursor.execute("UPDATE users SET onboarded = 1 WHERE id = ?", (user_id,))
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return ok


def delete_user_account(user_id: str) -> bool:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute("DELETE FROM users WHERE id = ?", (user_id,))
    ok = cursor.rowcount > 0
    conn.commit()
    conn.close()
    return ok


def record_app_event(event_name: str, user_id: Optional[str] = None, properties: Optional[Dict[str, Any]] = None) -> int:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO app_events (event_name, user_id, properties) VALUES (?, ?, ?)",
        (event_name[:100], user_id, json.dumps(properties or {})),
    )
    rec_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return rec_id


def record_app_error(source: str, message: str, stack: Optional[str] = None, user_id: Optional[str] = None) -> int:
    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO app_errors (source, message, stack, user_id) VALUES (?, ?, ?, ?)",
        (source[:80], redact_sensitive_data(message)[:1000], redact_sensitive_data(stack or "")[:2000], user_id),
    )
    rec_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return rec_id


def backup_database() -> str:
    """Creates a consistent hot backup of synora.db under backend/database/backups/."""
    from datetime import datetime
    backups_dir = Path(DB_FILE).parent / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    dest_path = backups_dir / f"synora-backup-{stamp}.db"
    src_conn = sqlite3.connect(DB_FILE)
    dst_conn = sqlite3.connect(str(dest_path))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()
    return str(dest_path)


init_db()
