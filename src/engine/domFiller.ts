import { base64ToFile } from '../storage/fileStore';
import type {
  CapturedFieldRule,
  FileCategory,
  FillItemReport,
  FillResult,
  Profile,
  SerializedFile,
} from '../types/profile';
import {
  matchFileField,
  matchTextField,
  type FieldSignals,
} from './fieldMatcher';

const SKIPPED_INPUT_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'password',
]);

function isVisible(el: HTMLElement): boolean {
  if (el.getAttribute('type') === 'file') {
    // Many job boards visually hide <input type="file"> behind a custom dropzone button
    return !el.hasAttribute('disabled');
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (el.hasAttribute('disabled') || el.hasAttribute('readonly')) return false;
  return true;
}

export function getElementLabel(el: HTMLElement): string {
  const parts: string[] = [];

  if ('labels' in el) {
    const labels = (el as HTMLInputElement).labels;
    if (labels) {
      for (const lbl of Array.from(labels)) {
        if (lbl.textContent) parts.push(lbl.textContent.trim());
      }
    }
  }

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    for (const id of labelledBy.split(/\s+/)) {
      const target = document.getElementById(id);
      if (target?.textContent) parts.push(target.textContent.trim());
    }
  }

  if (parts.length === 0) {
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) {
      parts.push(parentLabel.textContent.trim());
    }
  }

  if (parts.length === 0) {
    const container = el.closest('div, fieldset, section, li, td');
    const nearbyLabel = container?.querySelector('label, legend');
    if (nearbyLabel?.textContent) {
      parts.push(nearbyLabel.textContent.trim());
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function extractSignals(el: HTMLElement): FieldSignals {
  return {
    tagName: el.tagName.toLowerCase(),
    inputType:
      el instanceof HTMLInputElement ? (el.type || 'text').toLowerCase() : '',
    name: el.getAttribute('name') || '',
    id: el.id || '',
    placeholder: el.getAttribute('placeholder') || '',
    autocomplete: el.getAttribute('autocomplete') || '',
    ariaLabel: el.getAttribute('aria-label') || '',
    labelText: getElementLabel(el),
    accept: el.getAttribute('accept') || '',
  };
}

export function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string,
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur', { bubbles: true }));
}

export function insertIntoActiveElement(value: string): boolean {
  const active = document.activeElement;
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement
  ) {
    setNativeValue(active, value);
    return true;
  }
  if (active instanceof HTMLElement && active.isContentEditable) {
    active.textContent = value;
    active.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }
  return false;
}

