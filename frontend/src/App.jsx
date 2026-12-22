import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from './api.js';
import Dashboard from './Dashboard.jsx';

function parseChatTimestamp(timestamp) {
  if (!timestamp) return null;
  const timestampWithTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(timestamp)
    ? timestamp
    : `${timestamp}Z`;
  const date = new Date(timestampWithTimezone);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatChatTimestamp(timestamp) {
  const date = parseChatTimestamp(timestamp);
  if (!date) return 'Time unavailable';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function getLocalDateKey(timestamp) {
  const date = parseChatTimestamp(timestamp);
  if (!date) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('obolo_token'));
  const [account, setAccount] = useState(null);
  const [page, setPage] = useState(() => ['/account', '/dashboard'].includes(window.location.pathname) ? 'dashboard' : 'translator');
  const [loginOpen, setLoginOpen] = useState(false);
  const [registerMode, setRegisterMode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [notice, setNotice] = useState(null);
  const [translating, setTranslating] = useState(false);
  const [activeTab, setActiveTab] = useState('text-tab');
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLang, setTargetLang] = useState('obolo');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [translationResult, setTranslationResult] = useState(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [translationError, setTranslationError] = useState('');
  const [sessions, setSessions] = useState([]);
  const [sessionSearchInput, setSessionSearchInput] = useState('');
  const [sessionDateFilter, setSessionDateFilter] = useState('');
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [expandedSessionId, setExpandedSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionMessagesLoading, setSessionMessagesLoading] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState(null);
  const [sessionTitleInput, setSessionTitleInput] = useState('');
  const [savingSessionId, setSavingSessionId] = useState(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(
    () => localStorage.getItem('obolo_history_collapsed') === 'true',
  );
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const voiceInput = useRef(null);
  const videoInput = useRef(null);
  const activeSessionRef = useRef(null);
  const sessionLoadRequestRef = useRef(0);

  const showNotice = useCallback((message, type = 'info') => {
    setNotice({ message, type });
  }, []);

  async function loadSessions(currentToken = token) {
    if (!currentToken) return;
    setSessionsLoading(true);
    try {
      const data = await apiRequest('/api/sessions', { token: currentToken });
      setSessions(data);
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      setSessionsLoading(false);
    }
  }

  async function openSession(sessionId, currentToken = token) {
    if (!currentToken) return;
    const requestId = ++sessionLoadRequestRef.current;
    activeSessionRef.current = sessionId;
    setActiveSessionId(sessionId);
    setExpandedSessionId(sessionId);
    setMessages([]);
    setSessionMessagesLoading(true);
    try {
      const session = await apiRequest(`/api/sessions/${sessionId}`, { token: currentToken });
      if (requestId !== sessionLoadRequestRef.current) return;
      setMessages(session.messages);
      setSessionMessagesLoading(false);
      await loadSessions(currentToken);
    } catch (error) {
      if (requestId === sessionLoadRequestRef.current) {
        setSessionMessagesLoading(false);
        showNotice(error.message, 'error');
      }
    }
  }

  useEffect(() => {
    if (!token) {
      setAccount(null);
      setSessions([]);
      setMessages([]);
      setSessionMessagesLoading(false);
      sessionLoadRequestRef.current += 1;
      activeSessionRef.current = null;
      setActiveSessionId(null);
      setExpandedSessionId(null);
      setRenamingSessionId(null);
      setSessionTitleInput('');
      if (['/account', '/dashboard'].includes(window.location.pathname)) {
        window.history.replaceState({}, '', '/');
        setPage('translator');
      }
      return;
    }

    let active = true;
    apiRequest('/api/me', { token })
      .then((data) => {
        if (active) setAccount(data);
      })
      .catch((error) => {
        if (!active) return;
        localStorage.removeItem('obolo_token');
        setToken(null);
        showNotice('Your session expired. Please sign in again.', 'error');
        console.error('Unable to refresh account:', error);
      });

    loadSessions(token);
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    function syncPageFromUrl() {
      setPage(['/account', '/dashboard'].includes(window.location.pathname) ? 'dashboard' : 'translator');
    }
    window.addEventListener('popstate', syncPageFromUrl);
    return () => window.removeEventListener('popstate', syncPageFromUrl);
  }, []);

  async function handleAuthSubmit(event) {
    event.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      if (registerMode) {
        await apiRequest('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        setRegisterMode(false);
        setPassword('');
        setPasswordVisible(false);
        showNotice('Account created. You can now sign in.', 'success');
        return;
      }

      const body = new URLSearchParams({ username, password });
      const auth = await apiRequest('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      localStorage.setItem('obolo_token', auth.access_token);
      const currentAccount = await apiRequest('/api/me', { token: auth.access_token });
      setAccount(currentAccount);
      setToken(auth.access_token);
      setLoginOpen(false);
      setPassword('');
      setPasswordVisible(false);
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    localStorage.removeItem('obolo_token');
    setToken(null);
    setAccount(null);
    sessionLoadRequestRef.current += 1;
    activeSessionRef.current = null;
    setActiveSessionId(null);
    setExpandedSessionId(null);
    setMessages([]);
    setRenamingSessionId(null);
    setSessionTitleInput('');
    if (page === 'dashboard') navigateTo('translator');
  }

  function navigateTo(targetPage) {
    const path = targetPage === 'dashboard' ? '/account' : '/';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setPage(targetPage);
  }

  async function translate(event) {
    event.preventDefault();
    if (translating) return;
    if (!sourceText.trim()) {
      setTranslationError('Enter text to translate.');
      return;
    }
    setTranslationError('');
    setTranslating(true);
    try {
      let sessionId = activeSessionId;
      if (token && !sessionId) {
        const created = await apiRequest('/api/sessions', {
          token,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: sourceText.slice(0, 45) }),
        });
        sessionId = created.id;
        activeSessionRef.current = sessionId;
        setActiveSessionId(sessionId);
        setExpandedSessionId(sessionId);
      }

      const result = await apiRequest('/api/translate', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sourceText,
          source_lang: sourceLang,
          target_lang: targetLang,
          session_id: sessionId,
        }),
      });
      const resultSessionId = result.session_id || sessionId;
      if (!token || activeSessionRef.current === resultSessionId) {
        setTranslatedText(result.translation);
        setTranslationResult({
          sourceText,
          translatedText: result.translation,
          sourceLang,
          targetLang,
          sessionId: resultSessionId,
        });
      }
      if (resultSessionId && token) {
        if (activeSessionRef.current === resultSessionId) {
          await openSession(resultSessionId);
        } else {
          await loadSessions();
        }
      }
    } catch (error) {
      setTranslationError(error.message);
    } finally {
      setTranslating(false);
    }
  }

  async function submitTranslationDispute(event) {
    event.preventDefault();
    if (!token || !translationResult || disputeSubmitting) return;
    setDisputeSubmitting(true);
    try {
      await apiRequest('/api/translation-disputes', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_text: translationResult.sourceText,
          translated_text: translationResult.translatedText,
          source_lang: translationResult.sourceLang,
          target_lang: translationResult.targetLang,
          session_id: translationResult.sessionId,
          reason: disputeReason,
        }),
      });
      setDisputeOpen(false);
      setDisputeReason('');
      showNotice('Your report has been sent to an admin for review.', 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      setDisputeSubmitting(false);
    }
  }

  function swapLanguages() {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    setSourceText(translatedText);
    setTranslatedText(sourceText);
    setTranslationResult(null);
  }

  async function createSession() {
    if (!token) return;
    sessionLoadRequestRef.current += 1;
    activeSessionRef.current = null;
    setActiveSessionId(null);
    setExpandedSessionId(null);
    setMessages([]);
    setSessionMessagesLoading(false);
    setRenamingSessionId(null);
    setSessionTitleInput('');
    try {
      const session = await apiRequest('/api/sessions', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New chat' }),
      });
      sessionLoadRequestRef.current += 1;
      activeSessionRef.current = session.id;
      setActiveSessionId(session.id);
      setExpandedSessionId(session.id);
      setMessages([]);
      setSessionMessagesLoading(false);
      setSourceText('');
      setTranslatedText('');
      setTranslationResult(null);
      setTranslationError('');
      await loadSessions();
    } catch (error) {
      showNotice(error.message, 'error');
    }
  }

  async function renameSession(event, session) {
    event.preventDefault();
    const title = sessionTitleInput.trim();
    if (!title) {
      showNotice('Enter a name for this chat.', 'error');
      return;
    }
    if (savingSessionId !== null) return;

    setSavingSessionId(session.id);
    try {
      const updated = await apiRequest(`/api/sessions/${session.id}`, {
        token,
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      setSessions((current) => current.map((item) => (
        item.id === updated.id ? { ...item, title: updated.title } : item
      )));
      setRenamingSessionId(null);
      setSessionTitleInput('');
      showNotice('Chat renamed.', 'success');
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      setSavingSessionId(null);
    }
  }

  async function uploadMedia(type) {
    if (!token) {
      showNotice('Please sign in to use voice and video translation features.');
      return;
    }
    const input = type === 'voice' ? voiceInput.current : videoInput.current;
    const file = input?.files?.[0];
    if (!file) {
      showNotice('Please select a file first.', 'error');
      return;
    }
    const setBusy = type === 'voice' ? setVoiceBusy : setVideoBusy;
    const formData = new FormData();
    formData.append('file', file);
    setBusy(true);
    try {
      const result = await apiRequest(`/api/${type}`, {
        token,
        method: 'POST',
        body: formData,
      });
      showNotice(result.message, 'success');
    } catch (error) {
      showNotice(`Upload failed: ${error.message}`, 'error');
    } finally {
      setBusy(false);
    }
  }

  const sourceName = sourceLang === 'en' ? 'ENGLISH' : 'OBOLO';
  const targetName = targetLang === 'en' ? 'ENGLISH' : 'OBOLO';
  const normalizedSessionSearch = sessionSearchInput.trim().toLowerCase();
  const filteredSessions = sessions.filter((session) => (
    (!normalizedSessionSearch || (session.title || '').toLowerCase().includes(normalizedSessionSearch))
    && (!sessionDateFilter || getLocalDateKey(session.updated_at || session.created_at) === sessionDateFilter)
  ));

  return (
    <>
      <header>
        <button className="logo home-logo" type="button" aria-label="Go to translator home" onClick={() => navigateTo('translator')}>
          <img src="/static/logo.png" alt="Obolo Logo" className="logo-img" />
          Obolo Translate
        </button>
        <div id="auth-section">
          {token && (
            <button
              className={`sign-in-btn header-nav-btn ${page === 'dashboard' ? 'active' : ''}`}
              type="button"
              onClick={() => navigateTo('dashboard')}
            >
              <i className="fa-solid fa-user" /> Account
            </button>
          )}
          {token
            ? <button className="sign-in-btn" type="button" onClick={logout}>Log Out</button>
            : <button className="sign-in-btn" type="button" onClick={() => setLoginOpen(true)}>Sign In</button>}
        </div>
      </header>

      <div className={`app-container ${page === 'dashboard' ? '' : 'translator-app-container'}`}>
        {page === 'dashboard' && token ? (
          <main className="dashboard-page">
            <Dashboard token={token} account={account} onNotice={showNotice} />
          </main>
        ) : (
          <>
            {token && (
              <aside
                className={`sidebar ${historyCollapsed ? 'collapsed' : ''}`}
                id="sidebar"
                aria-label="Chat history"
              >
                <div className="sidebar-header">
                  <h3><i className="fa-solid fa-clock-rotate-left" /> <span>History</span></h3>
                  <button
                    className="sidebar-toggle"
                    type="button"
                    aria-controls="sidebar"
                    aria-expanded={!historyCollapsed}
                    aria-label={historyCollapsed ? 'Expand chat history' : 'Collapse chat history'}
                    title={historyCollapsed ? 'Expand chat history' : 'Collapse chat history'}
                    onClick={() => {
                      const collapsed = !historyCollapsed;
                      setHistoryCollapsed(collapsed);
                      localStorage.setItem('obolo_history_collapsed', String(collapsed));
                    }}
                  >
                    <i className={`fa-solid ${historyCollapsed ? 'fa-chevron-right' : 'fa-chevron-left'}`} aria-hidden="true" />
                  </button>
                </div>
                  <button className="new-session-btn" type="button" onClick={createSession}>
                    <i className="fa-solid fa-plus" /> New chat
                  </button>
                  <div className="session-filters">
                    <input
                      className="session-search-input"
                      type="search"
                      value={sessionSearchInput}
                      onChange={(event) => setSessionSearchInput(event.target.value)}
                      placeholder="Search chats by name"
                      aria-label="Search chats by name"
                    />
                    <label className="session-date-filter">
                      <span>Last active</span>
                      <input
                        type="date"
                        value={sessionDateFilter}
                        onChange={(event) => setSessionDateFilter(event.target.value)}
                        aria-label="Filter chats by last activity date"
                      />
                    </label>
                    {(sessionSearchInput || sessionDateFilter) && (
                      <button
                        className="session-filter-clear"
                        type="button"
                        onClick={() => {
                          setSessionSearchInput('');
                          setSessionDateFilter('');
                        }}
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                  <div className="session-list">
                    {filteredSessions.map((session) => (
                      <div className={`session-group ${expandedSessionId === session.id ? 'expanded' : ''}`} key={session.id}>
                        <div className="session-row">
                          {renamingSessionId === session.id
                            ? (
                              <form className="session-rename-form" onSubmit={(event) => renameSession(event, session)}>
                                <input
                                  autoFocus
                                  required
                                  maxLength={100}
                                  aria-label={`Rename chat ${session.title}`}
                                  value={sessionTitleInput}
                                  onChange={(event) => setSessionTitleInput(event.target.value)}
                                  disabled={savingSessionId === session.id}
                                />
                                <button
                                  className="session-rename-save"
                                  type="submit"
                                  aria-label="Save chat name"
                                  title="Save"
                                  disabled={savingSessionId === session.id}
                                >
                                  {savingSessionId === session.id
                                    ? <i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />
                                    : <i className="fa-solid fa-check" aria-hidden="true" />}
                                </button>
                                <button
                                  className="session-rename-cancel"
                                  type="button"
                                  aria-label="Cancel renaming chat"
                                  title="Cancel"
                                  disabled={savingSessionId === session.id}
                                  onClick={() => {
                                    setRenamingSessionId(null);
                                    setSessionTitleInput('');
                                  }}
                                >
                                  <i className="fa-solid fa-xmark" aria-hidden="true" />
                                </button>
                              </form>
                            )
                            : (
                              <>
                                <button
                                  className={`session-item ${activeSessionId === session.id ? 'active' : ''}`}
                                  type="button"
                                  aria-expanded={expandedSessionId === session.id}
                                  onClick={() => {
                                    if (expandedSessionId === session.id) {
                                      setExpandedSessionId(null);
                                      return;
                                    }
                                    if (activeSessionId === session.id) {
                                      setExpandedSessionId(session.id);
                                      return;
                                    }
                                    setTranslationResult(null);
                                    setTranslatedText('');
                                    setSourceText('');
                                    setTranslationError('');
                                    openSession(session.id);
                                  }}
                                >
                                  <span>{session.title}</span>
                                  <i
                                    className={`fa-solid ${expandedSessionId === session.id ? 'fa-chevron-down' : 'fa-chevron-right'}`}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  className="session-rename-trigger"
                                  type="button"
                                  aria-label={`Rename chat ${session.title}`}
                                  title="Rename chat"
                                  onClick={() => {
                                    setRenamingSessionId(session.id);
                                    setSessionTitleInput(session.title);
                                  }}
                                >
                                  <i className="fa-solid fa-pen" aria-hidden="true" />
                                </button>
                              </>
                            )}
                        </div>
                        {expandedSessionId === session.id && (
                          <div className="session-history">
                            <div className="session-history-heading">
                              <strong>{messages.length} {messages.length === 1 ? 'message' : 'messages'}</strong>
                            </div>
                            <div className="history-list">
                              {sessionMessagesLoading
                                ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" />Loading messages...</p>
                                : messages.length
                                  ? messages.map((message) => (
                                    <div className="history-item" key={message.id}>
                                      <time className="history-timestamp" dateTime={message.timestamp || undefined}>
                                        {formatChatTimestamp(message.timestamp)}
                                      </time>
                                      <div className="source">{message.source_text}</div>
                                      <div className="translated">{message.translated_text}</div>
                                    </div>
                                  ))
                                  : <p className="session-empty">No messages in this chat yet.</p>}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                    {sessionsLoading
                      ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading chats...</p>
                      : !sessions.length
                        ? <p className="session-empty">No chat sessions yet.</p>
                        : !filteredSessions.length && <p className="session-empty">No chats match these filters.</p>}
                  </div>
              </aside>
            )}

            <main className="translator-main">
              <div className="hero-text">
                <h1>Translate Between <br /><span className="highlight">Obolo &amp; English</span></h1>
                <p>Experience seamless, culturally accurate translations in seconds.</p>
              </div>

              <div className="translator-toolbar">
                <div className="tabs">
                  <button className={`tab-btn ${activeTab === 'text-tab' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('text-tab')}>
                    <i className="fa-solid fa-keyboard" /> Text
                  </button>
                  <button className={`tab-btn ${activeTab === 'voice-tab' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('voice-tab')}>
                    <i className="fa-solid fa-microphone" /> Voice <i className="fa-solid fa-lock tab-lock" />
                  </button>
                  <button className={`tab-btn ${activeTab === 'video-tab' ? 'active' : ''}`} type="button" onClick={() => setActiveTab('video-tab')}>
                    <i className="fa-solid fa-video" /> Video <i className="fa-solid fa-lock tab-lock" />
                  </button>
                </div>
              </div>

              <div className="translation-card">
                <section id="text-tab" className={`tab-content ${activeTab === 'text-tab' ? 'active' : ''}`}>
                  <form onSubmit={translate}>
                    <div className="controls">
                      <select className="lang-select" aria-label="Source language" value={sourceLang} onChange={(event) => {
                        const language = event.target.value;
                        setSourceLang(language);
                        setTargetLang(language === 'en' ? 'obolo' : 'en');
                        setTranslatedText('');
                        setTranslationResult(null);
                      }}>
                        <option value="en">English</option>
                        <option value="obolo">Obolo</option>
                      </select>
                      <button className="swap-btn" type="button" aria-label="Swap languages" onClick={swapLanguages}>
                        <i className="fa-solid fa-arrow-right-arrow-left" />
                      </button>
                      <select className="lang-select" aria-label="Target language" value={targetLang} onChange={(event) => {
                        const language = event.target.value;
                        setTargetLang(language);
                        setSourceLang(language === 'en' ? 'obolo' : 'en');
                        setTranslatedText('');
                        setTranslationResult(null);
                      }}>
                        <option value="obolo">Obolo</option>
                        <option value="en">English</option>
                      </select>
                    </div>
                    <div className="text-areas">
                      <div className="input-group">
                        <label htmlFor="source-text">FROM: {sourceName}</label>
                        <textarea
                          id="source-text"
                          value={sourceText}
                          onChange={(event) => {
                            setSourceText(event.target.value);
                            setTranslatedText('');
                            setTranslationResult(null);
                          }}
                          placeholder="Type something to translate..."
                          maxLength={300}
                        />
                        <span className="char-count">{sourceText.length} / 300</span>
                      </div>
                      <div className="input-group">
                        <label htmlFor="target-text">TO: {targetName}</label>
                        <textarea id="target-text" value={translatedText} placeholder="Translation will appear here..." readOnly />
                      </div>
                    </div>
                    <button className="action-btn" type="submit" disabled={translating} aria-busy={translating}>
                      {translating
                        ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Translating...</>
                        : <>Translate Now <i className="fa-solid fa-bolt" aria-hidden="true" /></>}
                    </button>
                    {translationResult && (
                      <div className="result-dispute-action">
                        <button
                          className="link-button"
                          type="button"
                          onClick={() => token ? setDisputeOpen(true) : setLoginOpen(true)}
                        >
                          <i className="fa-regular fa-flag" />
                          {token ? 'Dispute this result' : 'Sign in to dispute this result'}
                        </button>
                      </div>
                    )}
                    {translationError && <p className="error-message" role="alert">{translationError}</p>}
                  </form>
                </section>

                <section id="voice-tab" className={`tab-content ${activeTab === 'voice-tab' ? 'active' : ''}`}>
                  <div className="upload-zone">
                    <i className="fa-solid fa-microphone-lines" />
                    <p>Upload an audio file or record your voice.</p>
                    <input ref={voiceInput} type="file" accept="audio/*" aria-label="Audio file" />
                    <button className="action-btn" type="button" disabled={voiceBusy} onClick={() => uploadMedia('voice')}>
                      {voiceBusy ? 'Uploading...' : 'Translate Audio'}
                    </button>
                  </div>
                </section>

                <section id="video-tab" className={`tab-content ${activeTab === 'video-tab' ? 'active' : ''}`}>
                  <div className="upload-zone">
                    <i className="fa-solid fa-file-video" />
                    <p>Upload a video to generate translated subtitles.</p>
                    <input ref={videoInput} type="file" accept="video/*" aria-label="Video file" />
                    <button className="action-btn" type="button" disabled={videoBusy} onClick={() => uploadMedia('video')}>
                      {videoBusy ? 'Uploading...' : 'Generate Subtitles'}
                    </button>
                  </div>
                </section>
              </div>
            </main>
          </>
        )}
      </div>

      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title"
        hidden={!loginOpen}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setLoginOpen(false);
            setPasswordVisible(false);
          }
        }}
      >
        <div className="modal-content">
          <button className="close-btn" type="button" aria-label="Close login dialog" onClick={() => {
            setLoginOpen(false);
            setPasswordVisible(false);
          }}>×</button>
          <h2 id="login-modal-title">{registerMode ? 'Create Account' : 'Welcome Back'}</h2>
          <form onSubmit={handleAuthSubmit}>
            <input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Username" />
            <div className="password-input-wrap">
              <input
                required
                minLength={registerMode ? 8 : undefined}
                type={passwordVisible ? 'text' : 'password'}
                autoComplete={registerMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password"
              />
              <button
                className="password-visibility-toggle"
                type="button"
                aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                aria-pressed={passwordVisible}
                title={passwordVisible ? 'Hide password' : 'Show password'}
                onClick={() => setPasswordVisible((visible) => !visible)}
              >
                <i className={`fa-solid ${passwordVisible ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true" />
              </button>
            </div>
            <button className="action-btn" type="submit" disabled={authBusy}>
              {authBusy ? 'Please wait...' : registerMode ? 'Sign Up' : 'Sign In'}
            </button>
          </form>
          <p className="toggle-auth">
            {registerMode ? 'Already have an account? ' : 'Need an account? '}
            <button className="link-button" type="button" onClick={() => {
              setRegisterMode((current) => !current);
              setAuthError('');
              setPasswordVisible(false);
            }}>
              {registerMode ? 'Sign In' : 'Sign Up'}
            </button>
          </p>
          {authError && <p className="error-message" role="alert">{authError}</p>}
        </div>
      </div>

      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="translation-dispute-title"
        hidden={!disputeOpen}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !disputeSubmitting) setDisputeOpen(false);
        }}
      >
        <div className="modal-content translation-dispute-modal">
          <button
            className="close-btn"
            type="button"
            aria-label="Close dispute dialog"
            disabled={disputeSubmitting}
            onClick={() => setDisputeOpen(false)}
          >×</button>
          <h2 id="translation-dispute-title">Dispute this translation</h2>
          {translationResult && (
            <div className="disputed-result">
              <p><strong>Original:</strong> {translationResult.sourceText}</p>
              <p><strong>Result:</strong> {translationResult.translatedText}</p>
            </div>
          )}
          <form onSubmit={submitTranslationDispute}>
            <label htmlFor="translation-dispute-reason">What seems incorrect?</label>
            <textarea
              id="translation-dispute-reason"
              required
              maxLength={2000}
              value={disputeReason}
              onChange={(event) => setDisputeReason(event.target.value)}
              placeholder="Explain why this translation may be inaccurate..."
              disabled={disputeSubmitting}
            />
            <button className="action-btn" type="submit" disabled={disputeSubmitting || !translationResult}>
              {disputeSubmitting
                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Sending dispute...</>
                : 'Send to admin'}
            </button>
          </form>
        </div>
      </div>

      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notice-modal-title"
        hidden={!notice}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setNotice(null);
        }}
      >
        <div className="modal-content notice-modal-content">
          <button className="close-btn" type="button" aria-label="Close notification" onClick={() => setNotice(null)}>×</button>
          <div className={`notice-icon ${notice?.type === 'success' ? 'success' : notice?.type === 'error' ? 'error' : ''}`} aria-hidden="true">
            <i className={`fa-solid ${notice?.type === 'success' ? 'fa-circle-check' : notice?.type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-info'}`} />
          </div>
          <h2 id="notice-modal-title">{notice?.type === 'error' ? 'Something went wrong' : notice?.type === 'success' ? 'Success' : 'Notice'}</h2>
          <p>{notice?.message}</p>
          <button className="action-btn" type="button" onClick={() => setNotice(null)}>OK</button>
        </div>
      </div>

    </>
  );
}

export default App;
