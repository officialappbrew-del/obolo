from fastapi import FastAPI, HTTPException, Depends, UploadFile, File
from fastapi.security import OAuth2PasswordRequestForm, HTTPBearer, HTTPAuthorizationCredentials
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy import create_engine, Column, Integer, String, ForeignKey, Text, Boolean, UniqueConstraint, inspect, func
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from passlib.context import CryptContext
from jose import JWTError, jwt
from datetime import datetime, timedelta, timezone
from typing import Optional
import os
import logging
import asyncio
import json
from collections import Counter
from threading import Lock
from pathlib import Path
from dotenv import load_dotenv
import re

BACKEND_DIR = Path(__file__).resolve().parent
BASE_DIR = BACKEND_DIR.parent
load_dotenv(BACKEND_DIR / ".env")
load_dotenv(BASE_DIR / ".env")
logger = logging.getLogger(__name__)

# --- CONFIGURATION ---
SECRET_KEY = os.environ.get("SECRET_KEY")
if not SECRET_KEY:
    if os.environ.get("RENDER"):
        raise RuntimeError("SECRET_KEY must be configured on Render.")
    SECRET_KEY = "local-development-only-secret"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24

# --- DATABASE SETUP ---
database_url = os.environ.get("DATABASE_URL")
if database_url:
    parsed_database_url = make_url(database_url)
    if parsed_database_url.drivername in {"postgres", "postgresql"}:
        parsed_database_url = parsed_database_url.set(drivername="postgresql+psycopg")
    SQLALCHEMY_DATABASE_URL = parsed_database_url.render_as_string(hide_password=False)
    engine_options = {"pool_pre_ping": True}
    if parsed_database_url.get_backend_name() == "sqlite":
        engine_options["connect_args"] = {"check_same_thread": False}
elif os.environ.get("RENDER"):
    raise RuntimeError("DATABASE_URL must be configured on Render.")
else:
    database_path = Path(os.environ.get("DATABASE_PATH", "./obolo.db"))
    if not database_path.is_absolute():
        database_path = BASE_DIR / database_path
    database_path.parent.mkdir(parents=True, exist_ok=True)
    SQLALCHEMY_DATABASE_URL = f"sqlite:///{database_path}"
    engine_options = {
        "connect_args": {"check_same_thread": False},
        "pool_pre_ping": True,
    }

engine = create_engine(SQLALCHEMY_DATABASE_URL, **engine_options)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True)
    hashed_password = Column(String)
    is_admin = Column(Integer, default=0)
    is_super_admin = Column(Integer, default=0)

class ChatHistory(Base):
    __tablename__ = "history"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    source_text = Column(String)
    translated_text = Column(String)
    source_lang = Column(String)
    target_lang = Column(String)
    timestamp = Column(String, default=lambda: datetime.utcnow().isoformat())
    session_id = Column(Integer, ForeignKey("chat_sessions.id"), nullable=True)

class ChatSession(Base):
    __tablename__ = "chat_sessions"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    title = Column(String)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())
    updated_at = Column(String, default=lambda: datetime.utcnow().isoformat())

class DictionarySuggestion(Base):
    __tablename__ = "dictionary_suggestions"
    id = Column(Integer, primary_key=True, index=True)
    submitted_by = Column(Integer, ForeignKey("users.id"))
    suggestion_type = Column(String)
    english_word = Column(String)
    obolo_meaning = Column(String)
    reason = Column(Text)
    status = Column(String, default="pending")
    admin_note = Column(Text)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())
    reviewed_at = Column(String)

class ApprovedDictionaryEntry(Base):
    __tablename__ = "approved_dictionary_entries"
    english_word = Column(String, primary_key=True)
    obolo_meaning = Column(Text, nullable=False)
    normalized_obolo_meaning = Column(String, index=True, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    updated_at = Column(String, default=lambda: datetime.utcnow().isoformat())

class UntranslatedSearch(Base):
    __tablename__ = "untranslated_searches"
    __table_args__ = (
        UniqueConstraint("source_lang", "normalized_text", name="uq_untranslated_search_language_text"),
    )
    id = Column(Integer, primary_key=True, index=True)
    source_lang = Column(String, nullable=False)
    target_lang = Column(String, nullable=False)
    normalized_text = Column(String, nullable=False)
    searched_text = Column(String, nullable=False)
    search_count = Column(Integer, default=1, nullable=False, index=True)
    status = Column(String, default="pending", nullable=False, index=True)
    first_searched_at = Column(String, default=lambda: datetime.utcnow().isoformat())
    last_searched_at = Column(String, default=lambda: datetime.utcnow().isoformat(), index=True)

class SuggestionComment(Base):
    __tablename__ = "suggestion_comments"
    id = Column(Integer, primary_key=True, index=True)
    suggestion_id = Column(Integer, ForeignKey("dictionary_suggestions.id"))
    user_id = Column(Integer, ForeignKey("users.id"))
    comment = Column(Text)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())

class DictionaryIssue(Base):
    __tablename__ = "dictionary_issues"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    english_word = Column(String)
    current_meaning = Column(String)
    suggested_meaning = Column(String)
    reason = Column(Text)
    status = Column(String, default="pending")
    admin_note = Column(Text)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())

class TranslationDispute(Base):
    __tablename__ = "translation_disputes"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    session_id = Column(Integer, ForeignKey("chat_sessions.id"), nullable=True)
    source_text = Column(Text)
    translated_text = Column(Text)
    source_lang = Column(String)
    target_lang = Column(String)
    reason = Column(Text)
    status = Column(String, default="pending")
    admin_note = Column(Text)
    created_at = Column(String, default=lambda: datetime.utcnow().isoformat())

Base.metadata.create_all(bind=engine)

def ensure_schema():
    with engine.begin() as connection:
        inspector = inspect(connection)
        tables = set(inspector.get_table_names())
        if "users" in tables:
            user_columns = {
                column["name"] for column in inspector.get_columns("users")
            }
            if "is_admin" not in user_columns:
                connection.exec_driver_sql("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0")
            if "is_super_admin" not in user_columns:
                connection.exec_driver_sql("ALTER TABLE users ADD COLUMN is_super_admin INTEGER DEFAULT 0")

        if "history" in tables:
            history_columns = {
                column["name"] for column in inspector.get_columns("history")
            }
            if "session_id" not in history_columns:
                connection.exec_driver_sql("ALTER TABLE history ADD COLUMN session_id INTEGER")

        if "approved_dictionary_entries" in tables:
            approved_entry_columns = {
                column["name"]
                for column in inspector.get_columns("approved_dictionary_entries")
            }
            if "is_active" not in approved_entry_columns:
                default_value = "TRUE" if engine.dialect.name == "postgresql" else "1"
                connection.exec_driver_sql(
                    "ALTER TABLE approved_dictionary_entries "
                    f"ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT {default_value}"
                )

