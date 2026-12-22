import { useEffect, useState } from 'react';
import { apiRequest } from './api.js';

function parseContributionPair(line) {
  const value = line.trim();
  if (!value) return null;

  const delimiter = /(?:\t|=>|->|→|\||;|,)/;
  const parts = delimiter.test(value)
    ? value.split(delimiter).map((part) => part.trim())
    : value.split(/\s+/);
  if ((parts.length !== 2 && parts.length !== 3) || !parts[0] || !parts[1]) return null;
  return [parts[0], parts[1], parts[2] || ''];
}

function parseBulkContribution(text) {
  const entries = [];
  const invalidLines = [];
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const pair = parseContributionPair(line);
    if (!pair) {
      invalidLines.push(index + 1);
      return;
    }
    entries.push(pair);
  });
  return { entries, invalidLines };
}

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
  const [dashboardModal, setDashboardModal] = useState(null);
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
  const [dictionaryExportLoading, setDictionaryExportLoading] = useState(false);
  const [dictionaryPagination, setDictionaryPagination] = useState({ page: 1, page_size: 15, total_items: 0, total_pages: 0 });
  const [dictionarySearchInput, setDictionarySearchInput] = useState('');
  const [dictionarySearch, setDictionarySearch] = useState('');
  const [dictionaryPage, setDictionaryPage] = useState(1);
  const [dictionaryRevision, setDictionaryRevision] = useState(0);
  const [dictionaryWordEdit, setDictionaryWordEdit] = useState('');
  const [dictionaryMeaningEdit, setDictionaryMeaningEdit] = useState('');
  const [dictionaryContextEdit, setDictionaryContextEdit] = useState('');
  const [loading, setLoading] = useState(true);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [untranslatedSearchesLoading, setUntranslatedSearchesLoading] = useState(false);
  const [addingTranslationFor, setAddingTranslationFor] = useState(null);
  const [translationDisputesLoading, setTranslationDisputesLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [updatingUserRole, setUpdatingUserRole] = useState(false);
  const [dictionaryEntriesLoading, setDictionaryEntriesLoading] = useState(false);
  const [savingDictionaryWord, setSavingDictionaryWord] = useState(false);
  const [submittingKind, setSubmittingKind] = useState(null);
  const [reviewingAction, setReviewingAction] = useState(null);
  const [contributionPage, setContributionPage] = useState(1);
  const [contributionStatus, setContributionStatus] = useState('all');
  const [contributionType, setContributionType] = useState('all');
  const [contributionSearch, setContributionSearch] = useState('');
  const [contributionSearchInput, setContributionSearchInput] = useState('');
  const [submissionForm, setSubmissionForm] = useState({ word: '', meaning: '', contextNote: '', reason: '' });
  const [submissionDirection, setSubmissionDirection] = useState('en-obolo');
  const [submissionMode, setSubmissionMode] = useState('single');
  const [bulkContributionText, setBulkContributionText] = useState('');
  const [disputeForm, setDisputeForm] = useState({ word: '', meaning: '', reason: '' });
  const [meaningRequestForm, setMeaningRequestForm] = useState({ word: '', reason: '' });
  const [adminForm, setAdminForm] = useState({ username: '', password: '' });
  const [reviewValues, setReviewValues] = useState({});
  const [commentValues, setCommentValues] = useState({});

  function openDashboardModal(type, item = null) {
    setDashboardModal({ type, item });
  }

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
      setDashboardModal(null);
      onNotice('Meaning request submitted. You can track its status below.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setSubmittingKind(null);
    }
  }

  function handleContributionPaste(event) {
    const pastedText = event.clipboardData.getData('text');
    if (pastedText.includes('\n')) {
      event.preventDefault();
      setSubmissionMode('bulk');
      setBulkContributionText(pastedText.trim());
      return;
    }

    const pair = parseContributionPair(pastedText);
    if (!pair) return;
    event.preventDefault();
    const [first, second, contextNote] = pair;
    setSubmissionForm((current) => ({
      ...current,
      word: submissionDirection === 'en-obolo' ? first : second,
      meaning: submissionDirection === 'en-obolo' ? second : first,
      contextNote,
    }));
  }

  async function submitWord(event, isDispute) {
    event.preventDefault();
    if (submittingKind) return;
    const form = isDispute ? disputeForm : submissionForm;
    let payload;
    let endpoint = isDispute ? '/api/dictionary/disputes' : '/api/dictionary/suggestions';
    if (isDispute) {
      payload = { english_word: form.word, suggested_meaning: form.meaning, reason: form.reason };
    } else if (submissionMode === 'bulk') {
      const { entries, invalidLines } = parseBulkContribution(bulkContributionText);
      if (invalidLines.length) {
        onNotice(`Check line${invalidLines.length === 1 ? '' : 's'} ${invalidLines.join(', ')}. Use one pair per line, separated by a tab, comma, arrow, or pipe.`, 'error');
        return;
      }
      if (!entries.length) {
        onNotice('Paste at least one English–Obolo word pair.', 'error');
        return;
      }
      if (entries.length > 100) {
        onNotice('Submit no more than 100 word pairs at a time.', 'error');
        return;
      }
      endpoint = '/api/dictionary/suggestions/bulk';
      payload = {
        entries: entries.map(([first, second, contextNote]) => ({
          english_word: submissionDirection === 'en-obolo' ? first : second,
          obolo_meaning: submissionDirection === 'en-obolo' ? second : first,
          context_note: contextNote,
          reason: form.reason,
        })),
      };
    } else {
      payload = {
        english_word: form.word,
        obolo_meaning: form.meaning,
        context_note: form.contextNote,
        reason: form.reason,
      };
    }

    setSubmittingKind(isDispute ? 'dispute' : 'addition');
    try {
      const result = await apiRequest(endpoint, {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (isDispute) setDisputeForm({ word: '', meaning: '', reason: '' });
      else {
        setSubmissionForm({ word: '', meaning: '', contextNote: '', reason: '' });
        setBulkContributionText('');
        setSubmissionMode('single');
      }
      await refreshPersonal();
      setDashboardModal(null);
      onNotice(
        result.count
          ? `${result.count} word pairs submitted for review. You can track their status below.`
          : 'Submitted successfully. You can track its status below.',
        'success',
      );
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
          corrected_english_word: item.suggestion_type === 'addition' && status !== 'rejected'
            ? values.englishWord ?? item.english_word
            : null,
          corrected_meaning: status !== 'rejected'
            ? values.meaning ?? item.obolo_meaning
            : null,
          corrected_context_note: item.suggestion_type === 'addition' && status !== 'rejected'
            ? values.contextNote ?? item.context_note ?? ''
            : null,
          admin_note: values.note || null,
        }),
      });
      await refreshPersonal();
      setDashboardModal(null);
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
      setDashboardModal(null);
      onNotice(result.message, 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setAddingTranslationFor(null);
    }
  }

  function swapSuggestionWordPair(item) {
    setReviewValues((current) => {
      const values = current[item.id] || {};
      return {
        ...current,
        [item.id]: {
          ...values,
          englishWord: values.meaning ?? item.obolo_meaning ?? '',
          meaning: values.englishWord ?? item.english_word,
        },
      };
    });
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
      setDashboardModal(null);
      onNotice(updated.message, 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setResolvingDispute(null);
    }
  }

  async function createAdmin(event) {
    event.preventDefault();
    if (creatingAdmin) return;
    setCreatingAdmin(true);
    try {
      await apiRequest('/api/super-admin/users', {
        token,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(adminForm),
      });
      setAdminForm({ username: '', password: '' });
      setUsers(await apiRequest('/api/super-admin/users', { token }));
      setDashboardModal(null);
      onNotice('Administrator account created.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setCreatingAdmin(false);
    }
  }

  async function toggleAdmin(user) {
    if (updatingUserRole) return;
    setUpdatingUserRole(true);
    try {
      await apiRequest('/api/super-admin/users/role', {
        token,
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.username, is_admin: !user.is_admin }),
      });
      setUsers(await apiRequest('/api/super-admin/users', { token }));
      setDashboardModal(null);
      onNotice(user.is_admin ? 'Administrator access removed.' : 'Administrator access granted.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setUpdatingUserRole(false);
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
      await apiRequest('/api/admin/dictionary/entries', {
        token,
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          original_english_word: item.english_word,
          english_word: word,
          obolo_meaning: meaning,
          context_note: dictionaryContextEdit,
          sense_id: item.sense_id,
        }),
      });
      setDictionaryWordEdit('');
      setDictionaryMeaningEdit('');
      setDictionaryContextEdit('');
      setDictionaryRevision((revision) => revision + 1);
      setDashboardModal(null);
      onNotice('Dictionary entry updated.', 'success');
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setSavingDictionaryWord(false);
    }
  }

  async function viewDictionaryJson() {
    if (dictionaryExportLoading) return;
    setDictionaryExportLoading(true);
    try {
      const entries = await apiRequest('/api/admin/dictionary/export', { token });
      openDashboardModal('dictionary-json', JSON.stringify(entries, null, 2));
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setDictionaryExportLoading(false);
    }
  }

  async function downloadDictionaryJson() {
    if (dictionaryExportLoading) return;
    setDictionaryExportLoading(true);
    try {
      const entries = await apiRequest('/api/admin/dictionary/export', { token });
      const json = JSON.stringify(entries, null, 2);
      const file = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'obolo-dictionary.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      onNotice(error.message, 'error');
    } finally {
      setDictionaryExportLoading(false);
    }
  }

  const reviewQueue = suggestions.filter((item) => (
    isSuperAdmin
      ? ['pending', 'reviewer_approved'].includes(item.status)
      : item.status === 'pending'
  ));
  const parsedBulkContributions = parseBulkContribution(bulkContributionText);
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
    <>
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
        <div className="dashboard-action-buttons">
          <button type="button" className="approve-btn" onClick={() => openDashboardModal('add-word')}>
            Contribute words
          </button>
          <button type="button" className="clear-filters-btn" onClick={() => openDashboardModal('dictionary-dispute')}>
            Dispute a meaning
          </button>
          <button type="button" className="clear-filters-btn" onClick={() => openDashboardModal('meaning-request')}>
            Request a meaning
          </button>
        </div>
      </section>

      <section className="dashboard-section">
        <h2>Your translation reports</h2>
        {personal.translation_disputes?.length
          ? (
            <div className="dashboard-table-wrap">
              <table className="dashboard-table">
                <thead>
                  <tr><th>Date</th><th>Translation</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {personal.translation_disputes.map((item) => (
                    <tr key={item.id}>
                      <td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td>
                      <td className="table-truncate" title={`${item.source_text} → ${item.translated_text}`}>
                        {item.source_text} → {item.translated_text}
                      </td>
                      <td>
                        <span className={`status-badge ${item.status}`}>
                          {item.status === 'pending' ? 'Pending review' : item.status === 'resolved' ? 'Resolved' : 'Dismissed'}
                        </span>
                      </td>
                      <td>
                        <button className="table-action" type="button" onClick={() => openDashboardModal('user-dispute', item)}>
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
            ? (
              <div className="dashboard-table-wrap">
                <table className="dashboard-table">
                  <thead>
                    <tr><th>Date</th><th>Type</th><th>Word</th><th>Status</th><th /></tr>
                  </thead>
                  <tbody>
                    {personal.contributions.map((item) => (
                      <tr key={item.id}>
                        <td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td>
                        <td>{item.suggestion_type.replace('_', ' ')}</td>
                        <td className="table-truncate" title={item.english_word}>{item.english_word}</td>
                        <td><span className={`status-badge ${item.status}`}>{item.status.replace('_', ' ')}</span></td>
                        <td>
                          <button className="table-action" type="button" onClick={() => openDashboardModal('contribution', item)}>
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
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
              ? (
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead>
                      <tr><th>Word</th><th>Type</th><th>Submitted by</th><th>Status</th><th /></tr>
                    </thead>
                    <tbody>
                      {reviewQueue.map((item) => (
                        <tr key={item.id}>
                          <td className="table-truncate" title={item.english_word}>{item.english_word}</td>
                          <td>{item.suggestion_type.replace('_', ' ')}</td>
                          <td>{item.submitted_by}</td>
                          <td><span className={`status-badge ${item.status}`}>{item.status.replace('_', ' ')}</span></td>
                          <td>
                            <button className="table-action" type="button" onClick={() => openDashboardModal('suggestion', item)}>
                              Review
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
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
              ? (
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead>
                      <tr><th>Date</th><th>User</th><th>Original text</th><th>Status</th><th /></tr>
                    </thead>
                    <tbody>
                      {translationDisputes.map((item) => (
                        <tr key={item.id}>
                          <td>{item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}</td>
                          <td>{item.username}</td>
                          <td className="table-truncate" title={item.source_text}>{item.source_text}</td>
                          <td>
                            <span className={`status-badge ${item.status}`}>
                              {item.status === 'pending' ? 'Pending' : item.status === 'resolved' ? 'Resolved' : 'Dismissed'}
                            </span>
                          </td>
                          <td>
                            <button className="table-action" type="button" onClick={() => openDashboardModal('translation-dispute', item)}>
                              Review
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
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
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead>
                      <tr><th>Word or phrase</th><th>Languages</th><th>Searches</th><th>Status</th><th /></tr>
                    </thead>
                    <tbody>
                      {untranslatedSearches.map((item) => (
                        <tr key={item.id}>
                          <td className="table-truncate" title={item.searched_text}>{item.searched_text}</td>
                          <td>{item.source_lang.toUpperCase()} → {item.target_lang.toUpperCase()}</td>
                          <td>{item.search_count}</td>
                          <td>
                            <span className={`status-badge ${item.status}`}>
                              {item.status === 'reviewer_approved' ? 'Awaiting approval' : 'Pending'}
                            </span>
                          </td>
                          <td>
                            <button className="table-action" type="button" onClick={() => openDashboardModal('untranslated-search', item)}>
                              {item.status === 'pending' ? 'Add translation' : 'Details'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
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
              <p>Correct entries and view or download the complete active lookup as JSON.</p>
            </div>
            <div className="dictionary-export-actions">
              <button
                className="clear-filters-btn"
                type="button"
                onClick={viewDictionaryJson}
                disabled={dictionaryExportLoading}
              >
                {dictionaryExportLoading
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Loading JSON</>
                  : 'View JSON'}
              </button>
              <button
                className="approve-btn"
                type="button"
                onClick={downloadDictionaryJson}
                disabled={dictionaryExportLoading}
              >
                <i className={`fa-solid ${dictionaryExportLoading ? 'fa-spinner fa-spin' : 'fa-download'}`} aria-hidden="true" />
                {dictionaryExportLoading ? ' Preparing...' : ' Download JSON'}
              </button>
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
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead>
                      <tr><th>Word</th><th>Obolo meaning</th><th>Context</th><th>Source</th><th /></tr>
                    </thead>
                    <tbody>
                      {dictionaryEntries.map((item) => (
                        <tr key={`${item.english_word}:${item.sense_id || item.source}`}>
                          <td className="table-truncate" title={item.english_word}>{item.english_word}</td>
                          <td className="table-truncate" title={item.obolo_meaning}>{item.obolo_meaning}</td>
                          <td className="table-truncate" title={item.context_note || ''}>{item.context_note || '—'}</td>
                          <td>
                            <span className={`dictionary-source-badge ${item.source}`}>
                              {item.source === 'approved' ? 'Approved' : 'Built-in'}
                            </span>
                          </td>
                          <td>
                            <button
                              className="table-action"
                              type="button"
                              onClick={() => {
                                setDictionaryWordEdit(item.english_word);
                                setDictionaryMeaningEdit(item.obolo_meaning);
                                setDictionaryContextEdit(item.context_note || '');
                                openDashboardModal('dictionary-entry', item);
                              }}
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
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
          <div className="dashboard-section-heading">
            <h2>Manage administrators</h2>
            <button className="approve-btn" type="button" onClick={() => openDashboardModal('create-admin')}>
              Create admin
            </button>
          </div>
          {usersLoading
            ? <p className="history-loading"><i className="fa-solid fa-spinner fa-spin" />Loading users...</p>
            : users.length
              ? (
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead>
                      <tr><th>Username</th><th>Role</th><th /></tr>
                    </thead>
                    <tbody>
                      {users.map((user) => (
                        <tr key={user.id}>
                          <td>{user.username}</td>
                          <td>
                            <span className={`status-badge ${user.is_admin || user.is_super_admin ? 'approved' : 'pending'}`}>
                              {user.is_super_admin ? 'Super admin' : user.is_admin ? 'Admin' : 'User'}
                            </span>
                          </td>
                          <td>
                            {!user.is_super_admin && (
                              <button className="table-action" type="button" onClick={() => openDashboardModal('user-role', user)}>
                                Manage
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
              : <p>No user accounts found.</p>}
        </section>
      )}
    </div>
    {dashboardModal && (
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-modal-title"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setDashboardModal(null);
        }}
      >
        <div className="modal-content dashboard-modal-content">
          <button className="close-btn" type="button" aria-label="Close dialog" onClick={() => setDashboardModal(null)}>
            ×
          </button>
          <h2 id="dashboard-modal-title">
            {{
              'add-word': 'Contribute word pairs',
              'dictionary-dispute': 'Dispute a dictionary meaning',
              'meaning-request': 'Request a word meaning',
              contribution: 'Contribution details',
              'user-dispute': 'Translation report details',
              suggestion: 'Review submission',
              'translation-dispute': 'Review translation report',
              'untranslated-search': 'Add a missing translation',
              'dictionary-entry': 'Edit dictionary entry',
              'dictionary-json': 'Dictionary JSON',
              'create-admin': 'Create administrator',
              'user-role': 'Manage user role',
            }[dashboardModal.type] || 'Details'}
          </h2>

          {dashboardModal.type === 'dictionary-json' && (
            <pre className="dictionary-json-preview"><code>{dashboardModal.item}</code></pre>
          )}

          {dashboardModal.type === 'add-word' && (
            <form className="dashboard-modal-form" onSubmit={(event) => submitWord(event, false)}>
              <label>Contribution direction
                <select value={submissionDirection} onChange={(event) => setSubmissionDirection(event.target.value)}>
                  <option value="en-obolo">English → Obolo</option>
                  <option value="obolo-en">Obolo → English</option>
                </select>
              </label>
              <p className="contribution-sense-help">You can add several meanings for the same word. Each meaning is reviewed separately.</p>
              <div className="contribution-mode-switch" role="group" aria-label="Contribution size">
                <button
                  type="button"
                  className={submissionMode === 'single' ? 'active' : ''}
                  onClick={() => setSubmissionMode('single')}
                >
                  One pair
                </button>
                <button
                  type="button"
                  className={submissionMode === 'bulk' ? 'active' : ''}
                  onClick={() => setSubmissionMode('bulk')}
                >
                  Bulk paste
                </button>
              </div>
              {submissionMode === 'single'
                ? (
                  <div className="contribution-pair-fields">
                    <label>{submissionDirection === 'en-obolo' ? 'English word or phrase' : 'Obolo word or phrase'}
                      <input
                        required
                        value={submissionForm.word}
                        onChange={(event) => setFormValue(setSubmissionForm, 'word', event.target.value)}
                        onPaste={handleContributionPaste}
                        placeholder={submissionDirection === 'en-obolo' ? 'English' : 'Obolo'}
                      />
                    </label>
                    <label>{submissionDirection === 'en-obolo' ? 'Obolo meaning' : 'English meaning'}
                      <input
                        required
                        value={submissionForm.meaning}
                        onChange={(event) => setFormValue(setSubmissionForm, 'meaning', event.target.value)}
                        onPaste={handleContributionPaste}
                        placeholder={submissionDirection === 'en-obolo' ? 'Obolo' : 'English'}
                      />
                    </label>
                    <p className="contribution-paste-hint">
                      Paste the source first, following the direction above, separated by a tab, comma, arrow, or pipe. Add an optional context after a third separator. You can paste into either field.
                    </p>
                  </div>
                )
                : (
                  <div className="bulk-contribution-fields">
                    <label>Word pairs (one pair per line)
                      <textarea
                        required
                        rows={7}
                        value={bulkContributionText}
                        onChange={(event) => setBulkContributionText(event.target.value)}
                        placeholder={'word | meaning | context\nsame word | another meaning | context'}
                      />
                    </label>
                    <p className="contribution-paste-hint">
                      Enter source, meaning, and optional context separated by tabs, commas, arrows, or pipes. You may repeat a word to submit different meanings. Up to 100 pairs per submission.
                    </p>
                    {(parsedBulkContributions.entries.length > 0 || parsedBulkContributions.invalidLines.length > 0) && (
                      <p className={parsedBulkContributions.invalidLines.length ? 'bulk-preview-count error' : 'bulk-preview-count'}>
                        {parsedBulkContributions.entries.length} pair{parsedBulkContributions.entries.length === 1 ? '' : 's'} ready
                        {parsedBulkContributions.invalidLines.length
                          ? ` · Invalid line${parsedBulkContributions.invalidLines.length === 1 ? '' : 's'}: ${parsedBulkContributions.invalidLines.join(', ')}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}
              {submissionMode === 'single' && (
                <label>Context for this meaning (optional)
                  <input
                    maxLength={500}
                    value={submissionForm.contextNote}
                    onChange={(event) => setFormValue(setSubmissionForm, 'contextNote', event.target.value)}
                    placeholder="For example: illumination, not heavy"
                  />
                </label>
              )}
              <label>Reason or source (optional)
                <textarea
                  className="contribution-reason-input"
                  rows={2}
                  value={submissionForm.reason}
                  onChange={(event) => setFormValue(setSubmissionForm, 'reason', event.target.value)}
                />
              </label>
              <button className="approve-btn" type="submit" disabled={Boolean(submittingKind)}>
                {submittingKind === 'addition'
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting...</>
                  : submissionMode === 'bulk'
                    ? parsedBulkContributions.entries.length
                      ? `Submit ${parsedBulkContributions.entries.length} pair${parsedBulkContributions.entries.length === 1 ? '' : 's'} for review`
                      : 'Submit for review'
                    : 'Submit for review'}
              </button>
            </form>
          )}

          {dashboardModal.type === 'dictionary-dispute' && (
            <form className="dashboard-modal-form" onSubmit={(event) => submitWord(event, true)}>
              <label>English word or phrase
                <input required value={disputeForm.word} onChange={(event) => setFormValue(setDisputeForm, 'word', event.target.value)} />
              </label>
              <label>Correct Obolo meaning
                <input required value={disputeForm.meaning} onChange={(event) => setFormValue(setDisputeForm, 'meaning', event.target.value)} />
              </label>
              <label>Why is the current meaning incorrect?
                <textarea required value={disputeForm.reason} onChange={(event) => setFormValue(setDisputeForm, 'reason', event.target.value)} />
              </label>
              <button className="approve-btn" type="submit" disabled={Boolean(submittingKind)}>
                {submittingKind === 'dispute'
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting...</>
                  : 'Submit dispute'}
              </button>
            </form>
          )}

          {dashboardModal.type === 'meaning-request' && (
            <form className="dashboard-modal-form" onSubmit={submitMeaningRequest}>
              <p>If a word is missing, request that the community add its meaning.</p>
              <label>English word or phrase
                <input required value={meaningRequestForm.word} onChange={(event) => setFormValue(setMeaningRequestForm, 'word', event.target.value)} />
              </label>
              <label>Context or notes (optional)
                <textarea value={meaningRequestForm.reason} onChange={(event) => setFormValue(setMeaningRequestForm, 'reason', event.target.value)} />
              </label>
              <button className="approve-btn" type="submit" disabled={Boolean(submittingKind)}>
                {submittingKind === 'meaning_request'
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Submitting...</>
                  : 'Request meaning'}
              </button>
            </form>
          )}

          {dashboardModal.type === 'contribution' && (
            <div className="dashboard-modal-details">
              <p><strong>Word:</strong> {dashboardModal.item.english_word}</p>
              <p><strong>Meaning:</strong> {dashboardModal.item.obolo_meaning || 'Not provided'}</p>
              {dashboardModal.item.context_note && <p><strong>Meaning context:</strong> {dashboardModal.item.context_note}</p>}
              <p><strong>Type:</strong> {dashboardModal.item.suggestion_type.replace('_', ' ')}</p>
              <p><strong>Status:</strong> {dashboardModal.item.status.replace('_', ' ')}</p>
              {dashboardModal.item.reason && <p><strong>Your note:</strong> {dashboardModal.item.reason}</p>}
              {dashboardModal.item.admin_note && <p><strong>Admin note:</strong> {dashboardModal.item.admin_note}</p>}
            </div>
          )}

          {dashboardModal.type === 'user-dispute' && (
            <div className="dashboard-modal-details">
              <p><strong>Original ({dashboardModal.item.source_lang}):</strong> {dashboardModal.item.source_text}</p>
              <p><strong>Translation ({dashboardModal.item.target_lang}):</strong> {dashboardModal.item.translated_text}</p>
              <p><strong>Your reason:</strong> {dashboardModal.item.reason}</p>
              <p><strong>Status:</strong> {dashboardModal.item.status.replace('_', ' ')}</p>
              {dashboardModal.item.admin_note && <p><strong>Admin response:</strong> {dashboardModal.item.admin_note}</p>}
            </div>
          )}

          {dashboardModal.type === 'suggestion' && (
            <div className="dashboard-modal-details">
              <p><strong>Submitted by:</strong> {dashboardModal.item.submitted_by}</p>
              <p><strong>Type:</strong> {dashboardModal.item.suggestion_type.replace('_', ' ')}</p>
              <p><strong>Word:</strong> {dashboardModal.item.english_word}</p>
              <p><strong>Suggested meaning:</strong> {dashboardModal.item.obolo_meaning || 'Not provided'}</p>
              {dashboardModal.item.context_note && <p><strong>Meaning context:</strong> {dashboardModal.item.context_note}</p>}
              {dashboardModal.item.reason && <p><strong>Reason:</strong> {dashboardModal.item.reason}</p>}
              {(dashboardModal.item.comments || []).map((comment) => (
                <p className="dashboard-modal-comment" key={comment.id}>
                  <strong>{comment.username}:</strong> {comment.comment}
                </p>
              ))}
              {dashboardModal.item.suggestion_type === 'addition' && (
                <>
                  <button
                    className="suggestion-swap-btn"
                    type="button"
                    disabled={Boolean(reviewingAction)}
                    onClick={() => swapSuggestionWordPair(dashboardModal.item)}
                  >
                    <i className="fa-solid fa-arrow-right-arrow-left" aria-hidden="true" />
                    Swap English ↔ Obolo
                  </button>
                  <label className="dashboard-modal-label">
                    Corrected English word
                    <input
                      maxLength={300}
                      value={reviewValues[dashboardModal.item.id]?.englishWord ?? dashboardModal.item.english_word}
                      onChange={(event) => setReviewValues((current) => ({
                        ...current,
                        [dashboardModal.item.id]: {
                          ...(current[dashboardModal.item.id] || {}),
                          englishWord: event.target.value,
                        },
                      }))}
                    />
                  </label>
                </>
              )}
              <label className="dashboard-modal-label">
                {dashboardModal.item.suggestion_type === 'addition' ? 'Obolo meaning' : 'Corrected meaning'}
                <input
                  value={reviewValues[dashboardModal.item.id]?.meaning ?? dashboardModal.item.obolo_meaning ?? ''}
                  onChange={(event) => setReviewValues((current) => ({
                    ...current,
                    [dashboardModal.item.id]: {
                      ...(current[dashboardModal.item.id] || {}),
                      meaning: event.target.value,
                    },
                  }))}
                />
              </label>
              {dashboardModal.item.suggestion_type === 'addition' && (
                <label className="dashboard-modal-label">
                  Meaning context (optional)
                  <input
                    maxLength={500}
                    value={reviewValues[dashboardModal.item.id]?.contextNote ?? dashboardModal.item.context_note ?? ''}
                    onChange={(event) => setReviewValues((current) => ({
                      ...current,
                      [dashboardModal.item.id]: {
                        ...(current[dashboardModal.item.id] || {}),
                        contextNote: event.target.value,
                      },
                    }))}
                    placeholder="For example: illumination, not heavy"
                  />
                </label>
              )}
              <label className="dashboard-modal-label">
                Admin note
                <input
                  value={reviewValues[dashboardModal.item.id]?.note || ''}
                  onChange={(event) => setReviewValues((current) => ({
                    ...current,
                    [dashboardModal.item.id]: {
                      ...(current[dashboardModal.item.id] || {}),
                      note: event.target.value,
                    },
                  }))}
                />
              </label>
              <div className="dashboard-modal-actions">
                <button
                  className="approve-btn"
                  type="button"
                  disabled={Boolean(reviewingAction)}
                  onClick={() => reviewSuggestion(dashboardModal.item, isSuperAdmin ? 'approved' : 'reviewer_approved')}
                >
                  {reviewingAction
                    ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Saving...</>
                    : isSuperAdmin ? 'Final approve' : 'Send for final approval'}
                </button>
                <button
                  className="reject-btn"
                  type="button"
                  disabled={Boolean(reviewingAction)}
                  onClick={() => reviewSuggestion(dashboardModal.item, 'rejected')}
                >
                  Reject
                </button>
              </div>
            </div>
          )}

          {dashboardModal.type === 'translation-dispute' && (
            <div className="dashboard-modal-details">
              <p><strong>Reported by:</strong> {dashboardModal.item.username}</p>
              <p><strong>Original ({dashboardModal.item.source_lang}):</strong> {dashboardModal.item.source_text}</p>
              <p><strong>Translation ({dashboardModal.item.target_lang}):</strong> {dashboardModal.item.translated_text}</p>
              <p><strong>Reason:</strong> {dashboardModal.item.reason}</p>
              <label className="dashboard-modal-label">
                Resolution note (visible to the user)
                <textarea
                  rows="3"
                  maxLength={2000}
                  value={disputeResolutionNotes[dashboardModal.item.id] ?? dashboardModal.item.admin_note ?? ''}
                  onChange={(event) => setDisputeResolutionNotes((current) => ({
                    ...current,
                    [dashboardModal.item.id]: event.target.value,
                  }))}
                  placeholder="Explain what was reviewed or changed"
                />
              </label>
              <div className="dashboard-modal-actions">
                {dashboardModal.item.status === 'pending'
                  ? (
                    <>
                      <button className="approve-btn" type="button" disabled={Boolean(resolvingDispute)} onClick={() => reviewTranslationDispute(dashboardModal.item, 'resolved')}>
                        {resolvingDispute === `${dashboardModal.item.id}:resolved` ? 'Resolving...' : 'Mark resolved'}
                      </button>
                      <button className="reject-btn" type="button" disabled={Boolean(resolvingDispute)} onClick={() => reviewTranslationDispute(dashboardModal.item, 'dismissed')}>
                        {resolvingDispute === `${dashboardModal.item.id}:dismissed` ? 'Dismissing...' : 'Dismiss'}
                      </button>
                    </>
                  )
                  : (
                    <>
                      <button className="approve-btn" type="button" disabled={Boolean(resolvingDispute)} onClick={() => reviewTranslationDispute(dashboardModal.item, dashboardModal.item.status)}>
                        {resolvingDispute ? 'Saving...' : 'Update outcome'}
                      </button>
                      <button className="clear-filters-btn" type="button" disabled={Boolean(resolvingDispute)} onClick={() => reviewTranslationDispute(dashboardModal.item, 'pending')}>
                        Reopen
                      </button>
                    </>
                  )}
              </div>
            </div>
          )}

          {dashboardModal.type === 'untranslated-search' && (
            <div className="dashboard-modal-details">
              <p><strong>Word or phrase:</strong> {dashboardModal.item.searched_text}</p>
              <p><strong>Language direction:</strong> {dashboardModal.item.source_lang.toUpperCase()} → {dashboardModal.item.target_lang.toUpperCase()}</p>
              <p><strong>Searches:</strong> {dashboardModal.item.search_count}</p>
              <p><strong>Last searched:</strong> {new Date(dashboardModal.item.last_searched_at).toLocaleString()}</p>
              <p><strong>Status:</strong> {dashboardModal.item.status.replace('_', ' ')}</p>
              {dashboardModal.item.status === 'pending' && (
                <form
                  className="dashboard-modal-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addTranslationForSearch(dashboardModal.item);
                  }}
                >
                  <label>Translation in {dashboardModal.item.target_lang === 'en' ? 'English' : 'Obolo'}
                    <input
                      required
                      maxLength={300}
                      value={untranslatedSearchTranslations[dashboardModal.item.id] || ''}
                      onChange={(event) => setUntranslatedSearchTranslations((current) => ({
                        ...current,
                        [dashboardModal.item.id]: event.target.value,
                      }))}
                    />
                  </label>
                  <button className="approve-btn" type="submit" disabled={Boolean(addingTranslationFor)}>
                    {addingTranslationFor === dashboardModal.item.id
                      ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Adding...</>
                      : isSuperAdmin ? 'Add to dictionary' : 'Send for final approval'}
                  </button>
                </form>
              )}
            </div>
          )}

          {dashboardModal.type === 'dictionary-entry' && (
            <form
              className="dashboard-modal-form"
              onSubmit={(event) => {
                event.preventDefault();
                saveDictionaryMeaning(dashboardModal.item);
              }}
            >
              <label>English word
                <input required maxLength={300} value={dictionaryWordEdit} onChange={(event) => setDictionaryWordEdit(event.target.value)} />
              </label>
              <label>Obolo meaning
                <input required maxLength={300} value={dictionaryMeaningEdit} onChange={(event) => setDictionaryMeaningEdit(event.target.value)} />
              </label>
              <label>Context note (optional)
                <input maxLength={500} value={dictionaryContextEdit} onChange={(event) => setDictionaryContextEdit(event.target.value)} />
              </label>
              <button className="approve-btn" type="submit" disabled={savingDictionaryWord}>
                {savingDictionaryWord
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Saving...</>
                  : 'Save entry'}
              </button>
            </form>
          )}

          {dashboardModal.type === 'create-admin' && (
            <form className="dashboard-modal-form" onSubmit={createAdmin}>
              <label>Admin username
                <input required minLength={3} value={adminForm.username} onChange={(event) => setFormValue(setAdminForm, 'username', event.target.value)} />
              </label>
              <label>Temporary password
                <input required minLength={8} type="password" value={adminForm.password} onChange={(event) => setFormValue(setAdminForm, 'password', event.target.value)} />
              </label>
              <button className="approve-btn" type="submit" disabled={creatingAdmin}>
                {creatingAdmin
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Creating...</>
                  : 'Create admin account'}
              </button>
            </form>
          )}

          {dashboardModal.type === 'user-role' && (
            <div className="dashboard-modal-details">
              <p><strong>User:</strong> {dashboardModal.item.username}</p>
              <p>
                {dashboardModal.item.is_admin
                  ? 'This will remove administrator access from this account.'
                  : 'This will grant administrator access to this account.'}
              </p>
              <button
                className={dashboardModal.item.is_admin ? 'reject-btn' : 'approve-btn'}
                type="button"
                disabled={updatingUserRole}
                onClick={() => toggleAdmin(dashboardModal.item)}
              >
                {updatingUserRole
                  ? <><i className="fa-solid fa-spinner fa-spin" aria-hidden="true" /> Updating...</>
                  : dashboardModal.item.is_admin ? 'Remove admin access' : 'Grant admin access'}
              </button>
            </div>
          )}
        </div>
      </div>
    )}
    </>
  );
}

export default Dashboard;
