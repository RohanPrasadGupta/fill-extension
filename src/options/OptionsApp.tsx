import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  extractProfileWithAi,
  mergeExtractedIntoProfile,
  PROVIDER_DEFAULTS,
} from '../ai/cvExtractor';
import { extractTextFromCvFile } from '../ai/cvTextExtractor';
import {
  deleteFile,
  listFiles,
  saveFile,
} from '../storage/fileStore';
import {
  clearApplicationLogs,
  deleteApplicationLog,
  deleteProfile,
  duplicateProfile,
  exportProfilesJson,
  getApplicationLogs,
  getProfiles,
  getSettings,
  importProfilesJson,
  updateSettings,
  upsertProfile,
} from '../storage/profileStore';
import {
  createEmptyProfile,
  type AiConfig,
  type AiProvider,
  type ApplicationLogEntry,
  type FileCategory,
  type Profile,
  type StoredFileMeta,
} from '../types/profile';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function OptionsApp() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<Profile | null>(null);
  const [files, setFiles] = useState<StoredFileMeta[]>([]);
  const [logs, setLogs] = useState<ApplicationLogEntry[]>([]);
  const [aiConfig, setAiConfig] = useState<AiConfig>({
    provider: 'local',
    endpoint: PROVIDER_DEFAULTS.local.endpoint,
    apiKey: '',
    model: PROVIDER_DEFAULTS.local.modelPlaceholder,
  });
  const [droppedCv, setDroppedCv] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [error, setError] = useState<string>('');

  async function loadAll(preferredId?: string) {
    const [loadedProfiles, settings, loadedFiles, loadedLogs] =
      await Promise.all([
        getProfiles(),
        getSettings(),
        listFiles(),
        getApplicationLogs(),
      ]);
    setProfiles(loadedProfiles);
    setFiles(loadedFiles);
    setLogs(loadedLogs);
    setAiConfig(settings.ai);
    const targetId =
      preferredId ?? settings.activeProfileId ?? loadedProfiles[0]?.id ?? '';
    const active =
      loadedProfiles.find((p) => p.id === targetId) ?? loadedProfiles[0];
    if (active) {
      setSelectedId(active.id);
      setDraft(structuredClone(active));
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function flashStatus(msg: string) {
    setError('');
    setStatus(msg);
    window.setTimeout(() => setStatus(''), 2500);
  }

  async function handleSelectProfile(id: string) {
    setSelectedId(id);
    const found = profiles.find((p) => p.id === id);
    if (found) setDraft(structuredClone(found));
    await updateSettings({ activeProfileId: id });
  }

  async function handleSave() {
    if (!draft) return;
    const next = await upsertProfile(draft);
    setProfiles(next);
    const updated = next.find((p) => p.id === draft.id);
    if (updated) setDraft(structuredClone(updated));
    flashStatus('Profile saved locally.');
  }

  async function handleNewProfile() {
    const fresh = createEmptyProfile(`Profile ${profiles.length + 1}`);
    const next = await upsertProfile(fresh);
    setProfiles(next);
    setSelectedId(fresh.id);
    setDraft(structuredClone(fresh));
    await updateSettings({ activeProfileId: fresh.id });
    flashStatus('Created new profile.');
  }

  async function handleDuplicate() {
    if (!selectedId) return;
    const { profiles: next, created } = await duplicateProfile(selectedId);
    setProfiles(next);
    setSelectedId(created.id);
    setDraft(structuredClone(created));
    flashStatus('Profile duplicated.');
  }

  async function handleDelete() {
    if (!selectedId) return;
    const next = await deleteProfile(selectedId);
    setProfiles(next);
    setSelectedId(next[0].id);
    setDraft(structuredClone(next[0]));
    flashStatus('Profile deleted.');
  }

  async function handleFileUpload(
    category: FileCategory,
    e: ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;
    try {
      const meta = await saveFile(file, category);
      const allFiles = await listFiles();
      setFiles(allFiles);

      const fileField =
        category === 'resume'
          ? 'resumeFileId'
          : category === 'coverLetter'
            ? 'coverLetterFileId'
            : 'portfolioFileId';

      const updatedDraft: Profile = {
        ...draft,
        files: { ...draft.files, [fileField]: meta.id },
      };
      setDraft(updatedDraft);
      const next = await upsertProfile(updatedDraft);
      setProfiles(next);
      flashStatus(`Uploaded "${meta.name}" to local storage.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    }
  }

  async function handleDeleteFile(fileId: string) {
    await deleteFile(fileId);
    const allFiles = await listFiles();
    setFiles(allFiles);
    if (draft) {
      const nextDraft: Profile = {
        ...draft,
        files: {
          resumeFileId:
            draft.files.resumeFileId === fileId
              ? null
              : draft.files.resumeFileId,
          coverLetterFileId:
            draft.files.coverLetterFileId === fileId
              ? null
              : draft.files.coverLetterFileId,
          portfolioFileId:
            draft.files.portfolioFileId === fileId
              ? null
              : draft.files.portfolioFileId,
        },
      };
      setDraft(nextDraft);
      const next = await upsertProfile(nextDraft);
      setProfiles(next);
    }
    flashStatus('File removed.');
  }

  async function handleExport() {
    const json = await exportProfilesJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quickfill-profiles.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await importProfilesJson(text);
      await loadAll();
      flashStatus('Profiles imported.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    }
  }

  async function updateAiConfig(patch: Partial<AiConfig>) {
    const next: AiConfig = { ...aiConfig, ...patch };
    setAiConfig(next);
    await updateSettings({ ai: next });
  }

  async function handleProviderChange(provider: AiProvider) {
    const defaults = PROVIDER_DEFAULTS[provider];
    await updateAiConfig({
      provider,
      endpoint: defaults.endpoint,
      model: defaults.modelPlaceholder,
    });
  }

  function handleCvDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setDroppedCv(file);
      setError('');
    }
  }

  async function handleExtractCv() {
    if (!droppedCv || !draft) return;
    setExtracting(true);
    setError('');
    try {
      // 1. Save dropped CV into IndexedDB and link as the profile's Resume
      const savedMeta = await saveFile(droppedCv, 'resume');
      const allFiles = await listFiles();
      setFiles(allFiles);

      // 2. Extract text from PDF/DOCX/TXT
      const cvText = await extractTextFromCvFile(droppedCv);

      // 3. Call selected AI model (Local / Anthropic / OpenAI-compatible)
      const extracted = await extractProfileWithAi(cvText, aiConfig);

      // 4. Merge into current profile and persist
      const merged = mergeExtractedIntoProfile(
        {
          ...draft,
          files: { ...draft.files, resumeFileId: savedMeta.id },
        },
        extracted,
      );
      setDraft(merged);
      const next = await upsertProfile(merged);
      setProfiles(next);
      flashStatus(
        `Extracted CV "${droppedCv.name}" with ${aiConfig.model} and updated your profile.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CV extraction failed.');
    } finally {
      setExtracting(false);
    }
  }

  if (!draft) {
    return <div style={{ padding: 24 }}>Loading profiles...</div>;
  }

  const updatePersonal = (key: keyof Profile['personal'], val: string) =>
    setDraft({ ...draft, personal: { ...draft.personal, [key]: val } });

  const updateLinks = (key: keyof Profile['links'], val: string) =>
    setDraft({ ...draft, links: { ...draft.links, [key]: val } });

  const updatePro = (key: keyof Profile['professional'], val: string) =>
    setDraft({ ...draft, professional: { ...draft.professional, [key]: val } });

  const updateEdu = (key: keyof Profile['education'], val: string) =>
    setDraft({ ...draft, education: { ...draft.education, [key]: val } });

  return (
    <div className="options-layout">
      <aside className="sidebar">
        <h1>QuickFill</h1>
        <p className="muted" style={{ margin: 0 }}>
          100% local profiles &amp; files
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {profiles.map((p) => (
            <button
              key={p.id}
              className={`profile-item ${p.id === selectedId ? 'active' : ''}`}
              onClick={() => void handleSelectProfile(p.id)}
            >
              {p.name || 'Untitled Profile'}
            </button>
          ))}
        </div>

        <button className="primary" onClick={() => void handleNewProfile()}>
          + New Profile
        </button>

        <div className="row">
          <button style={{ flex: 1 }} onClick={() => void handleDuplicate()}>
            Duplicate
          </button>
          <button
            className="danger"
            style={{ flex: 1 }}
            onClick={() => void handleDelete()}
          >
            Delete
          </button>
        </div>

        <hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--border)' }} />

        <div className="row">
          <button style={{ flex: 1 }} onClick={() => void handleExport()}>
            Export JSON
          </button>
          <label
            style={{
              flex: 1,
              textAlign: 'center',
              padding: '7px 10px',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              cursor: 'pointer',
              background: 'var(--surface)',
            }}
          >
            Import JSON
            <input
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImport(e)}
            />
          </label>
        </div>
      </aside>

      <main className="options-main">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label className="field" style={{ flex: 1, maxWidth: 360 }}>
            Profile Name
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <button className="primary" onClick={() => void handleSave()}>
            Save Changes
          </button>
        </div>

        {status && <div className="status-banner">{status}</div>}
        {error && <div className="result-box error">{error}</div>}

        <section className="card">
          <h2 className="section-title">Drop CV &amp; Auto-Extract with AI</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Drop your CV (PDF, DOCX, or TXT) to automatically extract your
            details into this profile and attach it as your Resume file.
          </p>

          <label
            className={`dropzone ${isDragging ? 'dragging' : ''}`}
            style={{ display: 'block', marginBottom: 14 }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleCvDrop}
          >
            <div className="dropzone-title">
              {droppedCv
                ? `Selected: ${droppedCv.name} (${formatBytes(droppedCv.size)})`
                : 'Drag & drop your CV here, or click to browse'}
            </div>
            <div className="muted">Supports PDF, DOCX, TXT, MD</div>
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setDroppedCv(file);
                  setError('');
                }
              }}
            />
          </label>

          <div className="grid-2" style={{ marginBottom: 12 }}>
            <label className="field">
              AI Provider
              <select
                value={aiConfig.provider}
                onChange={(e) =>
                  void handleProviderChange(e.target.value as AiProvider)
                }
              >
                <option value="local">
                  {PROVIDER_DEFAULTS.local.label}
                </option>
                <option value="anthropic">
                  {PROVIDER_DEFAULTS.anthropic.label}
                </option>
                <option value="openai-compatible">
                  {PROVIDER_DEFAULTS['openai-compatible'].label}
                </option>
              </select>
            </label>

            <label className="field">
              Model Name
              <input
                type="text"
                placeholder={PROVIDER_DEFAULTS[aiConfig.provider].modelPlaceholder}
                value={aiConfig.model}
                onChange={(e) => void updateAiConfig({ model: e.target.value })}
              />
            </label>

            <label className="field">
              API Endpoint URL
              <input
                type="url"
                value={aiConfig.endpoint}
                onChange={(e) =>
                  void updateAiConfig({ endpoint: e.target.value })
                }
              />
            </label>

            <label className="field">
              API Key{' '}
              {PROVIDER_DEFAULTS[aiConfig.provider].needsKey
                ? '(required)'
                : '(optional for local)'}
              <input
                type="password"
                placeholder={
                  aiConfig.provider === 'anthropic'
                    ? 'sk-ant-...'
                    : aiConfig.provider === 'openai-compatible'
                      ? 'sk-...'
                      : 'Optional'
                }
                value={aiConfig.apiKey}
                onChange={(e) =>
                  void updateAiConfig({ apiKey: e.target.value })
                }
              />
            </label>
          </div>

          <button
            className="primary"
            disabled={!droppedCv || extracting}
            onClick={() => void handleExtractCv()}
          >
            {extracting ? 'Extracting CV with AI...' : 'Extract CV & Fill Profile'}
          </button>
        </section>

        <section className="card">
          <h2 className="section-title">Personal Information</h2>
          <div className="grid-2">
            <label className="field">
              First Name
              <input
                type="text"
                value={draft.personal.firstName}
                onChange={(e) => updatePersonal('firstName', e.target.value)}
              />
            </label>
            <label className="field">
              Last Name
              <input
                type="text"
                value={draft.personal.lastName}
                onChange={(e) => updatePersonal('lastName', e.target.value)}
              />
            </label>
            <label className="field">
              Full Name (auto-filled if blank)
              <input
                type="text"
                value={draft.personal.fullName}
                onChange={(e) => updatePersonal('fullName', e.target.value)}
              />
            </label>
            <label className="field">
              Email
              <input
                type="email"
                value={draft.personal.email}
                onChange={(e) => updatePersonal('email', e.target.value)}
              />
            </label>
            <label className="field">
              Phone
              <input
                type="tel"
                value={draft.personal.phone}
                onChange={(e) => updatePersonal('phone', e.target.value)}
              />
            </label>
            <label className="field">
              Street Address
              <input
                type="text"
                value={draft.personal.street}
                onChange={(e) => updatePersonal('street', e.target.value)}
              />
            </label>
            <label className="field">
              City
              <input
                type="text"
                value={draft.personal.city}
                onChange={(e) => updatePersonal('city', e.target.value)}
              />
            </label>
            <label className="field">
              State / Province
              <input
                type="text"
                value={draft.personal.state}
                onChange={(e) => updatePersonal('state', e.target.value)}
              />
            </label>
            <label className="field">
              Postal / ZIP Code
              <input
                type="text"
                value={draft.personal.postalCode}
                onChange={(e) => updatePersonal('postalCode', e.target.value)}
              />
            </label>
            <label className="field">
              Country
              <input
                type="text"
                value={draft.personal.country}
                onChange={(e) => updatePersonal('country', e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Links</h2>
          <div className="grid-2">
            <label className="field">
              LinkedIn URL
              <input
                type="url"
                value={draft.links.linkedin}
                onChange={(e) => updateLinks('linkedin', e.target.value)}
              />
            </label>
            <label className="field">
              GitHub URL
              <input
                type="url"
                value={draft.links.github}
                onChange={(e) => updateLinks('github', e.target.value)}
              />
            </label>
            <label className="field">
              Portfolio URL
              <input
                type="url"
                value={draft.links.portfolio}
                onChange={(e) => updateLinks('portfolio', e.target.value)}
              />
            </label>
            <label className="field">
              Personal Website
              <input
                type="url"
                value={draft.links.website}
                onChange={(e) => updateLinks('website', e.target.value)}
              />
            </label>
            <label className="field">
              Twitter / X
              <input
                type="url"
                value={draft.links.twitter}
                onChange={(e) => updateLinks('twitter', e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Professional &amp; Application Details</h2>
          <div className="grid-2">
            <label className="field">
              Current Title
              <input
                type="text"
                value={draft.professional.currentTitle}
                onChange={(e) => updatePro('currentTitle', e.target.value)}
              />
            </label>
            <label className="field">
              Current Company
              <input
                type="text"
                value={draft.professional.currentCompany}
                onChange={(e) => updatePro('currentCompany', e.target.value)}
              />
            </label>
            <label className="field">
              Years of Experience
              <input
                type="text"
                value={draft.professional.yearsOfExperience}
                onChange={(e) => updatePro('yearsOfExperience', e.target.value)}
              />
            </label>
            <label className="field">
              Salary Expectation
              <input
                type="text"
                value={draft.professional.salaryExpectation}
                onChange={(e) => updatePro('salaryExpectation', e.target.value)}
              />
            </label>
            <label className="field">
              Work Authorization (e.g. Yes)
              <input
                type="text"
                value={draft.professional.workAuthorization}
                onChange={(e) => updatePro('workAuthorization', e.target.value)}
              />
            </label>
            <label className="field">
              Sponsorship Required (e.g. No)
              <input
                type="text"
                value={draft.professional.sponsorshipRequired}
                onChange={(e) =>
                  updatePro('sponsorshipRequired', e.target.value)
                }
              />
            </label>
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="field">
              Summary / About Yourself
              <textarea
                rows={3}
                value={draft.professional.summary}
                onChange={(e) => updatePro('summary', e.target.value)}
              />
            </label>
            <label className="field">
              Cover Letter Text (for text areas)
              <textarea
                rows={3}
                value={draft.professional.coverLetterText}
                onChange={(e) => updatePro('coverLetterText', e.target.value)}
              />
            </label>
          </div>

          <hr
            style={{
              width: '100%',
              border: 0,
              borderTop: '1px solid var(--border)',
              margin: '16px 0',
            }}
          />

          <div
            className="row"
            style={{ justifyContent: 'space-between', marginBottom: 10 }}
          >
            <h3 style={{ margin: 0, fontSize: 14 }}>Work Experience</h3>
            <button
              onClick={() =>
                setDraft({
                  ...draft,
                  workExperiences: [
                    ...draft.workExperiences,
                    {
                      id: crypto.randomUUID(),
                      title: '',
                      company: '',
                      location: '',
                      startDate: '',
                      endDate: '',
                      isCurrent: false,
                      description: '',
                    },
                  ],
                })
              }
            >
              + Add Experience
            </button>
          </div>

          {draft.workExperiences.length === 0 && (
            <p className="muted" style={{ marginTop: 0 }}>
              No additional work experience entries yet. Click &ldquo;+ Add
              Experience&rdquo; to add roles.
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {draft.workExperiences.map((exp, index) => (
              <div
                key={exp.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: 12,
                  background: 'var(--bg)',
                }}
              >
                <div
                  className="row"
                  style={{ justifyContent: 'space-between', marginBottom: 10 }}
                >
                  <strong style={{ fontSize: 13 }}>
                    Experience #{index + 1}
                  </strong>
                  <button
                    className="danger"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        workExperiences: draft.workExperiences.filter(
                          (item) => item.id !== exp.id,
                        ),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>

                <div className="grid-2">
                  <label className="field">
                    Job Title
                    <input
                      type="text"
                      value={exp.title}
                      onChange={(e) => {
                        const next = [...draft.workExperiences];
                        next[index] = { ...exp, title: e.target.value };
                        setDraft({ ...draft, workExperiences: next });
                      }}
                    />
                  </label>
                  <label className="field">
                    Company
                    <input
                      type="text"
                      value={exp.company}
                      onChange={(e) => {
                        const next = [...draft.workExperiences];
                        next[index] = { ...exp, company: e.target.value };
                        setDraft({ ...draft, workExperiences: next });
                      }}
                    />
                  </label>
                  <label className="field">
                    Location
                    <input
                      type="text"
                      value={exp.location}
                      onChange={(e) => {
                        const next = [...draft.workExperiences];
                        next[index] = { ...exp, location: e.target.value };
                        setDraft({ ...draft, workExperiences: next });
                      }}
                    />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={exp.isCurrent}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const next = [...draft.workExperiences];
                          next[index] = {
                            ...exp,
                            isCurrent: checked,
                            endDate: checked ? '' : exp.endDate,
                          };
                          setDraft({ ...draft, workExperiences: next });
                        }}
                      />
                      Currently in this position
                    </label>
                  </div>
                  <label className="field">
                    Start Date
                    <input
                      type="month"
                      value={exp.startDate}
                      onChange={(e) => {
                        const next = [...draft.workExperiences];
                        next[index] = { ...exp, startDate: e.target.value };
                        setDraft({ ...draft, workExperiences: next });
                      }}
                    />
                  </label>
                  {!exp.isCurrent && (
                    <label className="field">
                      End Date
                      <input
                        type="month"
                        value={exp.endDate}
                        onChange={(e) => {
                          const next = [...draft.workExperiences];
                          next[index] = { ...exp, endDate: e.target.value };
                          setDraft({ ...draft, workExperiences: next });
                        }}
                      />
                    </label>
                  )}
                </div>

                <label className="field" style={{ marginTop: 10 }}>
                  Description / Key Achievements
                  <textarea
                    rows={3}
                    value={exp.description}
                    onChange={(e) => {
                      const next = [...draft.workExperiences];
                      next[index] = { ...exp, description: e.target.value };
                      setDraft({ ...draft, workExperiences: next });
                    }}
                  />
                </label>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Education</h2>
          <div className="grid-2">
            <label className="field">
              School / University
              <input
                type="text"
                value={draft.education.school}
                onChange={(e) => updateEdu('school', e.target.value)}
              />
            </label>
            <label className="field">
              Degree
              <input
                type="text"
                value={draft.education.degree}
                onChange={(e) => updateEdu('degree', e.target.value)}
              />
            </label>
            <label className="field">
              Major / Field of Study
              <input
                type="text"
                value={draft.education.major}
                onChange={(e) => updateEdu('major', e.target.value)}
              />
            </label>
            <label className="field">
              Graduation Year
              <input
                type="text"
                value={draft.education.graduationYear}
                onChange={(e) => updateEdu('graduationYear', e.target.value)}
              />
            </label>
            <label className="field">
              GPA
              <input
                type="text"
                value={draft.education.gpa}
                onChange={(e) => updateEdu('gpa', e.target.value)}
              />
            </label>
          </div>

          <hr
            style={{
              width: '100%',
              border: 0,
              borderTop: '1px solid var(--border)',
              margin: '16px 0',
            }}
          />

          <div
            className="row"
            style={{ justifyContent: 'space-between', marginBottom: 10 }}
          >
            <h3 style={{ margin: 0, fontSize: 14 }}>Additional Education</h3>
            <button
              onClick={() =>
                setDraft({
                  ...draft,
                  educations: [
                    ...draft.educations,
                    {
                      id: crypto.randomUUID(),
                      school: '',
                      degree: '',
                      major: '',
                      startDate: '',
                      endDate: '',
                      isCurrent: false,
                      gpa: '',
                    },
                  ],
                })
              }
            >
              + Add Education
            </button>
          </div>

          {draft.educations.length === 0 && (
            <p className="muted" style={{ marginTop: 0 }}>
              No additional education entries yet. Click &ldquo;+ Add
              Education&rdquo; to add degrees or schools.
            </p>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {draft.educations.map((edu, index) => (
              <div
                key={edu.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius)',
                  padding: 12,
                  background: 'var(--bg)',
                }}
              >
                <div
                  className="row"
                  style={{ justifyContent: 'space-between', marginBottom: 10 }}
                >
                  <strong style={{ fontSize: 13 }}>
                    Education #{index + 1}
                  </strong>
                  <button
                    className="danger"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        educations: draft.educations.filter(
                          (item) => item.id !== edu.id,
                        ),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>

                <div className="grid-2">
                  <label className="field">
                    School / University
                    <input
                      type="text"
                      value={edu.school}
                      onChange={(e) => {
                        const next = [...draft.educations];
                        next[index] = { ...edu, school: e.target.value };
                        setDraft({ ...draft, educations: next });
                      }}
                    />
                  </label>
                  <label className="field">
                    Degree
                    <input
                      type="text"
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...draft.educations];
                        next[index] = { ...edu, degree: e.target.value };
                        setDraft({ ...draft, educations: next });
                      }}
                    />
                  </label>
                  <label className="field">
                    Major / Field of Study
                    <input
                      type="text"
                      value={edu.major}
                      onChange={(e) => {
                        const next = [...draft.educations];
                        next[index] = { ...edu, major: e.target.value };
                        setDraft({ ...draft, educations: next });
                      }}
                    />
                  </label>
                  <label className="field">
                    GPA
                    <input
                      type="text"
                      value={edu.gpa}
                      onChange={(e) => {
                        const next = [...draft.educations];
                        next[index] = { ...edu, gpa: e.target.value };
                        setDraft({ ...draft, educations: next });
                      }}
                    />
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={edu.isCurrent}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          const next = [...draft.educations];
                          next[index] = {
                            ...edu,
                            isCurrent: checked,
                            endDate: checked ? '' : edu.endDate,
                          };
                          setDraft({ ...draft, educations: next });
                        }}
                      />
                      Currently studying here
                    </label>
                  </div>
                  <div />
                  <label className="field">
                    Start Date
                    <input
                      type="month"
                      value={edu.startDate}
                      onChange={(e) => {
                        const next = [...draft.educations];
                        next[index] = { ...edu, startDate: e.target.value };
                        setDraft({ ...draft, educations: next });
                      }}
                    />
                  </label>
                  {!edu.isCurrent && (
                    <label className="field">
                      End Date
                      <input
                        type="month"
                        value={edu.endDate}
                        onChange={(e) => {
                          const next = [...draft.educations];
                          next[index] = { ...edu, endDate: e.target.value };
                          setDraft({ ...draft, educations: next });
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Files &amp; Documents (IndexedDB)</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Files are stored locally in IndexedDB and automatically attached to
            matching file upload inputs.
          </p>

          <div className="grid-2" style={{ marginBottom: 14 }}>
            <label className="field">
              Resume / CV
              <select
                value={draft.files.resumeFileId ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    files: {
                      ...draft.files,
                      resumeFileId: e.target.value || null,
                    },
                  })
                }
              >
                <option value="">None</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatBytes(f.size)})
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt"
                onChange={(e) => void handleFileUpload('resume', e)}
              />
            </label>

            <label className="field">
              Cover Letter File
              <select
                value={draft.files.coverLetterFileId ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    files: {
                      ...draft.files,
                      coverLetterFileId: e.target.value || null,
                    },
                  })
                }
              >
                <option value="">None</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatBytes(f.size)})
                  </option>
                ))}
              </select>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt"
                onChange={(e) => void handleFileUpload('coverLetter', e)}
              />
            </label>

            <label className="field">
              Portfolio / Work Sample File
              <select
                value={draft.files.portfolioFileId ?? ''}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    files: {
                      ...draft.files,
                      portfolioFileId: e.target.value || null,
                    },
                  })
                }
              >
                <option value="">None</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({formatBytes(f.size)})
                  </option>
                ))}
              </select>
              <input
                type="file"
                onChange={(e) => void handleFileUpload('portfolio', e)}
              />
            </label>
          </div>

          {files.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="muted">Stored Files ({files.length})</span>
              {files.map((f) => (
                <div key={f.id} className="file-row">
                  <span>
                    <strong>{f.name}</strong>{' '}
                    <span className="muted">
                      ({f.category}, {formatBytes(f.size)})
                    </span>
                  </span>
                  <button
                    className="danger"
                    onClick={() => void handleDeleteFile(f.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div
            className="row"
            style={{ justifyContent: 'space-between', marginBottom: 10 }}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              Custom Field Rules
            </h2>
            <button
              onClick={() =>
                setDraft({
                  ...draft,
                  customFields: [
                    ...draft.customFields,
                    { id: crypto.randomUUID(), keywords: '', value: '' },
                  ],
                })
              }
            >
              + Add Rule
            </button>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Match comma-separated keywords (e.g. <code>pronouns, gender</code>)
            against field labels or names. Custom rules run before built-in
            rules.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {draft.customFields.map((cf, index) => (
              <div key={cf.id} className="row">
                <input
                  type="text"
                  placeholder="Keywords (comma-separated)"
                  value={cf.keywords}
                  onChange={(e) => {
                    const next = [...draft.customFields];
                    next[index] = { ...cf, keywords: e.target.value };
                    setDraft({ ...draft, customFields: next });
                  }}
                />
                <input
                  type="text"
                  placeholder="Value to fill"
                  value={cf.value}
                  onChange={(e) => {
                    const next = [...draft.customFields];
                    next[index] = { ...cf, value: e.target.value };
                    setDraft({ ...draft, customFields: next });
                  }}
                />
                <button
                  className="danger"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      customFields: draft.customFields.filter(
                        (item) => item.id !== cf.id,
                      ),
                    })
                  }
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div
            className="row"
            style={{ justifyContent: 'space-between', marginBottom: 10 }}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              Application Tracker ({logs.length})
            </h2>
            {logs.length > 0 && (
              <button
                className="danger"
                onClick={() =>
                  void (async () => {
                    await clearApplicationLogs();
                    setLogs([]);
                  })()
                }
              >
                Clear History
              </button>
            )}
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Automatically logs forms you fill with QuickFill so you can track
            where you applied.
          </p>

          {logs.length === 0 ? (
            <p className="muted">No applications logged yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {logs.map((entry) => (
                <div key={entry.id} className="file-row">
                  <div style={{ minWidth: 0 }}>
                    <div>
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          color: 'var(--primary)',
                          fontWeight: 600,
                          textDecoration: 'none',
                        }}
                      >
                        {entry.pageTitle}
                      </a>
                    </div>
                    <div className="muted">
                      {new Date(entry.timestamp).toLocaleString()} &middot;{' '}
                      {entry.profileName} &middot; {entry.filledCount} fields,{' '}
                      {entry.filesAttachedCount} files
                    </div>
                  </div>
                  <button
                    className="danger"
                    onClick={() =>
                      void (async () => {
                        const next = await deleteApplicationLog(entry.id);
                        setLogs(next);
                      })()
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