ensure_schema()

def attach_unassigned_history():
    db = SessionLocal()
    try:
        user_ids = [
            row[0]
            for row in db.query(ChatHistory.user_id).filter(
                ChatHistory.user_id.isnot(None),
                ChatHistory.session_id.is_(None),
            ).distinct().all()
        ]
        for user_id in user_ids:
            first_timestamp, last_timestamp = db.query(
                func.min(ChatHistory.timestamp),
                func.max(ChatHistory.timestamp),
            ).filter(
                ChatHistory.user_id == user_id,
                ChatHistory.session_id.is_(None),
            ).one()
            now = datetime.utcnow().isoformat()
            session = ChatSession(
                user_id=user_id,
                title="Previous translations",
                created_at=first_timestamp or now,
                updated_at=last_timestamp or now,
            )
            db.add(session)
            db.flush()
            db.query(ChatHistory).filter(
                ChatHistory.user_id == user_id,
                ChatHistory.session_id.is_(None),
            ).update(
                {ChatHistory.session_id: session.id},
                synchronize_session=False,
            )
        db.commit()
    finally:
        db.close()

attach_unassigned_history()

# --- SECURITY SETUP ---
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer(auto_error=False)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security), db: Session = Depends(get_db)):
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = credentials.credentials
    credentials_exception = HTTPException(status_code=401, detail="Could not validate credentials")
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None: raise credentials_exception
    except JWTError:
        raise credentials_exception
    user = db.query(User).filter(User.username == username).first()
    if user is None: raise credentials_exception
    return user

def get_current_user_optional(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security), db: Session = Depends(get_db)):
    if not credentials: return None
    token = credentials.credentials
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None: return None
        return db.query(User).filter(User.username == username).first()
    except JWTError:
        return None

def require_admin(current_user: User = Depends(get_current_user)):
    if not current_user.is_admin and not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Administrator access required.")
    return current_user

def require_super_admin(current_user: User = Depends(get_current_user)):
    if not current_user.is_super_admin:
        raise HTTPException(status_code=403, detail="Super administrator access required.")
    return current_user

# --- LOCAL AI SETUP (LOAD ON STARTUP) ---
app = FastAPI(title="Obolo Translator API")

allowed_origins = [
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "").split(",")
    if origin.strip()
]
if allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

class UserCreate(BaseModel):
    username: str
    password: str

class TranslateRequest(BaseModel):
    text: str
    source_lang: str
    target_lang: str
    session_id: Optional[int] = None

class TranslationDisputeCreate(BaseModel):
    source_text: str
    translated_text: str
    source_lang: str
    target_lang: str
    reason: str
    session_id: Optional[int] = None

class TranslationDisputeReview(BaseModel):
    status: str
    admin_note: Optional[str] = None

class DictionarySubmission(BaseModel):
    english_word: str
    obolo_meaning: str
    reason: Optional[str] = None

class BulkDictionarySubmission(BaseModel):
    entries: list[DictionarySubmission]

class DictionaryMeaningRequest(BaseModel):
    english_word: str
    reason: Optional[str] = None

class AddUntranslatedSearchInput(BaseModel):
    translation: str

class DictionaryEntryEdit(BaseModel):
    original_english_word: str
    english_word: str
    obolo_meaning: str

class DictionaryDispute(BaseModel):
    english_word: str
    suggested_meaning: str
    reason: str

class SuggestionCommentInput(BaseModel):
    comment: str

class CreateSessionInput(BaseModel):
    title: Optional[str] = None

class UserRoleInput(BaseModel):
    username: str
    is_admin: bool

class CreateAdminInput(BaseModel):
    username: str
    password: str

class ReviewSuggestion(BaseModel):
    status: str
    admin_note: Optional[str] = None
    corrected_meaning: Optional[str] = None

# Global variables for model and dictionary
model = None
tokenizer = None
dictionary = {}
model_loading = False
model_lock = Lock()

def normalize_dictionary_key(text):
    return re.sub(r"\s+", " ", text.strip().lower())

IRREGULAR_ENGLISH_FORMS = {
    "children": "child",
    "feet": "foot",
    "geese": "goose",
    "knives": "knife",
    "leaves": "leaf",
    "lives": "life",
    "men": "man",
    "mice": "mouse",
    "people": "person",
    "teeth": "tooth",
    "thieves": "thief",
    "wives": "wife",
    "women": "woman",
    "wolves": "wolf",
    "went": "go",
    "gone": "go",
    "did": "do",
    "done": "do",
    "was": "be",
    "were": "be",
    "is": "be",
    "are": "be",
    "am": "be",
    "been": "be",
    "has": "have",
    "had": "have",
    "better": "good",
    "best": "good",
    "worse": "bad",
    "worst": "bad",
}

UNINFLECTED_ENGLISH_WORDS = {"news", "series", "species", "physics", "economics"}

def english_dictionary_candidates(text):
    normalized_text = normalize_dictionary_key(text)
    candidates = [normalized_text]
    if not re.fullmatch(r"[a-z]+", normalized_text):
        return candidates
    if normalized_text in UNINFLECTED_ENGLISH_WORDS:
        return candidates

    irregular_form = IRREGULAR_ENGLISH_FORMS.get(normalized_text)
    if irregular_form:
        candidates.append(irregular_form)

    if normalized_text.endswith("ies") and len(normalized_text) > 3:
        candidates.append(normalized_text[:-3] + "y")
    if normalized_text.endswith(("ches", "shes", "xes", "zes", "sses")):
        candidates.append(normalized_text[:-2])
    elif normalized_text.endswith("oes"):
        candidates.extend((normalized_text[:-2], normalized_text[:-1]))
    elif normalized_text.endswith("ves"):
        candidates.extend((normalized_text[:-3] + "f", normalized_text[:-3] + "fe"))
    elif normalized_text.endswith("ses"):
        candidates.extend((normalized_text[:-1], normalized_text[:-2]))
    elif normalized_text.endswith("s") and not normalized_text.endswith("ss"):
        candidates.append(normalized_text[:-1])

    if normalized_text.endswith("ied") and len(normalized_text) > 3:
        candidates.append(normalized_text[:-3] + "y")
    if normalized_text.endswith("ed") and len(normalized_text) > 3:
        stem = normalized_text[:-2]
        candidates.extend((stem, normalized_text[:-1]))
        if len(stem) > 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])

    if normalized_text.endswith("ying") and len(normalized_text) > 4:
        candidates.append(normalized_text[:-4] + "ie")
    elif normalized_text.endswith("ing") and len(normalized_text) > 4:
        stem = normalized_text[:-3]
        candidates.extend((stem, stem + "e"))
        if len(stem) > 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])

    if normalized_text.endswith("ier") and len(normalized_text) > 3:
        candidates.append(normalized_text[:-3] + "y")
    if normalized_text.endswith("iest") and len(normalized_text) > 4:
        candidates.append(normalized_text[:-4] + "y")
    if normalized_text.endswith("er") and len(normalized_text) > 3:
        stem = normalized_text[:-2]
        candidates.extend((stem, stem + "e"))
        if len(stem) > 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])
    if normalized_text.endswith("est") and len(normalized_text) > 4:
        stem = normalized_text[:-3]
        candidates.extend((stem, stem + "e"))
        if len(stem) > 2 and stem[-1] == stem[-2]:
            candidates.append(stem[:-1])

    return list(dict.fromkeys(candidate for candidate in candidates if candidate))

