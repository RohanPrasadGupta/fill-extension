import { describe, expect, it } from 'vitest';
import { createEmptyProfile } from '../types/profile';
import {
  mergeExtractedIntoProfile,
  parseExtractedJson,
} from './cvExtractor';

describe('cvExtractor', () => {
  it('parses JSON wrapped in markdown code fences', () => {
    const raw = `Here is the extracted data:
\`\`\`json
{
  "personal": { "firstName": "Alex", "lastName": "Chen", "email": "alex@example.com" },
  "links": { "github": "https://github.com/alexchen" }
}
\`\`\``;

    const parsed = parseExtractedJson(raw);
    expect(parsed.personal?.firstName).toBe('Alex');
    expect(parsed.links?.github).toBe('https://github.com/alexchen');
  });

  it('merges extracted fields without wiping existing non-empty fields', () => {
    const profile = createEmptyProfile('Main');
    profile.personal.phone = '+1-555-9999';
    profile.professional.workAuthorization = 'Yes';

    const merged = mergeExtractedIntoProfile(profile, {
      personal: {
        firstName: 'Alex',
        lastName: 'Chen',
        phone: '',
      },
      education: {
        school: 'MIT',
        degree: 'B.S.',
      },
    });

    expect(merged.personal.firstName).toBe('Alex');
    expect(merged.personal.fullName).toBe('Alex Chen');
    expect(merged.personal.phone).toBe('+1-555-9999');
    expect(merged.professional.workAuthorization).toBe('Yes');
    expect(merged.education.school).toBe('MIT');
  });
});
