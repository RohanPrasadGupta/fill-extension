import { describe, expect, it } from 'vitest';
import { createEmptyProfile } from '../types/profile';
import {
  matchFileField,
  matchTextField,
  type FieldSignals,
} from './fieldMatcher';

function makeSignals(partial: Partial<FieldSignals>): FieldSignals {
  return {
    tagName: 'input',
    inputType: 'text',
    name: '',
    id: '',
    placeholder: '',
    autocomplete: '',
    ariaLabel: '',
    labelText: '',
    accept: '',
    ...partial,
  };
}

describe('fieldMatcher', () => {
  const profile = createEmptyProfile('Test');
  profile.personal.firstName = 'Jane';
  profile.personal.lastName = 'Doe';
  profile.personal.fullName = 'Jane Doe';
  profile.personal.email = 'jane@example.com';
  profile.personal.phone = '+1-555-0100';
  profile.personal.city = 'San Francisco';
  profile.links.linkedin = 'https://linkedin.com/in/janedoe';
  profile.links.github = 'https://github.com/janedoe';
  profile.professional.yearsOfExperience = '6';
  profile.customFields = [
    {
      id: '1',
      keywords: 'pronouns, preferred pronouns',
      value: 'she/her',
    },
  ];

  it('matches first and last name from label text', () => {
    expect(
      matchTextField(makeSignals({ labelText: 'First Name *' }), profile),
    ).toEqual({ key: 'personal.firstName', value: 'Jane' });

    expect(
      matchTextField(makeSignals({ name: 'last_name' }), profile),
    ).toEqual({ key: 'personal.lastName', value: 'Doe' });
  });

  it('matches email by input type even without label', () => {
    expect(
      matchTextField(makeSignals({ inputType: 'email' }), profile),
    ).toEqual({ key: 'personal.email', value: 'jane@example.com' });
  });

  it('matches LinkedIn and GitHub URLs', () => {
    expect(
      matchTextField(
        makeSignals({ placeholder: 'https://linkedin.com/in/...' }),
        profile,
      ),
    ).toEqual({
      key: 'links.linkedin',
      value: 'https://linkedin.com/in/janedoe',
    });

    expect(
      matchTextField(makeSignals({ ariaLabel: 'GitHub Profile' }), profile),
    ).toEqual({
      key: 'links.github',
      value: 'https://github.com/janedoe',
    });
  });

  it('prioritizes custom user fields over built-in rules', () => {
    expect(
      matchTextField(
        makeSignals({ labelText: 'What are your preferred pronouns?' }),
        profile,
      ),
    ).toEqual({ key: 'custom:pronouns', value: 'she/her' });
  });

  it('classifies file inputs into resume, coverLetter, and portfolio', () => {
    expect(
      matchFileField(
        makeSignals({ inputType: 'file', labelText: 'Upload Cover Letter' }),
      ),
    ).toBe('coverLetter');

    expect(
      matchFileField(
        makeSignals({ inputType: 'file', name: 'resume_file', accept: '.pdf' }),
      ),
    ).toBe('resume');

    expect(
      matchFileField(
        makeSignals({ inputType: 'file', ariaLabel: 'Portfolio PDF' }),
      ),
    ).toBe('portfolio');
  });
});