def find_english_dictionary_entry(text, db):
    candidates = english_dictionary_candidates(text)
    approved_entries = {
        entry.english_word: entry
        for entry in db.query(ApprovedDictionaryEntry).filter(
            ApprovedDictionaryEntry.english_word.in_(candidates)
        ).all()
    }
    for candidate in candidates:
        approved_entry = approved_entries.get(candidate)
        if approved_entry:
            if candidate == candidates[0] and not approved_entry.is_active:
                return None, None, None
            if approved_entry.is_active:
                return approved_entry.obolo_meaning, candidate, "approved"
            continue
        dictionary_translation = dictionary.get(candidate)
        if dictionary_translation:
            return dictionary_translation, candidate, "dictionary"
    return None, None, None

def record_untranslated_search(
    db: Session,
    source_lang: str,
    target_lang: str,
    searched_text: str,
):
    normalized_text = normalize_dictionary_key(searched_text)
    now = datetime.utcnow().isoformat()
    values = {
        "source_lang": source_lang,
        "target_lang": target_lang,
        "normalized_text": normalized_text,
        "searched_text": searched_text.strip(),
        "search_count": 1,
        "status": "pending",
        "first_searched_at": now,
        "last_searched_at": now,
    }
    update_values = {
        "target_lang": target_lang,
        "searched_text": searched_text.strip(),
        "search_count": UntranslatedSearch.search_count + 1,
        "last_searched_at": now,
    }
    if engine.dialect.name == "postgresql":
        statement = postgresql_insert(UntranslatedSearch).values(**values).on_conflict_do_update(
            index_elements=["source_lang", "normalized_text"],
            set_=update_values,
        )
    elif engine.dialect.name == "sqlite":
        statement = sqlite_insert(UntranslatedSearch).values(**values).on_conflict_do_update(
            index_elements=["source_lang", "normalized_text"],
            set_=update_values,
        )
    else:
        raise RuntimeError(f"Untranslated search tracking does not support {engine.dialect.name}.")

    db.execute(statement)
    db.commit()

def load_dictionary():
    global dictionary
    try:
        dict_path = BACKEND_DIR / "obolo_dictionary.json"
        if dict_path.exists():
            with open(dict_path, "r", encoding="utf-8") as f:
                raw_dictionary = json.load(f)
                dictionary = {
                    normalize_dictionary_key(key): value
                    for key, value in raw_dictionary.items()
                }
        else:
            dictionary = {
                normalize_dictionary_key("god"): "Awaji",
                normalize_dictionary_key("morning"): "owelegwe",
                normalize_dictionary_key("thank you"): "oniro",
            }
        logger.info("Dictionary loaded with %s entries.", len(dictionary))
    except (OSError, json.JSONDecodeError) as e:
        logger.error("Failed to load dictionary: %s", e)

def load_ai_model():
    global model, tokenizer, model_loading
    if model is not None and tokenizer is not None:
        return True

    with model_lock:
        if model is not None and tokenizer is not None:
            return True
        if model_loading:
            return False

        model_loading = True

    try:
        import torch
        from transformers import M2M100ForConditionalGeneration, M2M100Tokenizer

        logger.info("Loading Obolo AI model...")
        model_name = "GoogleCalc/obolo-ai-translation"
        tokenizer = M2M100Tokenizer.from_pretrained(model_name)
        model = M2M100ForConditionalGeneration.from_pretrained(model_name)
        logger.info("Obolo AI model loaded successfully.")
        return True
    except Exception as e:
        logger.error("Failed to load Obolo AI model: %s", e)
        return False
    finally:
        model_loading = False

load_dictionary()

@app.get("/")
async def read_index():
    return {"name": "Obolo Translator API", "docs": "/docs"}

@app.get("/health")
def health_check():
    return {"status": "ok"}

@app.get("/api/dashboard/me")
def get_my_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    page: int = 1,
    page_size: int = 10,
    status: str = "all",
    kind: str = "all",
    search: str = "",
):
    if page < 1:
        raise HTTPException(status_code=400, detail="Page must be at least 1.")
    if page_size < 1 or page_size > 50:
        raise HTTPException(status_code=400, detail="Page size must be between 1 and 50.")
    if status not in {"all", "pending", "reviewer_approved", "approved", "rejected"}:
        raise HTTPException(status_code=400, detail="Unsupported contribution status.")
    if kind not in {"all", "addition", "dispute", "meaning_request"}:
        raise HTTPException(status_code=400, detail="Unsupported contribution type.")
    search = search.strip()
    if len(search) > 100:
        raise HTTPException(status_code=400, detail="Search must be 100 characters or fewer.")

    all_contributions = db.query(DictionarySuggestion).filter(
        DictionarySuggestion.submitted_by == current_user.id
    ).order_by(DictionarySuggestion.id.desc()).all()
    status_counts = Counter(item.status for item in all_contributions)
    type_counts = Counter(item.suggestion_type for item in all_contributions)
    comment_count = db.query(func.count(SuggestionComment.id)).filter(
        SuggestionComment.user_id == current_user.id
    ).scalar() or 0
    contribution_query = db.query(DictionarySuggestion).filter(
        DictionarySuggestion.submitted_by == current_user.id
    )
    if status != "all":
        contribution_query = contribution_query.filter(DictionarySuggestion.status == status)
    if kind != "all":
        contribution_query = contribution_query.filter(DictionarySuggestion.suggestion_type == kind)
    if search:
        search_pattern = f"%{search}%"
        contribution_query = contribution_query.filter(
            DictionarySuggestion.english_word.ilike(search_pattern)
            | DictionarySuggestion.obolo_meaning.ilike(search_pattern)
        )

    total_items = contribution_query.count()
    total_pages = (total_items + page_size - 1) // page_size
    contributions = contribution_query.order_by(
        DictionarySuggestion.id.desc()
    ).offset((page - 1) * page_size).limit(page_size).all()

    return {
        "username": current_user.username,
        "translation_count": db.query(func.count(ChatHistory.id)).filter(
            ChatHistory.user_id == current_user.id
        ).scalar() or 0,
        "contribution_counts": {
            "total": len(all_contributions),
            "additions": type_counts.get("addition", 0),
            "disputes": type_counts.get("dispute", 0),
            "meaning_requests": type_counts.get("meaning_request", 0),
            "pending": status_counts.get("pending", 0),
            "reviewer_approved": status_counts.get("reviewer_approved", 0),
            "approved": status_counts.get("approved", 0),
            "rejected": status_counts.get("rejected", 0),
            "comments": comment_count,
        },
        "contributions": [
            {
                "id": item.id,
                "suggestion_type": item.suggestion_type,
                "english_word": item.english_word,
                "obolo_meaning": item.obolo_meaning,
                "reason": item.reason,
                "status": item.status,
                "admin_note": item.admin_note,
                "created_at": item.created_at,
            }
            for item in contributions
        ],
        "translation_disputes": [
            {
                "id": item.id,
                "source_text": item.source_text,
                "translated_text": item.translated_text,
                "source_lang": item.source_lang,
                "target_lang": item.target_lang,
                "reason": item.reason,
                "status": item.status,
                "admin_note": item.admin_note,
                "created_at": item.created_at,
            }
            for item in db.query(TranslationDispute).filter(
                TranslationDispute.user_id == current_user.id
            ).order_by(
                TranslationDispute.created_at.desc()
            ).limit(50).all()
        ],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": total_pages,
        },
    }

