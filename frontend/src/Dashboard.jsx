import { useEffect, useState } from 'react';
import { apiRequest } from './api.js';

const emptyStats = {
  translation_count: 0,
  contribution_counts: {
    total: 0,
    additions: 0,
    disputes: 0,
    meaning_requests: 0,
    pending: 0,
    reviewer_approved: 0,
    approved: 0,
    rejected: 0,
    comments: 0,
  },
  contributions: [],
  translation_disputes: [],
  pagination: { page: 1, page_size: 10, total_items: 0, total_pages: 0 },
};

function MetricCard({ label, value, detail }) {
  return (
    <article className="dashboard-metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  );
}

function Dashboard({ token, account, onNotice }) {
  const isAdmin = Boolean(account?.is_admin || account?.is_super_admin);
  const isSuperAdmin = Boolean(account?.is_super_admin);
  const [accountTab, setAccountTab] = useState('overview');
  const [period, setPeriod] = useState('day');
  const [personal, setPersonal] = useState(emptyStats);
  const [analytics, setAnalytics] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [untranslatedSearches, setUntranslatedSearches] = useState([]);
  const [untranslatedSearchTranslations, setUntranslatedSearchTranslations] = useState({});
  const [translationDisputes, setTranslationDisputes] = useState([]);
  const [disputeResolutionNotes, setDisputeResolutionNotes] = useState({});
  const [resolvingDispute, setResolvingDispute] = useState(null);
  const [users, setUsers] = useState([]);
  const [dictionaryEntries, setDictionaryEntries] = useState([]);
  const [dictionaryPagination, setDictionaryPagination] = useState({ page: 1, page_size: 15, total_items: 0, total_pages: 0 });
  const [dictionarySearchInput, setDictionarySearchInput] = useState('');
  const [dictionarySearch, setDictionarySearch] = useState('');
  const [dictionaryPage, setDictionaryPage] = useState(1);
  const [dictionaryRevision, setDictionaryRevision] = useState(0);
  const [editingDictionaryWord, setEditingDictionaryWord] = useState(null);
  const [dictionaryWordEdit, setDictionaryWordEdit] = useState('');
  const [dictionaryMeaningEdit, setDictionaryMeaningEdit] = useState('');
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [untranslatedSearchesLoading, setUntranslatedSearchesLoading] = useState(false);
  const [addingTranslationFor, setAddingTranslationFor] = useState(null);
  const [translationDisputesLoading, setTranslationDisputesLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [dictionaryEntriesLoading, setDictionaryEntriesLoading] = useState(false);
  const [savingDictionaryWord, setSavingDictionaryWord] = useState(false);
  const [submittingKind, setSubmittingKind] = useState(null);
  const [reviewingAction, setReviewingAction] = useState(null);
  const [contributionPage, setContributionPage] = useState(1);
  const [contributionStatus, setContributionStatus] = useState('all');
  const [contributionType, setContributionType] = useState('all');
  const [contributionSearch, setContributionSearch] = useState('');
  const [contributionSearchInput, setContributionSearchInput] = useState('');
  const [submissionForm, setSubmissionForm] = useState({ word: '', meaning: '', reason: '' });
  const [disputeForm, setDisputeForm] = useState({ word: '', meaning: '', reason: '' });
  const [meaningRequestForm, setMeaningRequestForm] = useState({ word: '', reason: '' });
  const [adminForm, setAdminForm] = useState({ username: '', password: '' });
  const [reviewValues, setReviewValues] = useState({});
  const [commentValues, setCommentValues] = useState({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = new URLSearchParams({
      page: String(contributionPage),
      page_size: '10',
      status: contributionStatus,
      kind: contributionType,
      search: contributionSearch,
    });
    Promise.all([
      apiRequest(`/api/dashboard/me?${query}`, { token }),
      apiRequest('/api/dictionary/suggestions', { token }),
    ])
      .then(([ownStats, allSuggestions]) => {
        if (!active) return;
        setPersonal(ownStats);
        setSuggestions(allSuggestions);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, onNotice, contributionPage, contributionStatus, contributionType, contributionSearch]);

  useEffect(() => {
    if (!isAdmin) {
      setAnalytics(null);
      return undefined;
    }

    let active = true;
    setAnalyticsLoading(true);
    apiRequest(`/api/dashboard/analytics?period=${period}`, { token })
      .then((data) => {
        if (active) setAnalytics(data);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setAnalyticsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, isAdmin, period, onNotice]);

  useEffect(() => {
    if (!isAdmin) {
      setUntranslatedSearches([]);
      return undefined;
    }

    let active = true;
    setUntranslatedSearchesLoading(true);
    apiRequest('/api/admin/untranslated-searches', { token })
      .then((data) => {
        if (active) setUntranslatedSearches(data);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setUntranslatedSearchesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, isAdmin, onNotice]);

  useEffect(() => {
    if (!isAdmin) {
      setTranslationDisputes([]);
      return undefined;
    }

    let active = true;
    setTranslationDisputesLoading(true);
    apiRequest('/api/admin/translation-disputes', { token })
      .then((data) => {
        if (active) setTranslationDisputes(data);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setTranslationDisputesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, isAdmin, onNotice]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setUsers([]);
      return undefined;
    }

    let active = true;
    setUsersLoading(true);
    apiRequest('/api/super-admin/users', { token })
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, isSuperAdmin, onNotice]);

  useEffect(() => {
    if (!isSuperAdmin || accountTab !== 'dictionary') {
      return undefined;
    }

    let active = true;
    setDictionaryEntriesLoading(true);
    const query = new URLSearchParams({
      search: dictionarySearch,
      page: String(dictionaryPage),
      page_size: '15',
    });
    apiRequest(`/api/admin/dictionary/entries?${query}`, { token })
      .then((data) => {
        if (!active) return;
        setDictionaryEntries(data.entries);
        setDictionaryPagination(data.pagination);
      })
      .catch((error) => {
        if (active) onNotice(error.message, 'error');
      })
      .finally(() => {
        if (active) setDictionaryEntriesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token, isSuperAdmin, accountTab, dictionarySearch, dictionaryPage, dictionaryRevision, onNotice]);

  function setFormValue(setter, key, value) {
    setter((current) => ({ ...current, [key]: value }));
  }

  async function refreshPersonal() {
    const query = new URLSearchParams({
      page: String(contributionPage),
      page_size: '10',
      status: contributionStatus,
      kind: contributionType,
      search: contributionSearch,
    });
    const [ownStats, allSuggestions] = await Promise.all([
      apiRequest(`/api/dashboard/me?${query}`, { token }),
      apiRequest('/api/dictionary/suggestions', { token }),
    ]);
    setPersonal(ownStats);
    setSuggestions(allSuggestions);
  }

  async function submitMeaningRequest(event) {
    event.preventDefault();
    if (submittingKind) return;
    setSubmittingKind('meaning_request');
    try {
      await apiRequest('/api/dictionary/requests', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          english_word: meaningRequestForm.word,
          reason: meaningRequestForm.reason,
        }),
      });
      setMeaningRequestForm({ word: '', reason: '' });
      await refreshPersonal();
      onNotice('Meaning request submitted. You can track its status below.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setSubmittingKind(null);
    }
  }

  async function submitWord(event, isDispute) {
    event.preventDefault();
    if (submittingKind) return;
    const form = isDispute ? disputeForm : submissionForm;
    const payload = isDispute
      ? { english_word: form.word, suggested_meaning: form.meaning, reason: form.reason }
      : { english_word: form.word, obolo_meaning: form.meaning, reason: form.reason };

    setSubmittingKind(isDispute ? 'dispute' : 'addition');
    try {
      await apiRequest(isDispute ? '/api/dictionary/disputes' : '/api/dictionary/suggestions', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (isDispute) setDisputeForm({ word: '', meaning: '', reason: '' });
      else setSubmissionForm({ word: '', meaning: '', reason: '' });
      await refreshPersonal();
      onNotice('Submitted successfully. You can track its status below.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setSubmittingKind(null);
    }
  }

  async function reviewSuggestion(item, status) {
    if (reviewingAction) return;
    const actionKey = `${item.id}:${status}`;
    const values = reviewValues[item.id] || {};
    setReviewingAction(actionKey);
    try {
      await apiRequest(`/api/admin/dictionary/suggestions/${item.id}/review`, {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          corrected_meaning: status === 'approved' ? values.meaning || item.obolo_meaning : null,
          admin_note: values.note || null,
        }),
      });
      await refreshPersonal();
      onNotice(`Submission ${status.replace('_', ' ')}.`, 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setReviewingAction(null);
    }
  }

  async function addComment(itemId) {
    const comment = (commentValues[itemId] || '').trim();
    if (!comment) {
      onNotice('Enter a comment first.', 'error');
      return;
    }
    try {
      await apiRequest(`/api/dictionary/suggestions/${itemId}/comments`, {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment }),
      });
      setCommentValues((current) => ({ ...current, [itemId]: '' }));
      await refreshPersonal();
      onNotice('Comment added.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    }
  }

  async function addTranslationForSearch(item) {
    if (addingTranslationFor) return;
    const translation = (untranslatedSearchTranslations[item.id] || '').trim();
    if (!translation) {
      onNotice('Enter the translation before adding this word.', 'error');
      return;
    }

    setAddingTranslationFor(item.id);
    try {
      const result = await apiRequest(`/api/admin/untranslated-searches/${item.id}/add`, {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ translation }),
      });
      setUntranslatedSearches(await apiRequest('/api/admin/untranslated-searches', { token }));
      setUntranslatedSearchTranslations((current) => ({ ...current, [item.id]: '' }));
      onNotice(result.message, 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setAddingTranslationFor(null);
    }
  }

  async function reviewTranslationDispute(item, status) {
    if (resolvingDispute) return;
    const adminNote = (disputeResolutionNotes[item.id] ?? item.admin_note ?? '').trim();
    if (status !== 'pending' && !adminNote) {
      onNotice('Add a note before resolving or dismissing this report.', 'error');
      return;
    }

    const action = `${item.id}:${status}`;
    setResolvingDispute(action);
    try {
      const updated = await apiRequest(`/api/admin/translation-disputes/${item.id}`, {
        token,
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, admin_note: adminNote }),
      });
      setTranslationDisputes((current) => current.map((dispute) => (
        dispute.id === item.id
          ? { ...dispute, status: updated.status, admin_note: updated.admin_note }
          : dispute
      )));
      setDisputeResolutionNotes((current) => ({
        ...current,
        [item.id]: updated.admin_note || '',
      }));
      onNotice(updated.message, 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setResolvingDispute(null);
    }
  }

  async function createAdmin(event) {
    event.preventDefault();
    try {
      await apiRequest('/api/super-admin/users', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adminForm),
      });
      setAdminForm({ username: '', password: '' });
      setUsers(await apiRequest('/api/super-admin/users', { token }));
      onNotice('Administrator account created.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    }
  }

  async function toggleAdmin(user) {
    try {
      await apiRequest('/api/super-admin/users/role', {
        token,
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.username, is_admin: !user.is_admin }),
      });
      setUsers(await apiRequest('/api/super-admin/users', { token }));
      onNotice(user.is_admin ? 'Administrator access removed.' : 'Administrator access granted.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    }
  }

  async function saveDictionaryMeaning(item) {
    if (savingDictionaryWord) return;
    const word = dictionaryWordEdit.trim();
    const meaning = dictionaryMeaningEdit.trim();
    if (!word || !meaning) {
      onNotice('Enter both the English word and its Obolo meaning.', 'error');
      return;
    }
    setSavingDictionaryWord(true);
    try {
      const savedEntry = await apiRequest('/api/admin/dictionary/entries', {
        token,
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          original_english_word: item.english_word,
          english_word: word,
          obolo_meaning: meaning,
        }),
      });
      setEditingDictionaryWord(null);
      setDictionaryWordEdit('');
      setDictionaryMeaningEdit('');
      setDictionaryEntries((current) => current
        .filter((entry) => (
          entry.english_word === item.english_word
          || entry.english_word !== savedEntry.english_word
        ))
        .map((entry) => (
          entry.english_word === item.english_word
            ? {
              ...entry,
              english_word: savedEntry.english_word,
              obolo_meaning: meaning,
              source: 'approved',
            }
            : entry
        )));
      setDictionaryRevision((revision) => revision + 1);
      onNotice('Dictionary entry updated.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setSavingDictionaryWord(false);
    }
  }

  const reviewQueue = suggestions.filter((item) => (
    isSuperAdmin
      ? ['pending', 'reviewer_approved'].includes(item.status)
      : item.status === 'pending'
  ));
  const maxTranslations = Math.max(
    1,
    ...(analytics?.timeline || []).map((item) => item.translations),
  );
  const counts = personal.contribution_counts;
  const accountTabs = [
    { id: 'overview', label: 'Overview', icon: 'fa-house' },
    { id: 'contributions', label: 'Contributions', icon: 'fa-book-open' },
    ...(isAdmin ? [{ id: 'review', label: 'Review queue', icon: 'fa-clipboard-check' }] : []),
    ...(isSuperAdmin ? [
      { id: 'dictionary', label: 'Dictionary', icon: 'fa-book' },
      { id: 'users', label: 'Users & roles', icon: 'fa-users' },
    ] : []),
  ];

  if (!account) {
    return <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading your account...</p>;
  }

  return (
    <div className="dashboard">
      <div className="dashboard-title">
        <div>
          <h1>Account</h1>
          <p>Welcome, {account.username}. Review your contributions and activity.</p>
        </div>
      </div>

      <nav className="account-tabs" aria-label="Account sections" role="tablist">
        {accountTabs.map((tab) => (
          <button
            className={`account-tab ${accountTab === tab.id ? 'active' : ''}`}
            type="button"
            role="tab"
            aria-selected={accountTab === tab.id}
            key={tab.id}
            onClick={() => setAccountTab(tab.id)}
          >
            <i className={`fa-solid ${tab.icon}`} aria-hidden="true" />
            {tab.label}
          </button>
        ))}
      </nav>

      {accountTab === 'overview' && (
      <>
      <section className="dashboard-section">
        <h2>Your contribution summary</h2>
        <div className="dashboard-metrics">
          <MetricCard label="Word contributions" value={counts.total} detail={`${counts.additions} additions · ${counts.disputes} disputes · ${counts.meaning_requests} meaning requests`} />
          <MetricCard label="Approved" value={counts.approved} detail={`${counts.pending} awaiting review`} />
          <MetricCard label="Community comments" value={counts.comments} />
          <MetricCard label="Your translations" value={personal.translation_count} />
        </div>
      </section>

      {isAdmin && (
        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <h2>Global translation analytics</h2>
              <p>Usage data is based on signed-in translations saved to history.</p>
            </div>
            <label className="dashboard-period">
              <span>Group by</span>
              <select value={period} onChange={(event) => setPeriod(event.target.value)}>
                <option value="day">Day</option>
                <option value="week">Week</option>
                <option value="month">Month</option>
                <option value="year">Year</option>
              </select>
            </label>
          </div>
          <div className="dashboard-metrics">
            <MetricCard label="All-time translations" value={analytics?.total_translations ?? '—'} />
            <MetricCard label="Translations in period" value={analytics?.period_translations ?? '—'} />
            <MetricCard label="Live dictionary words" value={analytics?.dictionary_word_count ?? '—'} />
            <MetricCard label="Dictionary submissions" value={analytics?.dictionary_submissions ?? '—'} />
            <MetricCard label="Contributors" value={analytics?.contributors ?? '—'} />
          </div>
          {analyticsLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading analytics...</p>
            : (
              <div className="dashboard-analytics-grid">
                <div className="analytics-panel">
                  <h3>Translations by {period}</h3>
                  <div className={`analytics-chart ${period}-chart`}>
                    {(analytics?.timeline || []).map((item) => (
                      <div className="chart-column" key={item.label} title={`${item.label}: ${item.translations} translations`}>
                        <span className="chart-value">{item.translations || ''}</span>
                        <div
                          className="chart-bar"
                          style={{ height: `${Math.max(3, (item.translations / maxTranslations) * 100)}%` }}
                        />
                        <small>{item.label}</small>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="analytics-panel">
                  <h3>Most translated words</h3>
                  {analytics?.popular_words?.length
                    ? (
                      <ol className="popular-word-list">
                        {analytics.popular_words.map((item) => (
                          <li key={item.word}>
                            <span>{item.word}</span><strong>{item.count}</strong>
                          </li>
                        ))}
                      </ol>
                    )
                    : <p>No saved translation terms for this period yet.</p>}
                </div>
              </div>
            )}
        </section>
      )}
      </>
      )}

      {accountTab === 'contributions' && (
      <>
      <section className="dashboard-section">
        <h2>Contribute to the dictionary</h2>
        <div className="community-grid">
          <form className="community-panel" onSubmit={(event) => submitWord(event, false)}>
            <h3>Add a word</h3>
            <input required value={submissionForm.word} onChange={(event) => setFormValue(setSubmissionForm, 'word', event.target.value)} placeholder="English word or phrase" />
            <input required value={submissionForm.meaning} onChange={(event) => setFormValue(setSubmissionForm, 'meaning', event.target.value)} placeholder="Obolo meaning" />
            <textarea value={submissionForm.reason} onChange={(event) => setFormValue(setSubmissionForm, 'reason', event.target.value)} placeholder="Reason or source (optional)" />
            <button className="action-btn" type="submit" disabled={Boolean(submittingKind)}>
              {submittingKind === 'addition'
                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting...</>
                : 'Submit for review'}
            </button>
          </form>
          <form className="community-panel" onSubmit={(event) => submitWord(event, true)}>
            <h3>Dispute a meaning</h3>
            <input required value={disputeForm.word} onChange={(event) => setFormValue(setDisputeForm, 'word', event.target.value)} placeholder="English word or phrase" />
            <input required value={disputeForm.meaning} onChange={(event) => setFormValue(setDisputeForm, 'meaning', event.target.value)} placeholder="Correct Obolo meaning" />
            <textarea required value={disputeForm.reason} onChange={(event) => setFormValue(setDisputeForm, 'reason', event.target.value)} placeholder="Explain why the current meaning is incorrect" />
            <button className="action-btn" type="submit" disabled={Boolean(submittingKind)}>
              {submittingKind === 'dispute'
                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting dispute...</>
                : 'Submit dispute'}
            </button>
          </form>
          <form className="community-panel meaning-request-panel" onSubmit={submitMeaningRequest}>
            <h3>Request a meaning</h3>
            <p>If a word is missing from the dictionary, request that the community add its meaning.</p>
            <input required value={meaningRequestForm.word} onChange={(event) => setFormValue(setMeaningRequestForm, 'word', event.target.value)} placeholder="English word or phrase" />
            <textarea value={meaningRequestForm.reason} onChange={(event) => setFormValue(setMeaningRequestForm, 'reason', event.target.value)} placeholder="Context or notes (optional)" />
            <button className="action-btn" type="submit" disabled={Boolean(submittingKind)}>
                {submittingKind === 'meaning_request'
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting request...</>
                  : 'Request meaning'}
            </button>
          </form>
        </div>
      </section>

      <section className="dashboard-section">
        <h2>Your translation reports</h2>
        {personal.translation_disputes?.length
          ? (
            <div className="user-dispute-list">
              {personal.translation_disputes.map((item) => (
                <article className="user-dispute-row" key={item.id}>
                  <div className="suggestion-meta">
                    <span>{item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}</span>
                    <span className={`status-badge ${item.status}`}>
                      {item.status === 'pending' ? 'Pending review' : item.status === 'resolved' ? 'Resolved' : 'Dismissed'}
                    </span>
                  </div>
                  <p><strong>{item.source_text}</strong> → {item.translated_text}</p>
                  <p><strong>Your reason:</strong> {item.reason}</p>
                  {item.admin_note && <p><strong>Admin response:</strong> {item.admin_note}</p>}
                </article>
              ))}
            </div>
          )
          : <p>You haven't reported a translation yet.</p>}
      </section>

      <section className="dashboard-section">
        <h2>Your word contributions</h2>
        <form
          className="contribution-filters"
          onSubmit={(event) => {
            event.preventDefault();
            setContributionPage(1);
            setContributionSearch(contributionSearchInput.trim());
          }}
        >
          <label>
            <span>Status</span>
            <select
                value={contributionStatus}
                onChange={(event) => {
                  setContributionPage(1);
                  setContributionStatus(event.target.value);
                }}
            >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="reviewer_approved">Reviewer approved</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
            </select>
          </label>
          <label>
            <span>Type</span>
            <select
                value={contributionType}
                onChange={(event) => {
                  setContributionPage(1);
                  setContributionType(event.target.value);
                }}
            >
                <option value="all">All types</option>
                <option value="addition">Word additions</option>
                <option value="dispute">Disputes</option>
                <option value="meaning_request">Meaning requests</option>
            </select>
          </label>
          <label className="contribution-search">
            <span>Search</span>
            <input
                value={contributionSearchInput}
                onChange={(event) => setContributionSearchInput(event.target.value)}
                placeholder="Word or meaning"
            />
          </label>
          <button className="action-btn" type="submit">Search</button>
          {(contributionStatus !== 'all' || contributionType !== 'all' || contributionSearch || contributionSearchInput) && (
            <button
                className="clear-filters-btn"
                type="button"
                onClick={() => {
                  setContributionPage(1);
                  setContributionStatus('all');
                  setContributionType('all');
                  setContributionSearch('');
                  setContributionSearchInput('');
                }}
            >
                Clear filters
            </button>
          )}
        </form>
        {loading
          ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading your contributions...</p>
          : personal.contributions.length
            ? personal.contributions.map((item) => (
              <article className="suggestion-card" key={item.id}>
                <div className="suggestion-meta">
                    <span>{item.suggestion_type.replace('_', ' ')} · {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}</span>
                  <span className={`status-badge ${item.status}`}>{item.status.replace('_', ' ')}</span>
                </div>
                  <strong>{item.english_word}</strong> → {item.obolo_meaning || (item.suggestion_type === 'meaning_request' ? 'Meaning requested' : '')}
                {item.reason && <p>{item.reason}</p>}
                {item.admin_note && <p><strong>Admin note:</strong> {item.admin_note}</p>}
              </article>
            ))
            : <p>{contributionSearch || contributionStatus !== 'all' || contributionType !== 'all'
                ? 'No contributions match these filters.'
                : 'You have not submitted any words, disputes, or meaning requests yet.'}</p>}
        {!loading && personal.pagination.total_pages > 1 && (
          <div className="contribution-pagination">
            <span>
                Showing {(personal.pagination.page - 1) * personal.pagination.page_size + 1}–{Math.min(personal.pagination.page * personal.pagination.page_size, personal.pagination.total_items)} of {personal.pagination.total_items}
            </span>
            <div>
                <button
                  type="button"
                  className="clear-filters-btn"
                  disabled={contributionPage <= 1}
                  onClick={() => setContributionPage((current) => current - 1)}
                >
                  Previous
                </button>
                <span>Page {personal.pagination.page} of {personal.pagination.total_pages}</span>
                <button
                  type="button"
                  className="clear-filters-btn"
                  disabled={contributionPage >= personal.pagination.total_pages}
                  onClick={() => setContributionPage((current) => current + 1)}
                >
                  Next
                </button>
            </div>
          </div>
        )}
      </section>
      </>
      )}

      {isAdmin && accountTab === 'review' && (
        <section className="dashboard-section">
          <h2>Moderation queue</h2>
          {loading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading submissions...</p>
            : reviewQueue.length
              ? reviewQueue.map((item) => {
                const values = reviewValues[item.id] || {};
                return (
                  <article className="suggestion-card moderation-card" key={item.id}>
                    <div className="suggestion-meta">
                      <span>{item.submitted_by} · {item.suggestion_type}</span>
                      <span className={`status-badge ${item.status}`}>{item.status.replace('_', ' ')}</span>
                    </div>
                    <strong>{item.english_word}</strong> → {item.obolo_meaning || (item.suggestion_type === 'meaning_request' ? 'Meaning requested' : '')}
                    {item.reason && <p>{item.reason}</p>}
                    {(item.comments || []).map((comment) => (
                      <div className="comment-row" key={comment.id}>
                        <strong>{comment.username}:</strong> {comment.comment}
                      </div>
                    ))}
                    <div className="review-actions dashboard-review-actions">
                      <input
                        aria-label={`Corrected meaning for ${item.english_word}`}
                        value={values.meaning ?? item.obolo_meaning}
                        onChange={(event) => setReviewValues((current) => ({
                          ...current,
                          [item.id]: { ...values, meaning: event.target.value },
                        }))}
                        placeholder="Corrected meaning"
                      />
                      <input
                        aria-label={`Admin note for ${item.english_word}`}
                        value={values.note || ''}
                        onChange={(event) => setReviewValues((current) => ({
                          ...current,
                          [item.id]: { ...values, note: event.target.value },
                        }))}
                        placeholder="Admin note"
                      />
                      {isSuperAdmin
                        ? (
                          <button
                            className="approve-btn"
                            type="button"
                            disabled={Boolean(reviewingAction)}
                            onClick={() => reviewSuggestion(item, 'approved')}
                          >
                            {reviewingAction === `${item.id}:approved`
                              ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Approving...</>
                              : 'Final approve'}
                          </button>
                        )
                        : (
                          <button
                            className="approve-btn"
                            type="button"
                            disabled={Boolean(reviewingAction)}
                            onClick={() => reviewSuggestion(item, 'reviewer_approved')}
                          >
                            {reviewingAction === `${item.id}:reviewer_approved`
                              ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Sending...</>
                              : 'Send for final approval'}
                          </button>
                        )}
                      {item.status !== 'rejected'
                        ? (
                          <button
                            className="reject-btn"
                            type="button"
                            disabled={Boolean(reviewingAction)}
                            onClick={() => reviewSuggestion(item, 'rejected')}
                          >
                            {reviewingAction === `${item.id}:rejected`
                              ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Rejecting...</>
                              : 'Reject'}
                          </button>
                        )
                        : null}
                    </div>
                  </article>
                );
              })
              : <p>No submissions are waiting for review.</p>}
        </section>
      )}

      {isAdmin && accountTab === 'review' && (
        <section className="dashboard-section">
          <h2>Translation result disputes</h2>
          <p>Reports submitted by users about translations that may be inaccurate.</p>
          {translationDisputesLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading translation disputes...</p>
            : translationDisputes.length
              ? translationDisputes.map((item) => (
                <article className="suggestion-card" key={item.id}>
                  <div className="suggestion-meta">
                    <span>{item.username} · {item.created_at ? new Date(item.created_at).toLocaleDateString() : ''}</span>
                    <span className={`status-badge ${item.status}`}>
                      {item.status === 'pending' ? 'Pending' : item.status === 'resolved' ? 'Resolved' : 'Dismissed'}
                    </span>
                  </div>
                  <p><strong>Original ({item.source_lang}):</strong> {item.source_text}</p>
                  <p><strong>Translation ({item.target_lang}):</strong> {item.translated_text}</p>
                  <p><strong>Reason:</strong> {item.reason}</p>
                  <div className="dispute-review-actions">
                    <label>
                      Resolution note (visible to the user)
                      <textarea
                        rows="2"
                        maxLength={2000}
                        value={disputeResolutionNotes[item.id] ?? item.admin_note ?? ''}
                        onChange={(event) => setDisputeResolutionNotes((current) => ({
                          ...current,
                          [item.id]: event.target.value,
                        }))}
                        placeholder="Explain what was reviewed or changed"
                      />
                    </label>
                    <div className="dispute-review-buttons">
                      {item.status === 'pending'
                        ? (
                          <>
                            <button
                              className="approve-btn"
                              type="button"
                              disabled={Boolean(resolvingDispute)}
                              onClick={() => reviewTranslationDispute(item, 'resolved')}
                            >
                              {resolvingDispute === `${item.id}:resolved`
                                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Resolving...</>
                                : 'Mark resolved'}
                            </button>
                            <button
                              className="reject-btn"
                              type="button"
                              disabled={Boolean(resolvingDispute)}
                              onClick={() => reviewTranslationDispute(item, 'dismissed')}
                            >
                              {resolvingDispute === `${item.id}:dismissed`
                                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Dismissing...</>
                                : 'Dismiss'}
                            </button>
                          </>
                        )
                        : (
                          <>
                            <button
                              className="approve-btn"
                              type="button"
                              disabled={Boolean(resolvingDispute)}
                              onClick={() => reviewTranslationDispute(item, item.status)}
                            >
                              {resolvingDispute === `${item.id}:${item.status}`
                                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Saving...</>
                                : 'Update outcome'}
                            </button>
                            <button
                              className="clear-filters-btn"
                              type="button"
                              disabled={Boolean(resolvingDispute)}
                              onClick={() => reviewTranslationDispute(item, 'pending')}
                            >
                              {resolvingDispute === `${item.id}:pending`
                                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Reopening...</>
                                : 'Reopen'}
                            </button>
                          </>
                        )}
                    </div>
                  </div>
                </article>
              ))
              : <p>No translation disputes have been submitted.</p>}
        </section>
      )}

      {isAdmin && accountTab === 'review' && (
        <section className="dashboard-section unavailable-words-section">
          <div className="dashboard-section-heading unavailable-words-heading">
            <div>
              <h2>Words users couldn't find</h2>
              <p>Most-searched missing words, ready for review.</p>
            </div>
            <span className="queue-count">{untranslatedSearches.length} in queue</span>
          </div>
          {untranslatedSearchesLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading unavailable searches...</p>
            : untranslatedSearches.length
              ? (
                <div className="untranslated-search-list">
                  {untranslatedSearches.map((item) => (
                    <article className="untranslated-search-card" key={item.id}>
                      <div className="untranslated-search-info">
                        <div className="untranslated-search-topline">
                          <strong>{item.searched_text}</strong>
                          <span className={`status-badge ${item.status}`}>
                            {item.status === 'reviewer_approved' ? 'Awaiting approval' : 'Pending'}
                          </span>
                        </div>
                        <small>
                          {item.source_lang.toUpperCase()} → {item.target_lang.toUpperCase()}
                          {' · '}{item.search_count} searches
                          {' · '}{new Date(item.last_searched_at).toLocaleDateString()}
                        </small>
                      </div>
                      {item.status === 'pending' && (
                        <form
                          className="untranslated-search-action"
                          onSubmit={(event) => {
                            event.preventDefault();
                            addTranslationForSearch(item);
                          }}
                        >
                          <label>
                            Translation in {item.target_lang === 'en' ? 'English' : 'Obolo'}
                            <input
                              required
                              maxLength={300}
                              value={untranslatedSearchTranslations[item.id] || ''}
                              onChange={(event) => setUntranslatedSearchTranslations((current) => ({
                                ...current,
                                [item.id]: event.target.value,
                              }))}
                              placeholder="Enter translation"
                            />
                          </label>
                          <button className="approve-btn" type="submit" disabled={Boolean(addingTranslationFor)}>
                            {addingTranslationFor === item.id
                              ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Adding...</>
                              : isSuperAdmin ? 'Add' : 'Submit'}
                          </button>
                        </form>
                      )}
                    </article>
                  ))}
                </div>
              )
              : <p>No unavailable word searches have been recorded.</p>}
        </section>
      )}

      {isSuperAdmin && accountTab === 'dictionary' && (
        <section className="dashboard-section">
          <div className="dashboard-section-heading">
            <div>
              <h2>Manage dictionary entries</h2>
              <p>Correct word spellings and meanings for approved and built-in entries.</p>
            </div>
          </div>
          <form
            className="dictionary-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              setDictionaryPage(1);
              setDictionarySearch(dictionarySearchInput.trim());
            }}
          >
            <input
              value={dictionarySearchInput}
              onChange={(event) => setDictionarySearchInput(event.target.value)}
              placeholder="Search words or meanings"
              aria-label="Search dictionary entries"
            />
            <button className="approve-btn" type="submit">Search</button>
            {(dictionarySearch || dictionarySearchInput) && (
              <button
                className="clear-filters-btn"
                type="button"
                onClick={() => {
                  setDictionaryPage(1);
                  setDictionarySearch('');
                  setDictionarySearchInput('');
                }}
              >
                Clear
              </button>
            )}
          </form>
          {dictionaryEntriesLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading dictionary entries...</p>
            : dictionaryEntries.length
              ? (
                <div className="dictionary-entry-list">
                  {dictionaryEntries.map((item) => (
                    <article className="dictionary-entry-row" key={item.english_word}>
                      <div className="dictionary-entry-word">
                        <strong>{item.english_word}</strong>
                        <span className={`dictionary-source-badge ${item.source}`}>
                          {item.source === 'approved' ? 'Approved entry' : 'Built-in entry'}
                        </span>
                      </div>
                      {editingDictionaryWord === item.english_word
                        ? (
                          <form
                            className="dictionary-entry-edit"
                            onSubmit={(event) => {
                              event.preventDefault();
                              saveDictionaryMeaning(item);
                            }}
                          >
                            <input
                              required
                              maxLength={300}
                              aria-label="English word"
                              placeholder="English word"
                              value={dictionaryWordEdit}
                              onChange={(event) => setDictionaryWordEdit(event.target.value)}
                            />
                            <input
                              required
                              maxLength={300}
                              aria-label={`Obolo meaning for ${item.english_word}`}
                              placeholder="Obolo meaning"
                              value={dictionaryMeaningEdit}
                              onChange={(event) => setDictionaryMeaningEdit(event.target.value)}
                            />
                            <button className="approve-btn" type="submit" disabled={savingDictionaryWord}>
                              {savingDictionaryWord
                                ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Saving...</>
                                : 'Save entry'}
                            </button>
                            <button
                              className="clear-filters-btn"
                              type="button"
                              disabled={savingDictionaryWord}
                              onClick={() => {
                                setEditingDictionaryWord(null);
                                setDictionaryWordEdit('');
                                setDictionaryMeaningEdit('');
                              }}
                            >
                              Cancel
                            </button>
                          </form>
                        )
                        : (
                          <div className="dictionary-entry-value">
                            <span>{item.obolo_meaning}</span>
                            <button
                              className="clear-filters-btn"
                              type="button"
                              onClick={() => {
                                setEditingDictionaryWord(item.english_word);
                                setDictionaryWordEdit(item.english_word);
                                setDictionaryMeaningEdit(item.obolo_meaning);
                              }}
                            >
                              <i className="fa-solid fa-pen" aria-hidden="true" /> Edit word & meaning
                            </button>
                          </div>
                        )}
                    </article>
                  ))}
                </div>
              )
              : <p>No dictionary entries match your search.</p>}
          {!dictionaryEntriesLoading && dictionaryPagination.total_pages > 1 && (
            <div className="contribution-pagination">
              <span>{dictionaryPagination.total_items} entries</span>
              <div>
                <button
                  type="button"
                  className="clear-filters-btn"
                  disabled={dictionaryPage <= 1}
                  onClick={() => setDictionaryPage((current) => current - 1)}
                >
                  Previous
                </button>
                <span>Page {dictionaryPagination.page} of {dictionaryPagination.total_pages}</span>
                <button
                  type="button"
                  className="clear-filters-btn"
                  disabled={dictionaryPage >= dictionaryPagination.total_pages}
                  onClick={() => setDictionaryPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {isSuperAdmin && accountTab === 'users' && (
        <section className="dashboard-section">
          <h2>Manage administrators</h2>
          <form className="super-admin-create" onSubmit={createAdmin}>
            <input required minLength={3} value={adminForm.username} onChange={(event) => setFormValue(setAdminForm, 'username', event.target.value)} placeholder="Admin username" />
            <input required minLength={8} type="password" value={adminForm.password} onChange={(event) => setFormValue(setAdminForm, 'password', event.target.value)} placeholder="Temporary password" />
            <button className="approve-btn" type="submit">Create admin account</button>
          </form>
          <h3>All users and roles</h3>
          {usersLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading users...</p>
            : users.length
              ? users.map((user) => (
                <div className="suggestion-card user-role-row" key={user.id}>
                  <strong>{user.username}</strong>
                  <span className={`status-badge ${user.is_admin || user.is_super_admin ? 'approved' : 'pending'}`}>
                    {user.is_super_admin ? 'Super admin' : user.is_admin ? 'Admin' : 'User'}
                  </span>
                  {!user.is_super_admin && (
                    <button className="approve-btn" type="button" onClick={() => toggleAdmin(user)}>
                      {user.is_admin ? 'Remove admin' : 'Make admin'}
                    </button>
                  )}
                </div>
              ))
              : <p>No user accounts found.</p>}
        </section>
      )}
    </div>
  );
}

export default Dashboard;
