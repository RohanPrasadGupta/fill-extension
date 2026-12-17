export type FileCategory = 'resume' | 'coverLetter' | 'portfolio' | 'other';

export interface StoredFileMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: FileCategory;
  updatedAt: number;
}

export interface StoredFileRecord extends StoredFileMeta {
  blob: Blob;
}

export interface SerializedFile {
  id: string;
  name: string;
  mimeType: string;
  category: FileCategory;
  base64: string;
}

export interface CustomField {
  id: string;
  /** Comma-separated keywords or regex pattern matched against field labels/names */
  keywords: string;
  value: string;
}

export interface WorkExperienceEntry {
  id: string;
  title: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  description: string;
}

export interface EducationEntry {
  id: string;
  school: string;
  degree: string;
  major: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  gpa: string;
}

export interface Profile {
  id: string;
  name: string;
  personal: {
    firstName: string;
    lastName: string;
    fullName: string;
    email: string;
    phone: string;
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  links: {
    linkedin: string;
    github: string;
    portfolio: string;
    website: string;
    twitter: string;
  };
  professional: {
    currentTitle: string;
    currentCompany: string;
    yearsOfExperience: string;
    salaryExpectation: string;
    workAuthorization: string;
    sponsorshipRequired: string;
    summary: string;
    coverLetterText: string;
  };
  education: {
    school: string;
    degree: string;
    major: string;
    graduationYear: string;
    gpa: string;
  };
  workExperiences: WorkExperienceEntry[];
  educations: EducationEntry[];
  files: {
    resumeFileId: string | null;
    coverLetterFileId: string | null;
    portfolioFileId: string | null;
  };
  customFields: CustomField[];
  updatedAt: number;
}

export type AiProvider = 'local' | 'anthropic' | 'openai-compatible';

export interface AiConfig {
  provider: AiProvider;
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface ExtensionSettings {
  activeProfileId: string | null;
  overwriteExisting: boolean;
  highlightFilled: boolean;
  showFloatingButton: boolean;
  ai: AiConfig;
}

export interface ApplicationLogEntry {
  id: string;
  url: string;
  pageTitle: string;
  profileName: string;
  filledCount: number;
  filesAttachedCount: number;
  timestamp: number;
}

export interface CapturedFieldRule {
  label: string;
  value: string;
}

export interface FillItemReport {
  fieldLabel: string;
  matchedKey: string;
  kind: 'text' | 'select' | 'radio' | 'checkbox' | 'file';
}

export interface FillResult {
  filledCount: number;
  filesAttachedCount: number;
  skippedCount: number;
  items: FillItemReport[];
  error?: string;
}

export type ExtensionMessage =
  | {
      type: 'FILL_ACTIVE_TAB';
      profileId?: string;
      overwriteExisting?: boolean;
      highlightFilled?: boolean;
    }
  | {
      type: 'EXECUTE_FILL';
      profile: Profile;
      files: Partial<Record<FileCategory, SerializedFile>>;
      overwriteExisting: boolean;
      highlightFilled: boolean;
    }
  | {
      type: 'AI_ANSWER_QUESTION';
      question: string;
      pageContext: string;
    }
  | {
      type: 'CAPTURE_PAGE_RULES';
    }
  | {
      type: 'INSERT_VALUE_INTO_ACTIVE';
      value: string;
    };

export function createEmptyProfile(name = 'Default Profile'): Profile {
  return {
    id: crypto.randomUUID(),
    name,
    personal: {
      firstName: '',
      lastName: '',
      fullName: '',
      email: '',
      phone: '',
      street: '',
      city: '',
      state: '',
      postalCode: '',
      country: '',
    },
    links: {
      linkedin: '',
      github: '',
      portfolio: '',
      website: '',
      twitter: '',
    },
    professional: {
      currentTitle: '',
      currentCompany: '',
      yearsOfExperience: '',
      salaryExpectation: '',
      workAuthorization: '',
      sponsorshipRequired: '',
      summary: '',
      coverLetterText: '',
    },
    education: {
      school: '',
      degree: '',
      major: '',
      graduationYear: '',
      gpa: '',
    },
    workExperiences: [],
    educations: [],
    files: {
      resumeFileId: null,
      coverLetterFileId: null,
      portfolioFileId: null,
    },
    customFields: [],
    updatedAt: Date.now(),
  };
}