@app.get("/api/dashboard/analytics")
def get_dashboard_analytics(
    period: str = "day",
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if period not in {"day", "week", "month", "year"}:
        raise HTTPException(status_code=400, detail="Period must be day, week, month, or year.")

    now = datetime.utcnow()
    if period == "day":
        current_bucket = now.replace(hour=0, minute=0, second=0, microsecond=0)
        bucket_count = 30
        start = current_bucket - timedelta(days=bucket_count - 1)
    elif period == "week":
        current_bucket = (now - timedelta(days=now.weekday())).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        bucket_count = 12
        start = current_bucket - timedelta(weeks=bucket_count - 1)
    elif period == "month":
        current_bucket = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        bucket_count = 12
        start_month = current_bucket.month - (bucket_count - 1)
        year = current_bucket.year + (start_month - 1) // 12
        month = (start_month - 1) % 12 + 1
        start = current_bucket.replace(year=year, month=month)
    else:
        current_bucket = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        bucket_count = 5
        start = current_bucket.replace(year=current_bucket.year - bucket_count + 1)

    history = db.query(ChatHistory).filter(
        ChatHistory.timestamp >= start.isoformat()
    ).all()
    buckets = {}

    for offset in range(bucket_count):
        if period == "day":
            bucket = start + timedelta(days=offset)
            label = bucket.strftime("%b %d")
        elif period == "week":
            bucket = start + timedelta(weeks=offset)
            iso_year, iso_week, _ = bucket.isocalendar()
            label = f"{iso_year}-W{iso_week:02d}"
        elif period == "month":
            month_index = start.month - 1 + offset
            year = start.year + month_index // 12
            month = month_index % 12 + 1
            bucket = start.replace(year=year, month=month)
            label = bucket.strftime("%b %Y")
        else:
            bucket = start.replace(year=start.year + offset)
            label = bucket.strftime("%Y")
        buckets[bucket] = {"label": label, "translations": 0}

    popular_words = Counter()
    for item in history:
        try:
            timestamp = datetime.fromisoformat(item.timestamp)
        except (TypeError, ValueError):
            continue
        if timestamp.tzinfo is not None:
            timestamp = timestamp.astimezone(timezone.utc).replace(tzinfo=None)

        if period == "day":
            bucket = timestamp.replace(hour=0, minute=0, second=0, microsecond=0)
        elif period == "week":
            bucket = (timestamp - timedelta(days=timestamp.weekday())).replace(
                hour=0, minute=0, second=0, microsecond=0
            )
        elif period == "month":
            bucket = timestamp.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        else:
            bucket = timestamp.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)

        if bucket in buckets:
            buckets[bucket]["translations"] += 1
        if item.source_text:
            words = re.findall(r"[^\W_]+(?:['’-][^\W_]+)*", item.source_text.casefold())
            popular_words.update(words)

    total_translations = db.query(func.count(ChatHistory.id)).scalar() or 0
    total_contributions = db.query(func.count(DictionarySuggestion.id)).scalar() or 0
    contributor_count = db.query(
        func.count(func.distinct(DictionarySuggestion.submitted_by))
    ).scalar() or 0

    return {
        "period": period,
        "total_translations": total_translations,
        "period_translations": sum(item["translations"] for item in buckets.values()),
        "dictionary_submissions": total_contributions,
        "dictionary_word_count": len(dictionary),
        "contributors": contributor_count,
        "timeline": list(buckets.values()),
        "popular_words": [
            {"word": word, "count": count}
            for word, count in popular_words.most_common(10)
        ],
    }

# --- AUTHENTICATION ROUTES ---
@app.post("/api/register")
def register(user: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(User.username == user.username).first():
        raise HTTPException(status_code=400, detail="Username already registered")
    hashed_pw = pwd_context.hash(user.password)
    db.add(User(username=user.username, hashed_password=hashed_pw, is_admin=0, is_super_admin=0))
    db.commit()
    return {"message": "User created successfully"}

@app.post("/api/login")
def login(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == form_data.username).first()
    if not user or not pwd_context.verify(form_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect username or password")
    
    access_token = jwt.encode({"sub": user.username, "exp": datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)}, SECRET_KEY, algorithm=ALGORITHM)
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "is_admin": bool(user.is_admin),
        "is_super_admin": bool(user.is_super_admin),
    }

@app.get("/api/me")
def get_current_account(current_user: User = Depends(get_current_user)):
    return {
        "username": current_user.username,
        "is_admin": bool(current_user.is_admin),
        "is_super_admin": bool(current_user.is_super_admin),
    }