function setSelectValue(el: HTMLSelectElement, desired: string): boolean {
  const target = desired.toLowerCase().trim();
  if (!target) return false;

  const options = Array.from(el.options);
  const match =
    options.find((opt) => opt.value.toLowerCase().trim() === target) ||
    options.find((opt) => opt.text.toLowerCase().trim() === target) ||
    options.find((opt) => opt.text.toLowerCase().includes(target));

  if (!match) return false;

  const descriptor = Object.getOwnPropertyDescriptor(
    HTMLSelectElement.prototype,
    'value',
  );
  if (descriptor?.set) {
    descriptor.set.call(el, match.value);
  } else {
    el.value = match.value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function fillAriaCombobox(el: HTMLElement, desired: string): boolean {
  const target = desired.toLowerCase().trim();
  if (!target) return false;

  el.focus();
  el.click();

  if (el instanceof HTMLInputElement) {
    setNativeValue(el, desired);
  }

  const listboxId = el.getAttribute('aria-controls') || el.getAttribute('aria-owns');
  const container = listboxId ? document.getElementById(listboxId) : document;
  const options = Array.from(
    (container || document).querySelectorAll<HTMLElement>('[role="option"]'),
  );
  const match =
    options.find((opt) => opt.textContent?.toLowerCase().trim() === target) ||
    options.find((opt) => opt.textContent?.toLowerCase().includes(target));

  if (match) {
    match.click();
    return true;
  }
  return false;
}

function attachFileToInput(
  input: HTMLInputElement,
  serialized: SerializedFile,
): boolean {
  try {
    const file = base64ToFile(serialized);
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);
    input.files = dataTransfer.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  } catch {
    return false;
  }
}

function highlightElement(el: HTMLElement): void {
  const prevOutline = el.style.outline;
  const prevTransition = el.style.transition;
  el.style.transition = 'outline 0.2s ease';
  el.style.outline = '2px solid #2563eb';
  window.setTimeout(() => {
    el.style.outline = prevOutline;
    el.style.transition = prevTransition;
  }, 1800);
}

function collectElements<T extends HTMLElement>(
  root: Document | ShadowRoot,
  selector: string,
): T[] {
  const results: T[] = Array.from(root.querySelectorAll<T>(selector));
  const allNodes = root.querySelectorAll('*');
  for (const node of Array.from(allNodes)) {
    if (node.shadowRoot) {
      results.push(...collectElements<T>(node.shadowRoot, selector));
    }
  }
  return results;
}

function resolveMultiEntryValue(
  key: string,
  occurrenceIndex: number,
  profile: Profile,
): string | null {
  const work = profile.workExperiences[occurrenceIndex];
  const edu = profile.educations[occurrenceIndex];

  if (key === 'professional.currentTitle' && work?.title) return work.title;
  if (key === 'professional.currentCompany' && work?.company) return work.company;
  if (key === 'education.school' && edu?.school) return edu.school;
  if (key === 'education.degree' && edu?.degree) return edu.degree;
  if (key === 'education.major' && edu?.major) return edu.major;
  if (key === 'education.gpa' && edu?.gpa) return edu.gpa;
  return null;
}

export function fillDocument(
  profile: Profile,
  files: Partial<Record<FileCategory, SerializedFile>>,
  options: { overwriteExisting: boolean; highlightFilled: boolean },
): FillResult {
  const elements = collectElements<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >(document, 'input, textarea, select');
  const items: FillItemReport[] = [];
  const keyCounts = new Map<string, number>();
  let filledCount = 0;
  let filesAttachedCount = 0;
  let skippedCount = 0;

  for (const el of elements) {
    if (!isVisible(el)) continue;

    const signals = extractSignals(el);
    if (
      el instanceof HTMLInputElement &&
      SKIPPED_INPUT_TYPES.has(signals.inputType)
    ) {
      continue;
    }

    const displayLabel =
      signals.labelText ||
      signals.ariaLabel ||
      signals.placeholder ||
      signals.name ||
      signals.id ||
      signals.inputType;

    // File inputs
    if (el instanceof HTMLInputElement && signals.inputType === 'file') {
      if (!options.overwriteExisting && el.files && el.files.length > 0) {
        skippedCount++;
        continue;
      }
      const category = matchFileField(signals);
      const fileData = (category && files[category]) || files.resume;
      if (fileData && attachFileToInput(el, fileData)) {
        filesAttachedCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: `file:${fileData.category}`,
          kind: 'file',
        });
        if (options.highlightFilled) highlightElement(el);
      } else {
        skippedCount++;
      }
      continue;
    }

    // Radio buttons & checkboxes
    if (
      el instanceof HTMLInputElement &&
      (signals.inputType === 'radio' || signals.inputType === 'checkbox')
    ) {
      // Handle "Currently work here" checkbox for workExperiences
      const lowerLabel = displayLabel.toLowerCase();
      if (
        signals.inputType === 'checkbox' &&
        /currently\s+(work|in\s+this\s+position|employed)/.test(lowerLabel)
      ) {
        const idx = keyCounts.get('work.isCurrent') ?? 0;
        keyCounts.set('work.isCurrent', idx + 1);
        const work = profile.workExperiences[idx];
        if (work?.isCurrent && !el.checked) {
          el.click();
          filledCount++;
          items.push({
            fieldLabel: displayLabel,
            matchedKey: `workExperiences[${idx}].isCurrent`,
            kind: 'checkbox',
          });
          if (options.highlightFilled) highlightElement(el);
        }
        continue;
      }

      const match = matchTextField(signals, profile);
      if (!match) continue;
      const desired = match.value.toLowerCase().trim();
      const elVal = (el.value || '').toLowerCase().trim();
      const shouldCheck =
        desired === elVal ||
        (['yes', 'true', '1'].includes(desired) &&
          ['yes', 'true', '1', 'on'].includes(elVal));
      if (shouldCheck && !el.checked) {
        el.click();
        filledCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: match.key,
          kind: signals.inputType === 'radio' ? 'radio' : 'checkbox',
        });
        if (options.highlightFilled) highlightElement(el);
      }
      continue;
    }

    // Select dropdowns
    if (el instanceof HTMLSelectElement) {
      const match = matchTextField(signals, profile);
      if (!match) continue;
      if (!options.overwriteExisting && el.selectedIndex > 0) {
        skippedCount++;
        continue;
      }
      const occIdx = keyCounts.get(match.key) ?? 0;
      keyCounts.set(match.key, occIdx + 1);
      const finalValue =
        resolveMultiEntryValue(match.key, occIdx, profile) ?? match.value;

      if (setSelectValue(el, finalValue)) {
        filledCount++;
        items.push({
          fieldLabel: displayLabel,
          matchedKey: match.key,
          kind: 'select',
        });
        if (options.highlightFilled) highlightElement(el);
      } else {
        skippedCount++;
      }
      continue;
    }

    // Text inputs & textareas (including start/end date inputs)
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (!options.overwriteExisting && el.value.trim().length > 0) {
        skippedCount++;
        continue;
      }

      // Check for Start Date / End Date fields tied to workExperiences
      const lower = displayLabel.toLowerCase();
      if (/\bstart[\s_-]?date\b|\bfrom[\s_-]?date\b/.test(lower)) {
        const idx = keyCounts.get('work.startDate') ?? 0;
        keyCounts.set('work.startDate', idx + 1);
        const startVal = profile.workExperiences[idx]?.startDate;
        if (startVal) {
          setNativeValue(el, startVal);
          filledCount++;
          items.push({
            fieldLabel: displayLabel,
            matchedKey: `workExperiences[${idx}].startDate`,
            kind: 'text',
          });
          if (options.highlightFilled) highlightElement(el);
          continue;
        }
      }
      if (/\bend[\s_-]?date\b|\bto[\s_-]?date\b/.test(lower)) {
        const idx = keyCounts.get('work.endDate') ?? 0;
        keyCounts.set('work.endDate', idx + 1);
        const work = profile.workExperiences[idx];
        if (work && !work.isCurrent && work.endDate) {
          setNativeValue(el, work.endDate);
          filledCount++;
          items.push({
            fieldLabel: displayLabel,
            matchedKey: `workExperiences[${idx}].endDate`,
            kind: 'text',
          });
          if (options.highlightFilled) highlightElement(el);
          continue;
        }
      }

      const match = matchTextField(signals, profile);
      if (!match) continue;

      const occIdx = keyCounts.get(match.key) ?? 0;
      keyCounts.set(match.key, occIdx + 1);
      const finalValue =
        resolveMultiEntryValue(match.key, occIdx, profile) ?? match.value;

      setNativeValue(el, finalValue);
      filledCount++;
      items.push({
        fieldLabel: displayLabel,
        matchedKey: match.key,
        kind: 'text',
      });
      if (options.highlightFilled) highlightElement(el);
    }
  }

  // Custom ARIA dropdowns / comboboxes (Greenhouse, Lever, Ashby, Workday)
  const comboboxes = collectElements<HTMLElement>(
    document,
    '[role="combobox"], [aria-haspopup="listbox"]',
  );
  for (const combo of comboboxes) {
    if (!isVisible(combo)) continue;
    if (combo instanceof HTMLSelectElement) continue;
    const signals = extractSignals(combo);
    const match = matchTextField(signals, profile);
    if (!match) continue;
    if (fillAriaCombobox(combo, match.value)) {
      filledCount++;
      items.push({
        fieldLabel: signals.labelText || signals.ariaLabel || match.key,
        matchedKey: match.key,
        kind: 'select',
      });
      if (options.highlightFilled) highlightElement(combo);
    }
  }

  return {
    filledCount,
    filesAttachedCount,
    skippedCount,
    items,
  };
}

/**
 * Captures filled text/textarea/select fields from the current page so the user
 * can save them as Custom Field Rules ("Learn from Page").
 */
export function captureFilledFields(): CapturedFieldRule[] {
  const elements = collectElements<
    HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  >(document, 'input, textarea, select');
  const seen = new Set<string>();
  const captured: CapturedFieldRule[] = [];

  for (const el of elements) {
    if (!isVisible(el)) continue;
    if (
      el instanceof HTMLInputElement &&
      (SKIPPED_INPUT_TYPES.has(el.type.toLowerCase()) ||
        el.type === 'file' ||
        el.type === 'checkbox' ||
        el.type === 'radio')
    ) {
      continue;
    }

    const value =
      el instanceof HTMLSelectElement
        ? el.options[el.selectedIndex]?.text?.trim() || el.value.trim()
        : el.value.trim();

    if (!value) continue;

    const label =
      getElementLabel(el) ||
      el.getAttribute('aria-label') ||
      el.getAttribute('placeholder') ||
      el.getAttribute('name') ||
      '';

    const cleanLabel = label.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    if (!cleanLabel || cleanLabel.length > 80) continue;

    const dedupeKey = cleanLabel.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    captured.push({ label: cleanLabel, value });
  }

  return captured;
}
