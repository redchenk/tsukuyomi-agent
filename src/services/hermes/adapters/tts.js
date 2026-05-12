function trimText(value) {
  return String(value ?? '').trim();
}

function normalizeTtsProvider(provider) {
  const raw = trimText(provider).toLowerCase().replace(/[\s_]+/g, '-');
  if (!raw) return 'mimo';
  if (raw === 'openai-compatible') return 'openai-compatible';
  if (raw === 'gpt-sovits' || raw === 'gpt-sovits-local') return 'gpt-sovits';
  return raw;
}

export function buildTtsProfile(settings = {}) {
  const provider = normalizeTtsProvider(settings.provider);
  const useProxy = provider === 'gpt-sovits' ? false : Boolean(settings.useProxy);

  return {
    enabled: Boolean(settings.enabled),
    provider,
    apiUrl: trimText(settings.apiUrl),
    apiKey: trimText(settings.apiKey),
    model: trimText(settings.model),
    voice: trimText(settings.voice),
    refAudioPath: trimText(settings.refAudioPath),
    promptText: trimText(settings.promptText),
    textLang: trimText(settings.textLang) || 'auto',
    promptLang: trimText(settings.promptLang) || 'ja',
    gptWeightPath: trimText(settings.gptWeightPath),
    sovitsWeightPath: trimText(settings.sovitsWeightPath),
    useProxy,
    localGptSovits: provider === 'gpt-sovits' && !useProxy
  };
}

export function buildTtsBridgeState(settings = {}) {
  const profile = buildTtsProfile(settings);
  return {
    provider: profile.provider,
    enabled: profile.enabled,
    mode: profile.localGptSovits ? 'local-gpt-sovits' : 'provider',
    keepsPlaybackInFrontend: true,
    apiUrl: profile.apiUrl,
    apiKeyPresent: Boolean(profile.apiKey),
    voice: profile.voice,
    textLang: profile.textLang,
    promptLang: profile.promptLang
  };
}