@app.get("/api/super-admin/users")
def list_users_for_role_management(
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    users = db.query(User).order_by(User.username.asc()).all()
    return [
        {
            "id": user.id,
            "username": user.username,
            "is_admin": bool(user.is_admin),
            "is_super_admin": bool(user.is_super_admin),
        }
        for user in users
    ]

@app.patch("/api/super-admin/users/role")
def assign_user_admin_role(
    input: UserRoleInput,
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    user = db.query(User).filter(User.username == input.username).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.is_super_admin and not input.is_admin:
        raise HTTPException(status_code=400, detail="Cannot remove the super admin role with this action.")
    user.is_admin = 1 if input.is_admin else 0
    db.commit()
    return {
        "username": user.username,
        "is_admin": bool(user.is_admin),
        "is_super_admin": bool(user.is_super_admin),
    }

@app.post("/api/super-admin/users")
def create_admin_account(
    input: CreateAdminInput,
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    username = input.username.strip()
    password = input.password
    if len(username) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters.")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=400, detail="Username already exists.")

    admin = User(
        username=username,
        hashed_password=pwd_context.hash(password),
        is_admin=1,
        is_super_admin=0,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return {
        "id": admin.id,
        "username": admin.username,
        "is_admin": True,
        "is_super_admin": False,
    }

# --- TRANSLATION ROUTES ---
@app.post("/api/translate")
async def translate(
    req: TranslateRequest, 
    db: Session = Depends(get_db), 
    current_user: Optional[User] = Depends(get_current_user_optional)
):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    load_dictionary()
    translation = ""
    translation_found = False
    
    # English to Obolo
    if req.source_lang == "en" and req.target_lang == "obolo":
        text_lower = normalize_dictionary_key(req.text)
        dictionary_translation, matched_word, match_source = find_english_dictionary_entry(text_lower, db)
        translation = dictionary_translation or "We don't have this translation yet, but we've added it to our review list."
        translation_found = bool(dictionary_translation)
        if match_source == "dictionary":
            logger.info("Dictionary hit: %s (matched %s)", text_lower, matched_word)
        elif match_source == "approved":
            logger.info("Approved dictionary hit: %s (matched %s)", text_lower, matched_word)
        else:
            logger.info("Dictionary miss: %s", req.text)

    # Obolo to English
    elif req.source_lang == "obolo" and req.target_lang == "en":
        reverse_dict = {
            normalize_dictionary_key(value): key
            for key, value in dictionary.items()
        }
        text_lower = normalize_dictionary_key(req.text)
        dictionary_translation = reverse_dict.get(text_lower)
        if dictionary_translation:
            word_override = db.query(ApprovedDictionaryEntry).filter(
                ApprovedDictionaryEntry.english_word == dictionary_translation
            ).first()
            if (
                word_override
                and (
                    not word_override.is_active
                    or word_override.normalized_obolo_meaning != text_lower
                )
            ):
                dictionary_translation = None
        approved_entry = db.query(ApprovedDictionaryEntry).filter(
            ApprovedDictionaryEntry.normalized_obolo_meaning == text_lower,
            ApprovedDictionaryEntry.is_active.is_(True),
        ).order_by(ApprovedDictionaryEntry.english_word.asc()).first()
        translation = (
            approved_entry.english_word
            if approved_entry
            else dictionary_translation or "We don't have this translation yet, but we've added it to our review list."
        )
        translation_found = bool(approved_entry or dictionary_translation)

    else:
        raise HTTPException(status_code=400, detail="Unsupported language pair.")

    if not translation_found:
        if len(req.text) <= 300:
            record_untranslated_search(db, req.source_lang, req.target_lang, req.text)
        else:
            logger.warning("Skipped recording an untranslated search longer than 300 characters.")

    # Save to history ONLY if user is logged in
    if current_user:
        session = None
        if req.session_id:
            session = db.query(ChatSession).filter(
                ChatSession.id == req.session_id,
                ChatSession.user_id == current_user.id,
            ).first()
            if not session:
                raise HTTPException(status_code=404, detail="Chat session not found.")
        if not session:
            session = ChatSession(user_id=current_user.id, title=req.text[:45])
            db.add(session)
            db.commit()
            db.refresh(session)

        history = ChatHistory(
            user_id=current_user.id,
            source_text=req.text,
            translated_text=translation,
            source_lang=req.source_lang,
            target_lang=req.target_lang,
            session_id=session.id,
        )
        db.add(history)
        session.updated_at = datetime.utcnow().isoformat()
        db.commit()

    return {"translation": translation, "session_id": session.id if current_user else None}

@app.post("/api/translation-disputes")
def submit_translation_dispute(
    request: TranslationDisputeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    source_text = request.source_text.strip()
    translated_text = request.translated_text.strip()
    reason = request.reason.strip()
    if not source_text or not translated_text or not reason:
        raise HTTPException(
            status_code=400,
            detail="The original text, translation result, and reason are required.",
        )
    if len(reason) > 2000:
        raise HTTPException(status_code=400, detail="The reason must be 2,000 characters or fewer.")
    if (request.source_lang, request.target_lang) not in {("en", "obolo"), ("obolo", "en")}:
        raise HTTPException(status_code=400, detail="Unsupported language pair.")

    if request.session_id is not None:
        session = db.query(ChatSession).filter(
            ChatSession.id == request.session_id,
            ChatSession.user_id == current_user.id,
        ).first()
        if not session:
            raise HTTPException(status_code=404, detail="Chat session not found.")

    dispute = TranslationDispute(
        user_id=current_user.id,
        session_id=request.session_id,
        source_text=source_text,
        translated_text=translated_text,
        source_lang=request.source_lang,
        target_lang=request.target_lang,
        reason=reason,
        status="pending",
    )
    db.add(dispute)
    db.commit()
    db.refresh(dispute)
    return {"id": dispute.id, "status": dispute.status, "message": "Translation dispute sent to an admin."}

@app.get("/api/admin/translation-disputes")
def list_translation_disputes(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    disputes = db.query(TranslationDispute, User.username).join(
        User, User.id == TranslationDispute.user_id
    ).order_by(
        TranslationDispute.status != "pending",
        TranslationDispute.created_at.desc(),
    ).limit(100).all()
    return [
        {
            "id": dispute.id,
            "username": username,
            "source_text": dispute.source_text,
            "translated_text": dispute.translated_text,
            "source_lang": dispute.source_lang,
            "target_lang": dispute.target_lang,
            "reason": dispute.reason,
            "status": dispute.status,
            "admin_note": dispute.admin_note,
            "created_at": dispute.created_at,
        }
        for dispute, username in disputes
    ]

@app.patch("/api/admin/translation-disputes/{dispute_id}")
def review_translation_dispute(
    dispute_id: int,
    review: TranslationDisputeReview,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    if review.status not in {"pending", "resolved", "dismissed"}:
        raise HTTPException(
            status_code=400,
            detail="Status must be pending, resolved, or dismissed.",
        )
    admin_note = review.admin_note.strip() if review.admin_note else ""
    if review.status != "pending" and not admin_note:
        raise HTTPException(
            status_code=400,
            detail="Add a note before resolving or dismissing this report.",
        )
    if len(admin_note) > 2000:
        raise HTTPException(
            status_code=400,
            detail="The resolution note must be 2,000 characters or fewer.",
        )

    dispute = db.query(TranslationDispute).filter(
        TranslationDispute.id == dispute_id
    ).first()
    if not dispute:
        raise HTTPException(status_code=404, detail="Translation dispute not found.")

    dispute.status = review.status
    dispute.admin_note = admin_note or None
    db.commit()
    return {
        "id": dispute.id,
        "status": dispute.status,
        "admin_note": dispute.admin_note,
        "message": f"Translation report {dispute.status}.",
    }

# --- COMMUNITY DICTIONARY CONTRIBUTIONS ---
def find_existing_dictionary_contributions(english_words, db: Session):
    candidates_by_word = {
        word: english_dictionary_candidates(word)
        for word in english_words
    }
    all_candidates = {
        candidate
        for candidates in candidates_by_word.values()
        for candidate in candidates
    }
    dictionary_entries = get_effective_dictionary_entries(db)
    pending_words = {
        suggestion.english_word
        for suggestion in db.query(DictionarySuggestion).filter(
            DictionarySuggestion.english_word.in_(all_candidates),
            DictionarySuggestion.status.in_(("pending", "reviewer_approved")),
        ).all()
    }

    matches = {}
    for word, candidates in candidates_by_word.items():
        for candidate in candidates:
            if candidate in dictionary_entries:
                matches[word] = ("dictionary", candidate)
                break
            if candidate in pending_words:
                matches[word] = ("pending", candidate)
                break
    return matches

@app.post("/api/dictionary/suggestions")
def submit_dictionary_word(
    submission: DictionarySubmission,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    english_word = normalize_dictionary_key(submission.english_word)
    obolo_meaning = submission.obolo_meaning.strip()
    if not english_word or not obolo_meaning:
        raise HTTPException(status_code=400, detail="English word and Obolo meaning are required.")

    existing = find_existing_dictionary_contributions([english_word], db).get(english_word)
    if existing:
        kind, matched_word = existing
        if kind == "dictionary":
            raise HTTPException(
                status_code=409,
                detail=f"“{english_word}” already exists in the dictionary as “{matched_word}”. Use the dispute form to suggest a correction.",
            )
        raise HTTPException(
            status_code=409,
            detail=f"“{english_word}” has already been submitted as “{matched_word}” and is awaiting review.",
        )

    suggestion = DictionarySuggestion(
        submitted_by=current_user.id,
        suggestion_type="addition",
        english_word=english_word,
        obolo_meaning=obolo_meaning,
        reason=submission.reason.strip() if submission.reason else None,
        status="pending",
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    return {"id": suggestion.id, "status": suggestion.status, "message": "Word submitted for review."}

@app.post("/api/dictionary/suggestions/bulk")
def submit_dictionary_words_bulk(
    submission: BulkDictionarySubmission,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not submission.entries:
        raise HTTPException(status_code=400, detail="Add at least one word pair.")
    if len(submission.entries) > 100:
        raise HTTPException(status_code=400, detail="Submit no more than 100 word pairs at a time.")

    normalized_entries = []
    seen_words = set()
    for index, item in enumerate(submission.entries, start=1):
        english_word = normalize_dictionary_key(item.english_word)
        obolo_meaning = item.obolo_meaning.strip()
        if not english_word or not obolo_meaning:
            raise HTTPException(
                status_code=400,
                detail=f"Word pair {index} must include both an English word and an Obolo meaning.",
            )
        if len(english_word) > 300 or len(obolo_meaning) > 300:
            raise HTTPException(
                status_code=400,
                detail=f"Words and meanings must be 300 characters or fewer (pair {index}).",
            )
        if english_word in seen_words:
            raise HTTPException(
                status_code=400,
                detail=f"The English word “{english_word}” appears more than once in this batch.",
            )
        seen_words.add(english_word)
        normalized_entries.append(
            (english_word, obolo_meaning, item.reason.strip() if item.reason else None)
        )

    existing_matches = find_existing_dictionary_contributions(
        [english_word for english_word, _, _ in normalized_entries],
        db,
    )
    if existing_matches:
        existing_terms = [
            f"“{english_word}” ({'already in the dictionary' if kind == 'dictionary' else 'awaiting review'} as “{matched_word}”)"
            for english_word, (kind, matched_word) in existing_matches.items()
        ]
        raise HTTPException(
            status_code=409,
            detail=f"Some entries already exist or are awaiting review: {', '.join(existing_terms)}. Remove them from the batch before submitting.",
        )

    suggestions = [
        DictionarySuggestion(
            submitted_by=current_user.id,
            suggestion_type="addition",
            english_word=english_word,
            obolo_meaning=obolo_meaning,
            reason=reason,
            status="pending",
        )
        for english_word, obolo_meaning, reason in normalized_entries
    ]
    db.add_all(suggestions)
    db.commit()
    return {
        "count": len(suggestions),
        "status": "pending",
        "message": f"{len(suggestions)} word pairs submitted for review.",
    }

@app.post("/api/dictionary/requests")
def request_dictionary_meaning(
    request: DictionaryMeaningRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    english_word = normalize_dictionary_key(request.english_word)
    if not english_word:
        raise HTTPException(status_code=400, detail="Enter the English word or phrase you are looking for.")

    load_dictionary()
    if english_word in dictionary:
        raise HTTPException(
            status_code=409,
            detail="This word is already in the dictionary. Use the dispute form to suggest a correction.",
        )

    suggestion = DictionarySuggestion(
        submitted_by=current_user.id,
        suggestion_type="meaning_request",
        english_word=english_word,
        obolo_meaning="",
        reason=request.reason.strip() if request.reason else None,
        status="pending",
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    return {
        "id": suggestion.id,
        "status": suggestion.status,
        "message": "Meaning request submitted for review.",
    }

@app.get("/api/dictionary/suggestions")
def list_dictionary_suggestions(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    suggestions = db.query(DictionarySuggestion).order_by(DictionarySuggestion.id.desc()).all()
    result = []
    for item in suggestions:
        if not current_user.is_admin and item.status != "pending" and item.submitted_by != current_user.id:
            continue
        submitter = db.query(User).filter(User.id == item.submitted_by).first()
        comments = db.query(SuggestionComment).filter(SuggestionComment.suggestion_id == item.id).order_by(SuggestionComment.id.asc()).all()
        result.append({
            "id": item.id,
            "submitted_by": submitter.username if submitter else "Unknown",
            "suggestion_type": item.suggestion_type,
            "english_word": item.english_word,
            "obolo_meaning": item.obolo_meaning,
            "reason": item.reason,
            "status": item.status,
            "admin_note": item.admin_note,
            "created_at": item.created_at,
            "comments": [
                {
                    "id": comment.id,
                    "username": (db.query(User).filter(User.id == comment.user_id).first() or User(username="Unknown")).username,
                    "comment": comment.comment,
                    "created_at": comment.created_at,
                }
                for comment in comments
            ],
        })
    return result

@app.post("/api/dictionary/suggestions/{suggestion_id}/comments")
def comment_on_suggestion(
    suggestion_id: int,
    input: SuggestionCommentInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    suggestion = db.query(DictionarySuggestion).filter(DictionarySuggestion.id == suggestion_id).first()
    if not suggestion:
        raise HTTPException(status_code=404, detail="Submission not found.")
    comment_text = input.comment.strip()
    if not comment_text:
        raise HTTPException(status_code=400, detail="Comment cannot be empty.")
    comment = SuggestionComment(suggestion_id=suggestion.id, user_id=current_user.id, comment=comment_text)
    db.add(comment)
    db.commit()
    return {"message": "Comment added."}

@app.post("/api/dictionary/disputes")
def dispute_dictionary_word(
    dispute: DictionaryDispute,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    english_word = normalize_dictionary_key(dispute.english_word)
    suggested_meaning = dispute.suggested_meaning.strip()
    reason = dispute.reason.strip()
    if not english_word or not suggested_meaning or not reason:
        raise HTTPException(status_code=400, detail="Word, suggested meaning, and reason are required.")
    load_dictionary()
    current_meaning = dictionary.get(english_word)
    if not current_meaning:
        raise HTTPException(status_code=404, detail="This word is not currently in the dictionary.")

    suggestion = DictionarySuggestion(
        submitted_by=current_user.id,
        suggestion_type="dispute",
        english_word=english_word,
        obolo_meaning=suggested_meaning,
        reason=f"Current meaning: {current_meaning}\nDispute reason: {reason}",
        status="pending",
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    return {"id": suggestion.id, "status": suggestion.status, "message": "Dispute submitted for review."}

@app.post("/api/admin/dictionary/suggestions/{suggestion_id}/review")
def review_dictionary_suggestion(
    suggestion_id: int,
    review: ReviewSuggestion,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    suggestion = db.query(DictionarySuggestion).filter(DictionarySuggestion.id == suggestion_id).first()
    if not suggestion:
        raise HTTPException(status_code=404, detail="Submission not found.")
    status = review.status.strip().lower()
    if status not in {"approved", "rejected", "reviewer_approved"}:
        raise HTTPException(status_code=400, detail="Status must be approved, reviewer_approved, or rejected.")

    if status == "reviewer_approved" and not admin.is_super_admin and not admin.is_admin:
        raise HTTPException(status_code=403, detail="Administrator access required.")

    if status == "approved":
        if not admin.is_super_admin:
            raise HTTPException(status_code=403, detail="Only the super admin can give final approval.")
        corrected_meaning = review.corrected_meaning.strip() if review.corrected_meaning else suggestion.obolo_meaning.strip()
        if not corrected_meaning:
            raise HTTPException(status_code=400, detail="A corrected Obolo meaning is required.")
        english_word = normalize_dictionary_key(suggestion.english_word)
        approved_entry = db.query(ApprovedDictionaryEntry).filter(
            ApprovedDictionaryEntry.english_word == english_word
        ).first()
        if approved_entry:
            approved_entry.obolo_meaning = corrected_meaning
            approved_entry.normalized_obolo_meaning = normalize_dictionary_key(corrected_meaning)
            approved_entry.is_active = True
            approved_entry.updated_at = datetime.utcnow().isoformat()
        else:
            db.add(ApprovedDictionaryEntry(
                english_word=english_word,
                obolo_meaning=corrected_meaning,
                normalized_obolo_meaning=normalize_dictionary_key(corrected_meaning),
                updated_at=datetime.utcnow().isoformat(),
            ))

    suggestion.status = status
    suggestion.admin_note = review.admin_note.strip() if review.admin_note else None
    suggestion.reviewed_at = datetime.utcnow().isoformat()
    db.commit()
    return {"message": f"Submission {status}.", "status": status}

def get_effective_dictionary_entries(db: Session):
    load_dictionary()
    entries = {
        word: {
            "english_word": word,
            "obolo_meaning": meaning,
            "source": "dictionary",
        }
        for word, meaning in dictionary.items()
    }
    for entry in db.query(ApprovedDictionaryEntry).order_by(
        ApprovedDictionaryEntry.english_word.asc()
    ).all():
        if not entry.is_active:
            entries.pop(entry.english_word, None)
            continue
        entries[entry.english_word] = {
            "english_word": entry.english_word,
            "obolo_meaning": entry.obolo_meaning,
            "source": "approved",
        }
    return entries

@app.get("/api/admin/dictionary/export")
def export_dictionary_entries(
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    entries = get_effective_dictionary_entries(db)
    return {
        entry["english_word"]: entry["obolo_meaning"]
        for entry in sorted(entries.values(), key=lambda item: item["english_word"])
    }

@app.get("/api/admin/dictionary/entries")
def list_dictionary_entries(
    search: str = "",
    page: int = 1,
    page_size: int = 15,
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    if page < 1:
        raise HTTPException(status_code=400, detail="Page must be at least 1.")
    if page_size < 1 or page_size > 50:
        raise HTTPException(status_code=400, detail="Page size must be between 1 and 50.")
    search = search.strip().casefold()
    if len(search) > 100:
        raise HTTPException(status_code=400, detail="Search must be 100 characters or fewer.")

    entries = get_effective_dictionary_entries(db)
    matching_entries = [
        entry
        for entry in entries.values()
        if not search
        or search in entry["english_word"].casefold()
        or search in entry["obolo_meaning"].casefold()
    ]
    matching_entries.sort(key=lambda entry: entry["english_word"])
    total_items = len(matching_entries)
    start = (page - 1) * page_size
    return {
        "entries": matching_entries[start:start + page_size],
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_items": total_items,
            "total_pages": (total_items + page_size - 1) // page_size,
        },
    }

@app.put("/api/admin/dictionary/entries")
def edit_dictionary_entry(
    input: DictionaryEntryEdit,
    db: Session = Depends(get_db),
    super_admin: User = Depends(require_super_admin),
):
    original_english_word = normalize_dictionary_key(input.original_english_word)
    english_word = normalize_dictionary_key(input.english_word)
    obolo_meaning = input.obolo_meaning.strip()
    if not original_english_word or not english_word or not obolo_meaning:
        raise HTTPException(status_code=400, detail="English word and Obolo meaning are required.")
    if (
        len(original_english_word) > 300
        or len(english_word) > 300
        or len(obolo_meaning) > 300
    ):
        raise HTTPException(status_code=400, detail="Word and meaning must be 300 characters or fewer.")

    load_dictionary()
    now = datetime.utcnow().isoformat()
    original_entry = db.query(ApprovedDictionaryEntry).filter(
        ApprovedDictionaryEntry.english_word == original_english_word
    ).first()
    original_meaning = (
        original_entry.obolo_meaning
        if original_entry and original_entry.is_active
        else dictionary.get(original_english_word)
    )
    if not original_meaning:
        raise HTTPException(status_code=404, detail="Dictionary entry not found.")

    if original_english_word != english_word:
        if original_entry:
            original_entry.is_active = False
            original_entry.updated_at = now
        else:
            db.add(ApprovedDictionaryEntry(
                english_word=original_english_word,
                obolo_meaning=original_meaning,
                normalized_obolo_meaning=normalize_dictionary_key(original_meaning),
                is_active=False,
                updated_at=now,
            ))

    entry = db.query(ApprovedDictionaryEntry).filter(
        ApprovedDictionaryEntry.english_word == english_word
    ).first()
    if entry:
        entry.obolo_meaning = obolo_meaning
        entry.normalized_obolo_meaning = normalize_dictionary_key(obolo_meaning)
        entry.is_active = True
        entry.updated_at = now
    else:
        db.add(ApprovedDictionaryEntry(
            english_word=english_word,
            obolo_meaning=obolo_meaning,
            normalized_obolo_meaning=normalize_dictionary_key(obolo_meaning),
            is_active=True,
            updated_at=now,
        ))
    db.query(DictionarySuggestion).filter(
        DictionarySuggestion.english_word == original_english_word,
        DictionarySuggestion.status == "approved",
    ).update(
        {
            DictionarySuggestion.english_word: english_word,
            DictionarySuggestion.obolo_meaning: obolo_meaning,
        },
        synchronize_session=False,
    )
    db.commit()
    return {
        "english_word": english_word,
        "obolo_meaning": obolo_meaning,
        "message": "Dictionary entry updated.",
    }

@app.get("/api/admin/untranslated-searches")
def list_untranslated_searches(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    searches = db.query(UntranslatedSearch).filter(
        UntranslatedSearch.status != "approved"
    ).order_by(
        UntranslatedSearch.status.asc(),
        UntranslatedSearch.search_count.desc(),
        UntranslatedSearch.last_searched_at.desc(),
    ).limit(100).all()
    return [
        {
            "id": item.id,
            "source_lang": item.source_lang,
            "target_lang": item.target_lang,
            "searched_text": item.searched_text,
            "search_count": item.search_count,
            "status": item.status,
            "first_searched_at": item.first_searched_at,
            "last_searched_at": item.last_searched_at,
        }
        for item in searches
    ]

@app.post("/api/admin/untranslated-searches/{search_id}/add")
def add_translation_for_untranslated_search(
    search_id: int,
    input: AddUntranslatedSearchInput,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    search = db.query(UntranslatedSearch).filter(UntranslatedSearch.id == search_id).first()
    if not search:
        raise HTTPException(status_code=404, detail="Unavailable search not found.")
    if search.status != "pending":
        raise HTTPException(status_code=409, detail="This unavailable search has already been submitted for review.")

    translation = input.translation.strip()
    if not translation:
        raise HTTPException(status_code=400, detail="Enter the translation before adding this word.")
    if len(translation) > 300:
        raise HTTPException(status_code=400, detail="The translation must be 300 characters or fewer.")

    if search.source_lang == "en":
        english_word = normalize_dictionary_key(search.searched_text)
        obolo_meaning = translation
    else:
        english_word = normalize_dictionary_key(translation)
        obolo_meaning = search.searched_text.strip()
    if not english_word or not obolo_meaning:
        raise HTTPException(status_code=400, detail="A valid English word and Obolo meaning are required.")

    now = datetime.utcnow().isoformat()
    status = "approved" if admin.is_super_admin else "reviewer_approved"
    reason = f"Added from an unavailable search ({search.search_count} searches)."
    suggestion = DictionarySuggestion(
        submitted_by=admin.id,
        suggestion_type="addition",
        english_word=english_word,
        obolo_meaning=obolo_meaning,
        reason=reason,
        status=status,
        reviewed_at=now,
    )
    db.add(suggestion)

    if admin.is_super_admin:
        entry = db.query(ApprovedDictionaryEntry).filter(
            ApprovedDictionaryEntry.english_word == english_word
        ).first()
        if entry:
            entry.obolo_meaning = obolo_meaning
            entry.normalized_obolo_meaning = normalize_dictionary_key(obolo_meaning)
            entry.updated_at = now
        else:
            db.add(ApprovedDictionaryEntry(
                english_word=english_word,
                obolo_meaning=obolo_meaning,
                normalized_obolo_meaning=normalize_dictionary_key(obolo_meaning),
                updated_at=now,
            ))

    search.status = status
    db.commit()
    db.refresh(suggestion)
    return {
        "id": suggestion.id,
        "status": status,
        "message": "Translation added to the dictionary." if admin.is_super_admin
        else "Translation sent to the super admin for final approval.",
    }

# --- CHAT SESSION & HISTORY ROUTES (Require Login) ---
@app.post("/api/sessions")
def create_chat_session(
    input: CreateSessionInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    title = input.title.strip() if input.title and input.title.strip() else "New chat"
    session = ChatSession(user_id=current_user.id, title=title)
    db.add(session)
    db.commit()
    db.refresh(session)
    return {"id": session.id, "title": session.title, "created_at": session.created_at}

@app.get("/api/sessions")
def list_chat_sessions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    sessions = db.query(ChatSession).filter(
        ChatSession.user_id == current_user.id
    ).order_by(ChatSession.updated_at.desc(), ChatSession.id.desc()).all()
    return [
        {
            "id": session.id,
            "title": session.title,
            "created_at": session.created_at,
            "updated_at": session.updated_at,
        }
        for session in sessions
    ]

@app.get("/api/sessions/{session_id}")
def get_chat_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    history = db.query(ChatHistory).filter(
        ChatHistory.session_id == session_id,
        ChatHistory.user_id == current_user.id,
    ).order_by(ChatHistory.id.asc()).all()
    return {
        "id": session.id,
        "title": session.title,
        "messages": [
            {
                "id": item.id,
                "source_text": item.source_text,
                "translated_text": item.translated_text,
                "source_lang": item.source_lang,
                "target_lang": item.target_lang,
                "timestamp": item.timestamp,
            }
            for item in history
        ],
    }

@app.patch("/api/sessions/{session_id}")
def rename_chat_session(
    session_id: int,
    input: CreateSessionInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    title = input.title.strip() if input.title and input.title.strip() else ""
    if not title:
        raise HTTPException(status_code=400, detail="Session title cannot be empty.")
    if len(title) > 100:
        raise HTTPException(status_code=400, detail="Session title must be 100 characters or fewer.")
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    session.title = title
    db.commit()
    return {"id": session.id, "title": session.title}

@app.delete("/api/sessions/{session_id}")
def delete_chat_session(
    session_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    session = db.query(ChatSession).filter(
        ChatSession.id == session_id,
        ChatSession.user_id == current_user.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    db.query(ChatHistory).filter(ChatHistory.session_id == session_id).delete(synchronize_session=False)
    db.delete(session)
    db.commit()
    return {"message": "Chat session deleted."}

@app.get("/api/history")
def get_history(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(ChatHistory).filter(
        ChatHistory.user_id == current_user.id
    ).order_by(ChatHistory.id.desc()).all()

@app.post("/api/voice")
async def process_voice(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    return {"message": f"Voice file {file.filename} received. Processing coming soon."}

@app.post("/api/video")
async def process_video(file: UploadFile = File(...), current_user: User = Depends(get_current_user)):
    return {"message": f"Video file {file.filename} received. Processing coming soon."}