import type {
  AiConfig,
  AiProvider,
  EducationEntry,
  Profile,
  WorkExperienceEntry,
} from '../types/profile';

export const PROVIDER_DEFAULTS: Record<
  AiProvider,
  { label: string; endpoint: string; modelPlaceholder: string; needsKey: boolean }
> = {
  local: {
    label: 'Local (Ollama / LM Studio)',
    endpoint: 'http://localhost:11434/v1/chat/completions',
    modelPlaceholder: 'llama3.2',
    needsKey: false,
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    endpoint: 'https://api.anthropic.com/v1/messages',
    modelPlaceholder: 'claude-sonnet-4-20250514',
    needsKey: true,
  },
  'openai-compatible': {
    label: 'OpenAI / Custom API',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    modelPlaceholder: 'gpt-4o-mini',
    needsKey: true,
  },
};

export interface ExtractedProfileData {
  personal?: Partial<Profile['personal']>;
  links?: Partial<Profile['links']>;
  professional?: Partial<Profile['professional']>;
  education?: Partial<Profile['education']>;
  workExperiences?: Array<Partial<WorkExperienceEntry>>;
  educations?: Array<Partial<EducationEntry>>;
}

const SYSTEM_PROMPT = `You are a resume/CV parser. Extract structured candidate information from the provided CV text.
Return ONLY valid JSON (no markdown, no explanation) matching this exact structure, using empty strings "" for any unknown fields and YYYY-MM format for dates (e.g. "2023-06"):
{
  "personal": {
    "firstName": "",
    "lastName": "",
    "fullName": "",
    "email": "",
    "phone": "",
    "street": "",
    "city": "",
    "state": "",
    "postalCode": "",
    "country": ""
  },
  "links": {
    "linkedin": "",
    "github": "",
    "portfolio": "",
    "website": "",
    "twitter": ""
  },
  "professional": {
    "currentTitle": "",
    "currentCompany": "",
    "yearsOfExperience": "",
    "summary": ""
  },
  "education": {
    "school": "",
    "degree": "",
    "major": "",
    "graduationYear": "",
    "gpa": ""
  },
  "workExperiences": [
    {
      "title": "",
      "company": "",
      "location": "",
      "startDate": "YYYY-MM",
      "endDate": "YYYY-MM or empty if current",
      "isCurrent": false,
      "description": ""
    }
  ],
  "educations": [
    {
      "school": "",
      "degree": "",
      "major": "",
      "startDate": "YYYY-MM",
      "endDate": "YYYY-MM or empty if current",
      "isCurrent": false,
      "gpa": ""
    }
  ]
}`;

export function parseExtractedJson(rawText: string): ExtractedProfileData {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI response did not contain a valid JSON object.');
  }
  const jsonStr = candidate.slice(start, end + 1);
  return JSON.parse(jsonStr) as ExtractedProfileData;
}

function mergeSection<T extends Record<string, string>>(
  base: T,
  incoming?: Partial<T>,
): T {
  if (!incoming) return base;
  const next = { ...base };
  for (const key of Object.keys(base) as Array<keyof T>) {
    const val = incoming[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      next[key] = val.trim() as T[keyof T];
    }
  }
  return next;
}

export function mergeExtractedIntoProfile(
  profile: Profile,
  extracted: ExtractedProfileData,
): Profile {
  const personal = mergeSection(profile.personal, extracted.personal);
  if (!personal.fullName && (personal.firstName || personal.lastName)) {
    personal.fullName = [personal.firstName, personal.lastName]
      .filter(Boolean)
      .join(' ');
  }

  const workExperiences: WorkExperienceEntry[] =
    Array.isArray(extracted.workExperiences) &&
    extracted.workExperiences.length > 0
      ? extracted.workExperiences.map((w) => {
          const isCurrent = Boolean(w.isCurrent);
          return {
            id: crypto.randomUUID(),
            title: (w.title ?? '').trim(),
            company: (w.company ?? '').trim(),
            location: (w.location ?? '').trim(),
            startDate: (w.startDate ?? '').trim(),
            endDate: isCurrent ? '' : (w.endDate ?? '').trim(),
            isCurrent,
            description: (w.description ?? '').trim(),
          };
        })
      : profile.workExperiences;

  const educations: EducationEntry[] =
    Array.isArray(extracted.educations) && extracted.educations.length > 0
      ? extracted.educations.map((ed) => {
          const isCurrent = Boolean(ed.isCurrent);
          return {
            id: crypto.randomUUID(),
            school: (ed.school ?? '').trim(),
            degree: (ed.degree ?? '').trim(),
            major: (ed.major ?? '').trim(),
            startDate: (ed.startDate ?? '').trim(),
            endDate: isCurrent ? '' : (ed.endDate ?? '').trim(),
            isCurrent,
            gpa: (ed.gpa ?? '').trim(),
          };
        })
      : profile.educations;

  return {
    ...profile,
    personal,
    links: mergeSection(profile.links, extracted.links),
    professional: mergeSection(profile.professional, extracted.professional),
    education: mergeSection(profile.education, extracted.education),
    workExperiences,
    educations,
    updatedAt: Date.now(),
  };
}

export async function extractProfileWithAi(
  cvText: string,
  config: AiConfig,
): Promise<ExtractedProfileData> {
  const endpoint = config.endpoint.trim();
  const model = config.model.trim();
  if (!endpoint) throw new Error('Please enter an API endpoint URL.');
  if (!model) throw new Error('Please enter a model name.');

  const truncatedCv = cvText.slice(0, 30000);
  const userPrompt = `Extract the candidate's details from this CV:\n\n${truncatedCv}`;

  if (config.provider === 'anthropic') {
    if (!config.apiKey.trim()) {
      throw new Error('Anthropic API key is required.');
    }
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': config.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Anthropic API error (${res.status}): ${errText}`);
    }

    const data = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text =
      data.content?.find((c) => c.type === 'text')?.text ?? '';
    return parseExtractedJson(text);
  }

  // Local (Ollama / LM Studio) or OpenAI-compatible API
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`AI API error (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    message?: { content?: string };
  };
  const text =
    data.choices?.[0]?.message?.content ?? data.message?.content ?? '';
  return parseExtractedJson(text);
}
