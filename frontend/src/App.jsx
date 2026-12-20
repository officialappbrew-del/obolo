import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from './api.js';
import Dashboard from './Dashboard.jsx';

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('obolo_token'));
  const [account, setAccount] = useState(null);
  const [page, setPage] = useState(() => window.location.pathname === '/dashboard' ? 'dashboard' : 'translator');
  const [loginOpen, setLoginOpen] = useState(false);
  const [registerMode, setRegisterMode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [notice, setNotice] = useState(null);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [activeTab, setActiveTab] = useState('text-tab');
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLang, setTargetLang] = useState('obolo');
  const [sourceText, setSourceText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [translationError, setTranslationError] = useState('');
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [historyCollapsed, setHistoryCollapsed] = useState(
    () => localStorage.getItem('obolo_history_collapsed') === 'true',
  );
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [videoBusy, setVideoBusy] = useState(false);
  const voiceInput = useRef(null);
  const videoInput = useRef(null);

  const showNotice = useCallback((message, type = 'info') => {
    setNotice({ message, type });
  }, []);

  async function withLoading(message, action) {
    setLoadingMessage(message);
    try {
      return await action();
    } finally {
      setLoadingMessage('');
    }
  }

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
    try {
      const session = await apiRequest(`/api/sessions/${sessionId}`, { token: currentToken });
      setActiveSessionId(session.id);
      setMessages(session.messages);
      setSessions((current) => [...current].sort((a, b) => {
        if (a.id === session.id) return -1;
        if (b.id === session.id) return 1;
        return 0;
      }));
      await loadSessions(currentToken);
    } catch (error) {
      showNotice(error.message, 'error');
    }
  }

  useEffect(() => {
    if (!token) {
      setAccount(null);
      setSessions([]);
      setMessages([]);
      setActiveSessionId(null);
      if (window.location.pathname === '/dashboard') {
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
      setPage(window.location.pathname === '/dashboard' ? 'dashboard' : 'translator');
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
    setActiveSessionId(null);
    setMessages([]);
    if (page === 'dashboard') navigateTo('translator');
  }

  function navigateTo(targetPage) {
    const path = targetPage === 'dashboard' ? '/dashboard' : '/';
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setPage(targetPage);
  }

  async function translate(event) {
    event.preventDefault();
    if (!sourceText.trim()) {
      setTranslationError('Enter text to translate.');
      return;
    }
    setTranslationError('');
    try {
      await withLoading('Translating...', async () => {
        let sessionId = activeSessionId;
        if (token && !sessionId) {
          const created = await apiRequest('/api/sessions', {
            token,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: sourceText.slice(0, 45) }),
          });
          sessionId = created.id;
          setActiveSessionId(sessionId);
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
        setTranslatedText(result.translation);
        if (result.session_id && token) await openSession(result.session_id);
      });
    } catch (error) {
      setTranslationError(error.message);
    }
  }

  function swapLanguages() {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    setSourceText(translatedText);
    setTranslatedText(sourceText);
  }

  async function createSession() {
    if (!token) return;
    try {
      const session = await apiRequest('/api/sessions', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New translation' }),
      });
      setActiveSessionId(session.id);
      setMessages([]);
      setSourceText('');
      setTranslatedText('');
      setTranslationError('');
      await loadSessions();
    } catch (error) {
      showNotice(error.message, 'error');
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

  return (
    <>
      <header>
        <div className="logo">
          <img src="/static/logo.png" alt="Obolo Logo" className="logo-img" />
          Obolo Translate
        </div>
        <div id="auth-section">
          {token && (
            <button
              className={`sign-in-btn header-nav-btn ${page === 'translator' ? 'active' : ''}`}
              type="button"
              onClick={() => navigateTo('translator')}
            >
              <i className="fa-solid fa-language" /> Translate
            </button>
          )}
          {token && (
            <button
              className={`sign-in-btn header-nav-btn ${page === 'dashboard' ? 'active' : ''}`}
              type="button"
              onClick={() => navigateTo('dashboard')}
            >
              <i className="fa-solid fa-chart-line" /> Dashboard
            </button>
          )}
          {token
            ? <button className="sign-in-btn" type="button" onClick={logout}>Log Out</button>
            : <button className="sign-in-btn" type="button" onClick={() => setLoginOpen(true)}>Sign In</button>}
        </div>
      </header>

      <div className="app-container">
        {page === 'dashboard' && token ? (
          <main className="dashboard-page">
            <Dashboard token={token} account={account} onNotice={showNotice} />
          </main>
        ) : (
          <>
            {token && (
              <>
                <button
                  className="history-toggle"
                  type="button"
                  aria-controls="sidebar"
                  aria-expanded={!historyCollapsed}
                  onClick={() => {
                    setHistoryCollapsed(false);
                    localStorage.setItem('obolo_history_collapsed', 'false');
                  }}
                >
                  <i className="fa-solid fa-clock-rotate-left" /> <span>History</span>
                </button>
                <aside className={`sidebar ${historyCollapsed ? 'collapsed' : ''}`} id="sidebar" aria-label="Chat history">
                  <div className="sidebar-header">
                    <h3><i className="fa-solid fa-clock-rotate-left" /> <span>History</span></h3>
                    <button
                      className="sidebar-toggle"
                      type="button"
                      aria-label={historyCollapsed ? 'Show chat history' : 'Hide chat history'}
                      title={historyCollapsed ? 'Show chat history' : 'Hide chat history'}
                      onClick={() => {
                        const collapsed = !historyCollapsed;
                        setHistoryCollapsed(collapsed);
                        localStorage.setItem('obolo_history_collapsed', String(collapsed));
                      }}
                    >
                      <i className="fa-solid fa-chevron-left" />
                    </button>
                  </div>
                  <button className="new-session-btn" type="button" onClick={createSession}>
                    <i className="fa-solid fa-plus" /> New chat
                  </button>
                  <div className="session-list">
                    {sessions.map((session) => (
                      <button
                        className={`session-item ${activeSessionId === session.id ? 'active' : ''}`}
                        key={session.id}
                        type="button"
                        onClick={() => openSession(session.id)}
                      >
                        <span>{session.title}</span><i className="fa-solid fa-chevron-right" />
                      </button>
                    ))}
                    {sessionsLoading
                      ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading chats...</p>
                      : !sessions.length && <p className="session-empty">No chat sessions yet.</p>}
                  </div>
                  <div className="history-list">
                    {messages.length
                      ? messages.map((message) => (
                        <div className="history-item" key={message.id}>
                          <div className="source">{message.source_text}</div>
                          <div className="translated">{message.translated_text}</div>
                        </div>
                      ))
                      : <p className="session-empty">Select a chat or start a new one.</p>}
                  </div>
                </aside>
              </>
            )}

            <main>
              <div className="hero-text">
                <h1>Translate Between <br /><span className="highlight">Obolo &amp; English</span></h1>
                <p>Experience seamless, culturally accurate translations in seconds.</p>
              </div>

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

              <div className="translation-card">
                <section id="text-tab" className={`tab-content ${activeTab === 'text-tab' ? 'active' : ''}`}>
                  <form onSubmit={translate}>
                    <div className="controls">
                      <select className="lang-select" aria-label="Source language" value={sourceLang} onChange={(event) => setSourceLang(event.target.value)}>
                        <option value="en">English</option>
                        <option value="obolo">Obolo</option>
                      </select>
                      <button className="swap-btn" type="button" aria-label="Swap languages" onClick={swapLanguages}>
                        <i className="fa-solid fa-arrow-right-arrow-left" />
                      </button>
                      <select className="lang-select" aria-label="Target language" value={targetLang} onChange={(event) => setTargetLang(event.target.value)}>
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
                          onChange={(event) => setSourceText(event.target.value)}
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
                    <button className="action-btn" type="submit">
                      Translate Now <i className="fa-solid fa-bolt" />
                    </button>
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

      <div className="loading-overlay" aria-live="polite" aria-busy={Boolean(loadingMessage)} hidden={!loadingMessage}>
        <div className="loader" aria-hidden="true" />
        <p>{loadingMessage}</p>
      </div>
    </>
  );
}

export default App;
