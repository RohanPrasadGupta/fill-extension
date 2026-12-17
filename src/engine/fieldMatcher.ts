import type { FileCategory, Profile } from '../types/profile';

export interface FieldSignals {
  tagName: string;
  inputType: string;
  name: string;
  id: string;
  placeholder: string;
  autocomplete: string;
  ariaLabel: string;
  labelText: string;
  accept: string;
}

export interface TextMatchResult {
  key: string;
  value: string;
}

interface BuiltinRule {
  key: string;
  autocomplete?: string[];
  inputTypes?: string[];
  patterns: RegExp[];
  getValue: (profile: Profile) => string;
}

const BUILTIN_RULES: BuiltinRule[] = [
  {
    key: 'personal.firstName',
    autocomplete: ['given-name'],
    patterns: [/\bfirst[\s_-]?name\b/, /\bgiven[\s_-]?name\b/, /\bfname\b/],
    getValue: (p) => p.personal.firstName,
  },
  {
    key: 'personal.lastName',
    autocomplete: ['family-name'],
    patterns: [
      /\blast[\s_-]?name\b/,
      /\bfamily[\s_-]?name\b/,
      /\bsurname\b/,
      /\blname\b/,
    ],
    getValue: (p) => p.personal.lastName,
  },
  {
    key: 'personal.fullName',
    autocomplete: ['name'],
    patterns: [
      /\bfull[\s_-]?name\b/,
      /\byour[\s_-]?name\b/,
      /\blegal[\s_-]?name\b/,
      /\bcandidate[\s_-]?name\b/,
      /^name$/,
    ],
    getValue: (p) =>
      p.personal.fullName ||
      [p.personal.firstName, p.personal.lastName].filter(Boolean).join(' '),
  },
  {
    key: 'personal.email',
    autocomplete: ['email'],
    inputTypes: ['email'],
    patterns: [/\be[\s_-]?mail\b/],
    getValue: (p) => p.personal.email,
  },
  {
    key: 'personal.phone',
    autocomplete: ['tel', 'tel-national'],
    inputTypes: ['tel'],
    patterns: [
      /\bphone\b/,
      /\bmobile\b/,
      /\btelephone\b/,
      /\bcell\b/,
      /\bcontact[\s_-]?number\b/,
    ],
    getValue: (p) => p.personal.phone,
  },
  {
    key: 'links.linkedin',
    patterns: [/\blinkedin\b/],
    getValue: (p) => p.links.linkedin,
  },
  {
    key: 'links.github',
    patterns: [/\bgithub\b/],
    getValue: (p) => p.links.github,
  },
  {
    key: 'links.portfolio',
    patterns: [/\bportfolio\b/],
    getValue: (p) => p.links.portfolio || p.links.website,
  },
  {
    key: 'links.twitter',
    patterns: [/\btwitter\b/, /\bx\.com\b/, /\bx[\s_-]?handle\b/],
    getValue: (p) => p.links.twitter,
  },
  {
    key: 'links.website',
    autocomplete: ['url'],
    patterns: [/\bwebsite\b/, /\bpersonal[\s_-]?site\b/, /\bhomepage\b/, /\burl\b/],
    getValue: (p) => p.links.website || p.links.portfolio,
  },
  {
    key: 'personal.street',
    autocomplete: ['street-address', 'address-line1'],
    patterns: [
      /\bstreet\b/,
      /\baddress[\s_-]?line[\s_-]?1\b/,
      /\bmailing[\s_-]?address\b/,
      /^address$/,
    ],
    getValue: (p) => p.personal.street,
  },
  {
    key: 'personal.city',
    autocomplete: ['address-level2'],
    patterns: [/\bcity\b/, /\btown\b/, /\blocation\b/],
    getValue: (p) => p.personal.city,
  },
  {
    key: 'personal.state',
    autocomplete: ['address-level1'],
    patterns: [/\bstate\b/, /\bprovince\b/, /\bregion\b/],
    getValue: (p) => p.personal.state,
  },
  {
    key: 'personal.postalCode',
    autocomplete: ['postal-code'],
    patterns: [/\bzip\b/, /\bpostal[\s_-]?code\b/, /\bpostcode\b/],
    getValue: (p) => p.personal.postalCode,
  },
  {
    key: 'personal.country',
    autocomplete: ['country', 'country-name'],
    patterns: [/\bcountry\b/, /\bnation\b/],
    getValue: (p) => p.personal.country,
  },
  {
    key: 'professional.currentTitle',
    autocomplete: ['organization-title'],
    patterns: [
      /\bcurrent[\s_-]?(job[\s_-]?)?title\b/,
      /\bjob[\s_-]?title\b/,
      /\brole\b/,
      /\bheadline\b/,
    ],
    getValue: (p) => p.professional.currentTitle,
  },
  {
    key: 'professional.currentCompany',
    autocomplete: ['organization'],
    patterns: [
      /\bcurrent[\s_-]?company\b/,
      /\bemployer\b/,
      /\borganization\b/,
      /\bcompany[\s_-]?name\b/,
    ],
    getValue: (p) => p.professional.currentCompany,
  },
  {
    key: 'professional.yearsOfExperience',
    patterns: [
      /\byears?[\s_-]?(of[\s_-]?)?experience\b/,
      /\bexperience[\s_-]?years\b/,
      /\btotal[\s_-]?experience\b/,
    ],
    getValue: (p) => p.professional.yearsOfExperience,
  },
  {
    key: 'professional.salaryExpectation',
    patterns: [
      /\bsalary\b/,
      /\bcompensation\b/,
      /\bdesired[\s_-]?pay\b/,
      /\bexpected[\s_-]?pay\b/,
    ],
    getValue: (p) => p.professional.salaryExpectation,
  },
  {
    key: 'professional.sponsorshipRequired',
    patterns: [/\bsponsor(ship)?\b/, /\bvisa\b/],
    getValue: (p) => p.professional.sponsorshipRequired,
  },
  {
    key: 'professional.workAuthorization',
    patterns: [
      /\bwork[\s_-]?authori[sz]ation\b/,
      /\bauthorized[\s_-]?to[\s_-]?work\b/,
      /\beligible[\s_-]?to[\s_-]?work\b/,
    ],
    getValue: (p) => p.professional.workAuthorization,
  },
  {
    key: 'education.school',
    patterns: [/\bschool\b/, /\buniversity\b/, /\bcollege\b/, /\binstitution\b/],
    getValue: (p) => p.education.school,
  },
  {
    key: 'education.degree',
    patterns: [/\bdegree\b/, /\beducation[\s_-]?level\b/],
    getValue: (p) => p.education.degree,
  },
  {
    key: 'education.major',
    patterns: [/\bmajor\b/, /\bfield[\s_-]?of[\s_-]?study\b/, /\bdiscipline\b/],
    getValue: (p) => p.education.major,
  },
  {
    key: 'education.graduationYear',
    patterns: [/\bgrad(uation)?[\s_-]?year\b/, /\bclass[\s_-]?of\b/],
    getValue: (p) => p.education.graduationYear,
  },
  {
    key: 'education.gpa',
    patterns: [/\bgpa\b/],
    getValue: (p) => p.education.gpa,
  },
  {
    key: 'professional.coverLetterText',
    patterns: [/\bcover[\s_-]?letter\b/],
    getValue: (p) => p.professional.coverLetterText,
  },
  {
    key: 'professional.summary',
    patterns: [
      /\bsummary\b/,
      /\babout[\s_-]?you(rself)?\b/,
      /\bbio\b/,
      /\badditional[\s_-]?information\b/,
      /\bwhy[\s_-]?do[\s_-]?you\b/,
    ],
    getValue: (p) => p.professional.summary,
  },
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

export function buildSignalText(signals: FieldSignals): string {
  return normalize(
    [
      signals.labelText,
      signals.ariaLabel,
      signals.placeholder,
      signals.name,
      signals.id,
    ]
      .filter(Boolean)
      .join(' '),
  );
}

/**
 * Matches a non-file form control against user custom fields first,
 * then built-in rules.
 */
export function matchTextField(
  signals: FieldSignals,
  profile: Profile,
): TextMatchResult | null {
  const combined = buildSignalText(signals);
  const auto = normalize(signals.autocomplete);
  const type = normalize(signals.inputType);

  // 1. User-defined custom fields take highest priority
  for (const custom of profile.customFields) {
    if (!custom.keywords.trim() || !custom.value.trim()) continue;
    const parts = custom.keywords
      .split(',')
      .map((k) => normalize(k))
      .filter(Boolean);
    for (const kw of parts) {
      if (combined.includes(kw)) {
        return { key: `custom:${kw}`, value: custom.value };
      }
    }
  }

  // 2. Built-in autocomplete exact match
  if (auto && auto !== 'off' && auto !== 'on') {
    for (const rule of BUILTIN_RULES) {
      if (rule.autocomplete?.includes(auto)) {
        const value = rule.getValue(profile).trim();
        if (value) return { key: rule.key, value };
      }
    }
  }

  // 3. Built-in input type match (email, tel)
  for (const rule of BUILTIN_RULES) {
    if (rule.inputTypes?.includes(type)) {
      const value = rule.getValue(profile).trim();
      if (value) return { key: rule.key, value };
    }
  }

  // 4. Built-in regex patterns against combined label/name/placeholder/id
  if (!combined) return null;
  for (const rule of BUILTIN_RULES) {
    if (rule.patterns.some((re) => re.test(combined))) {
      const value = rule.getValue(profile).trim();
      if (value) return { key: rule.key, value };
    }
  }

  return null;
}

/**
 * Classifies an <input type="file"> element into a FileCategory.
 */
export function matchFileField(signals: FieldSignals): FileCategory | null {
  const combined = buildSignalText(signals);
  if (/\bcover[\s_-]?letter\b/.test(combined)) {
    return 'coverLetter';
  }
  if (/\bportfolio\b|\bwork[\s_-]?sample\b/.test(combined)) {
    return 'portfolio';
  }
  if (
    /\bresume\b|\bcv\b|\bcurriculum[\s_-]?vitae\b|\battach\b|\bupload\b|\bdocument\b/.test(
      combined,
    ) ||
    signals.accept.includes('pdf') ||
    signals.accept.includes('doc')
  ) {
    return 'resume';
  }
  return 'resume';
}
