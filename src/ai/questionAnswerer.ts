import type { AiConfig, Profile } from '../types/profile';

export async function answerQuestionWithAi(
  question: string,
  pageContext: string,
  profile: Profile,
  config: AiConfig,
): Promise<string> {
  const endpoint = config.endpoint.trim();
  const model = config.model.trim();
  if (!endpoint) throw new Error('AI endpoint URL is not configured.');
  if (!model) throw new Error('AI model name is not configured.');

  const profileSummary = JSON.stringify(
    {
      personal: {
        name: profile.personal.fullName,
        city: profile.personal.city,
        country: profile.personal.country,
      },
      professional: profile.professional,
      education: profile.education,
      workExperiences: profile.workExperiences,
      educations: profile.educations,
      links: profile.links,
    },
    null,
    2,
  );

  const systemPrompt =
    'You are helping a candidate fill out a job or online application form. Write a concise, natural, first-person answer to the application question based strictly on the candidate profile and page context. Return ONLY the answer text—no preamble, no quotes, no markdown.';

  const userPrompt = `Question / Field Label:\n${question}\n\nPage Context (excerpt):\n${pageContext.slice(0, 3000)}\n\nCandidate Profile:\n${profileSummary.slice(0, 6000)}`;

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
        max_tokens: 600,
        system: systemPrompt,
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
    return (data.content?.find((c) => c.type === 'text')?.text ?? '').trim();
  }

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
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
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
  const raw =
    data.choices?.[0]?.message?.content ?? data.message?.content ?? '';
  // Strip <think>...</think> blocks if a reasoning model like qwen3 emits them
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!cleaned) {
    throw new Error('Model returned an empty answer. Try llama3.1:8b or check your model name.');
  }
  return cleaned;
}
