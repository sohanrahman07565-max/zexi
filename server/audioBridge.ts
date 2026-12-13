import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory } from '@google/genai';
import { AIConfig, AIMemoryEntry, AIProviderConfig, ItemRecord } from './storage';
import {
  AIAgentTurnResult,
  AIConversationTurn,
  AIPhase,
  AIToolExecutor,
  AIUserProfile,
  ExecutedToolRecord,
  auditPostToolReplyGrounding,
  buildNonAdminRefusalMessage,
  buildSourceCodeBoundaryMessage,
  buildSystemInstruction,
  createDefaultCatalogToolExecutor,
  formatDeterministicGroundedSummary,
  getActiveConfirmedProviders,
  inferDeterministicAdminLookupTool,
  isBotSourceCodeMutationRequest,
  isExplicitAdminPrivilegeRequest,
  isFalseAdminRefusalReply,
  isStallingOrPlaceholderReply,
  isValidExternalAiBaseUrl,
  parseAIJsonPayload,
  sanitizeOutboundAIText
} from './aiAgent';

const execFileAsync = promisify(execFile);

export interface PreparedAudioPayload {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  convertedByFfmpeg: boolean;
}

export interface TranscriptionResult {
  ok: boolean;
  transcript: string;
  methodUsed?: string;
  error?: string;
}

export interface AudioBridgeDeps {
  convertAudio?: (inputBuffer: Buffer, fileName: string, mimeType: string) => Promise<PreparedAudioPayload>;
  callNativeAudioGemini?: (params: {
    apiKey: string;
    model: string;
    systemInstruction: string;
    history: AIConversationTurn[];
    audio: PreparedAudioPayload;
    caption?: string;
  }) => Promise<string>;
  callWhisperEndpoint?: (params: {
    endpoint: string;
    apiKey?: string;
    model: string;
    audio: PreparedAudioPayload;
  }) => Promise<string>;
  callGeminiTranscribe?: (params: {
    apiKey: string;
    model: string;
    audio: PreparedAudioPayload;
  }) => Promise<string>;
  callLocalCliTranscribe?: (audio: PreparedAudioPayload) => Promise<string>;
  executeTool?: AIToolExecutor;
  onPhaseChange?: (phase: AIPhase) => Promise<void> | void;
  onProviderStatus?: (providerId: string, status: { ok: boolean; error?: string }) => Promise<void> | void;
}

function inferInputExtension(fileName?: string, mimeType?: string): string {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (ext && /^\.[a-z0-9]{2,6}$/.test(ext)) return ext;
  const cleanMime = String(mimeType || '').toLowerCase();
  if (cleanMime.includes('ogg') || cleanMime.includes('opus')) return '.ogg';
  if (cleanMime.includes('wav')) return '.wav';
  if (cleanMime.includes('m4a') || cleanMime.includes('mp4')) return '.m4a';
  if (cleanMime.includes('webm')) return '.webm';
  if (cleanMime.includes('flac')) return '.flac';
  return '.mp3';
}

export function normalizeSttEndpointUrl(raw?: string): string {
  const clean = String(raw || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/\/audio\/transcriptions$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/audio/transcriptions`;
  return clean;
}

/**
 * Converts Telegram voice/audio (such as .ogg opus) into mono 16kHz MP3 via ffmpeg
 * so both speech-to-text APIs and multimodal AI models can consume it reliably.
 * Falls back gracefully to original audio if ffmpeg is unavailable or fails.
 */
export async function convertAudioBufferWithFfmpeg(
  inputBuffer: Buffer,
  fileName: string = 'voice.ogg',
  mimeType: string = 'audio/ogg'
): Promise<PreparedAudioPayload> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('Audio buffer is empty');
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-audio-'));
  const inputExt = inferInputExtension(fileName, mimeType);
  const inputPath = path.join(tmpDir, `input${inputExt}`);
  const outputPath = path.join(tmpDir, 'converted.mp3');

  try {
    await fs.writeFile(inputPath, inputBuffer);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inputPath, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '64k', '-f', 'mp3', outputPath],
      { timeout: 20000 }
    );
    const outBuf = await fs.readFile(outputPath);
    if (outBuf && outBuf.length > 0) {
      return {
        buffer: outBuf,
        mimeType: 'audio/mpeg',
        fileName: 'voice.mp3',
        convertedByFfmpeg: true
      };
    }
  } catch {
    // Graceful fallback to original downloaded audio payload
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }

  return {
    buffer: inputBuffer,
    mimeType: mimeType || (inputExt === '.ogg' ? 'audio/ogg' : 'audio/mpeg'),
    fileName: fileName || `audio${inputExt}`,
    convertedByFfmpeg: false
  };
}

export function providerSupportsNativeAudio(provider: AIProviderConfig): boolean {
  if (!provider || provider.enabled === false || !provider.confirmed || !provider.apiKey?.trim()) {
    return false;
  }
  if (provider.provider === 'gemini') {
    const model = String(provider.model || '').toLowerCase();
    // All modern Gemini 3/4/Flash/Hydrogen/Live models accept inline audio cleanly
    return !model.includes('image') && !model.includes('tts') && !model.includes('embedding');
  }
  return false;
}

async function defaultCallNativeAudioGemini(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  history: AIConversationTurn[];
  audio: PreparedAudioPayload;
  caption?: string;
}): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const userPrompt = params.caption?.trim()
    ? `${params.caption.trim()}\n\nListen to the attached voice/audio message and answer the user's request.`
    : 'Listen to the attached voice/audio message carefully and respond directly to the user.';

  const contents = [
    ...params.history.slice(-8).map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text }]
    })),
    {
      role: 'user',
      parts: [
        {
          inlineData: {
            mimeType: params.audio.mimeType,
            data: params.audio.buffer.toString('base64')
          }
        },
        { text: userPrompt }
      ]
    }
  ];

  const response = await ai.models.generateContent({
    model: params.model || 'gemini-4-hydrogen',
    contents,
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      safetySettings: [
        { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
        { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
        { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
        { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }
      ]
    }
  });

  const text = typeof response?.text === 'string' ? response.text.trim() : '';
  if (!text) throw new Error('Empty native audio response from Gemini');
  return text;
}

async function defaultCallWhisperEndpoint(params: {
  endpoint: string;
  apiKey?: string;
  model: string;
  audio: PreparedAudioPayload;
}): Promise<string> {
  if (!params.endpoint || !isValidExternalAiBaseUrl(params.endpoint)) {
    throw new Error('Invalid speech-to-text endpoint URL');
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.audio.buffer)], {
    type: params.audio.mimeType || 'audio/mpeg'
  });
  form.append('file', blob, params.audio.fileName || 'voice.mp3');
  form.append('model', params.model || 'whisper-1');
  form.append('response_format', 'json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const headers: Record<string, string> = {};
    if (params.apiKey?.trim()) {
      headers.Authorization = `Bearer ${params.apiKey.trim()}`;
    }
    const res = await fetch(params.endpoint, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180) || res.statusText}`);
    }
    const rawBody = await res.text();
    try {
      const json = JSON.parse(rawBody);
      const t = String(json?.text || json?.transcript || '').trim();
      if (!t) throw new Error('Empty transcript');
      return t;
    } catch {
      const plain = rawBody.trim();
      if (!plain) throw new Error('Empty transcript');
      return plain;
    }
  } finally {
    clearTimeout(timer);
  }
}

async function defaultCallGeminiTranscribe(params: {
  apiKey: string;
  model: string;
  audio: PreparedAudioPayload;
}): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });

  const response = await ai.models.generateContent({
    model: params.model || 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.audio.mimeType,
            data: params.audio.buffer.toString('base64')
          }
        },
        {
          text: 'Transcribe all spoken words from this audio accurately into plain text. Return only the spoken transcript with no extra commentary.'
        }
      ]
    }
  });

  const text = typeof response?.text === 'string' ? response.text.trim() : '';
  if (!text) throw new Error('Empty transcript from Gemini transcription');
  return text;
}

async function defaultCallLocalCliTranscribe(audio: PreparedAudioPayload): Promise<string> {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-cli-stt-'));
  const ext = inferInputExtension(audio.fileName, audio.mimeType);
  const inputPath = path.join(tmpDir, `audio${ext}`);

  try {
    await fs.writeFile(inputPath, audio.buffer);

    const envBin = String(process.env.STT_CLI_BIN || '').trim();
    const candidates: Array<{ bin: string; args: string[] }> = [];
    if (envBin && /^[a-zA-Z0-9_./-]+$/.test(envBin)) {
      candidates.push({ bin: envBin, args: [inputPath] });
    }
    candidates.push(
      { bin: 'whisper', args: [inputPath, '--model', 'tiny', '--output_format', 'txt', '--output_dir', tmpDir] },
      { bin: 'whisper-cli', args: ['-f', inputPath, '-nt'] }
    );

    for (const candidate of candidates) {
      try {
        const { stdout } = await execFileAsync(candidate.bin, candidate.args, { timeout: 30000 });
        const txtPath = path.join(tmpDir, 'audio.txt');
        const fromFile = await fs.readFile(txtPath, 'utf8').catch(() => '');
        const text = (fromFile || stdout || '').trim();
        if (text) return text;
      } catch {
        continue;
      }
    }
    throw new Error('No local CLI speech-to-text binary available');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Transcribes extracted audio buffer to plain text using configured STT endpoints,
 * existing Whisper/Gemini provider keys, or local CLI transcriber if available.
 */
export async function transcribeAudioToText(params: {
  aiConfig: AIConfig;
  audio: PreparedAudioPayload;
  deps?: AudioBridgeDeps;
}): Promise<TranscriptionResult> {
  const { aiConfig, audio, deps } = params;
  const whisperCall = deps?.callWhisperEndpoint || defaultCallWhisperEndpoint;
  const geminiCall = deps?.callGeminiTranscribe || defaultCallGeminiTranscribe;
  const cliCall = deps?.callLocalCliTranscribe || defaultCallLocalCliTranscribe;

  const attempts: string[] = [];

  // 1. Explicit configured STT endpoint in AI Management or environment
  const configuredEndpoint = normalizeSttEndpointUrl(aiConfig.sttEndpoint || process.env.STT_API_URL);
  const configuredKey = String(aiConfig.sttApiKey || process.env.STT_API_KEY || '').trim();
  const configuredModel = String(aiConfig.sttModel || process.env.STT_MODEL || 'whisper-1').trim();
  if (configuredEndpoint && isValidExternalAiBaseUrl(configuredEndpoint)) {
    try {
      const text = await whisperCall({
        endpoint: configuredEndpoint,
        apiKey: configuredKey || undefined,
        model: configuredModel,
        audio
      });
      if (text.trim()) {
        return { ok: true, transcript: text.trim(), methodUsed: `Custom STT (${configuredModel})` };
      }
    } catch (err: any) {
      attempts.push(`Custom STT: ${err?.message || 'failed'}`);
    }
  }

  // 2. Active/configured Groq or OpenAI Whisper-capable keys already configured in AI Management
  const configuredProviders = (aiConfig.providers || [])
    .filter((p) => p && p.enabled !== false && p.confirmed === true && Boolean(p.apiKey?.trim()))
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));

  for (const p of configuredProviders) {
    if (p.provider === 'groq') {
      try {
        const text = await whisperCall({
          endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
          apiKey: p.apiKey,
          model: 'whisper-large-v3-turbo',
          audio
        });
        if (text.trim()) {
          return { ok: true, transcript: text.trim(), methodUsed: `${p.name} (Groq Whisper)` };
        }
      } catch (err: any) {
        attempts.push(`${p.name}: ${err?.message || 'failed'}`);
      }
    } else if (p.provider === 'openai') {
      try {
        const text = await whisperCall({
          endpoint: 'https://api.openai.com/v1/audio/transcriptions',
          apiKey: p.apiKey,
          model: 'whisper-1',
          audio
        });
        if (text.trim()) {
          return { ok: true, transcript: text.trim(), methodUsed: `${p.name} (OpenAI Whisper)` };
        }
      } catch (err: any) {
        attempts.push(`${p.name}: ${err?.message || 'failed'}`);
      }
    }
  }

  // 3. Gemini Audio Transcription via configured Gemini key(s) or environment GEMINI_API_KEY
  const geminiKeys: Array<{ label: string; key: string }> = configuredProviders
    .filter((p) => p.provider === 'gemini')
    .map((p) => ({ label: p.name, key: p.apiKey }));

  const envGeminiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (envGeminiKey && !envGeminiKey.includes('MY_GEMINI_API_KEY') && !geminiKeys.some((g) => g.key === envGeminiKey)) {
    geminiKeys.push({ label: 'Environment Gemini', key: envGeminiKey });
  }

  for (const gk of geminiKeys) {
    for (const sttModel of ['gemini-3.5-transcribe', 'gemini-4-hydrogen']) {
      try {
        const text = await geminiCall({
          apiKey: gk.key,
          model: sttModel,
          audio
        });
        if (text.trim()) {
          return { ok: true, transcript: text.trim(), methodUsed: `${gk.label} (${sttModel})` };
        }
      } catch (err: any) {
        attempts.push(`${gk.label} ${sttModel}: ${err?.message || 'failed'}`);
      }
    }
  }

  // 4. Local CLI transcriber fallback if installed on VPS
  try {
    const cliText = await cliCall(audio);
    if (cliText.trim()) {
      return { ok: true, transcript: cliText.trim(), methodUsed: 'Local CLI Transcriber' };
    }
  } catch (err: any) {
    attempts.push(`Local CLI: ${err?.message || 'unavailable'}`);
  }

  return {
    ok: false,
    transcript: '',
    error: attempts.length > 0 ? attempts.join(' | ').slice(0, 300) : 'No transcription engine available'
  };
}

/**
 * Attempts direct native audio turn ONLY when the primary active provider supports native audio;
 * otherwise returns null so the caller executes speech-to-text transcription and runs the text AI Agent pipeline.
 */
export async function tryDirectNativeAudioTurn(params: {
  aiConfig: AIConfig;
  user: AIUserProfile;
  history: AIConversationTurn[];
  items: ItemRecord[];
  audio: PreparedAudioPayload;
  caption?: string;
  botUsername?: string;
  botTitle?: string;
  chatType?: 'private' | 'group';
  memoryEntries?: AIMemoryEntry[];
  totalRetainedMemory?: number;
  memoryRetentionDays?: number;
  botDocsText?: string;
  deps?: AudioBridgeDeps;
}): Promise<AIAgentTurnResult | null> {
  const {
    aiConfig,
    user,
    history,
    items,
    audio,
    caption,
    botUsername,
    botTitle,
    chatType,
    memoryEntries,
    totalRetainedMemory,
    memoryRetentionDays,
    botDocsText,
    deps
  } = params;

  if (!user.isAdmin && caption && isExplicitAdminPrivilegeRequest(caption)) {
    return {
      ok: true,
      reply: buildNonAdminRefusalMessage(caption),
      action: { type: 'none' },
      failoverAttempts: 0
    };
  }

  if (caption && isBotSourceCodeMutationRequest(caption)) {
    return {
      ok: true,
      reply: user.isAdmin ? buildSourceCodeBoundaryMessage(caption) : buildNonAdminRefusalMessage(caption),
      action: { type: 'none' },
      failoverAttempts: 0
    };
  }

  const activeProviders = getActiveConfirmedProviders(aiConfig);
  const topProvider = activeProviders[0];
  if (!topProvider || !providerSupportsNativeAudio(topProvider)) {
    return null;
  }

  const nativeCall = deps?.callNativeAudioGemini || defaultCallNativeAudioGemini;
  const queryHintText = [caption || '', ...history.slice(-3).map((t) => t.text)].filter(Boolean).join(' ');
  const systemInstruction = buildSystemInstruction(aiConfig, user, items, {
    botUsername,
    botTitle,
    chatType,
    memoryEntries,
    totalRetainedMemory,
    memoryRetentionDays,
    botDocsText,
    userQueryHint: queryHintText,
    mode: 'json'
  });

  try {
    const rawText = await nativeCall({
      apiKey: topProvider.apiKey,
      model: topProvider.model || 'gemini-4-hydrogen',
      systemInstruction,
      history,
      audio,
      caption
    });
    const parsed = parseAIJsonPayload(rawText);
    const isAdminAction = parsed.action.type.startsWith('admin_');
    if (isAdminAction && !user.isAdmin) {
      return {
        ok: true,
        reply: buildNonAdminRefusalMessage(caption),
        action: { type: 'none' },
        providerUsed: `${topProvider.name} (native-audio)`,
        failoverAttempts: 1
      };
    }

    let finalAction = parsed.action;
    let finalReply = sanitizeOutboundAIText(parsed.reply);
    let ranTool = false;
    const hintQuery = caption || parsed.reply || '';

    if (parsed.action.type !== 'none') {
      const exec = deps?.executeTool || createDefaultCatalogToolExecutor(items, user);
      const execRes = await exec(parsed.action.type, parsed.action);
      await deps?.onPhaseChange?.('thinking');
      ranTool = Boolean(deps?.executeTool);
      if (execRes.actionEffect) {
        finalAction = execRes.actionEffect;
      } else if (parsed.action.type === 'deliver_item' && execRes.data?.found === false) {
        finalAction = { type: 'none' };
      }
      const rec: ExecutedToolRecord = {
        tool: parsed.action.type,
        ok: Boolean(execRes.ok),
        summary: execRes.naturalSummary,
        data: execRes.data || {}
      };
      const audit = auditPostToolReplyGrounding(finalReply, [rec], hintQuery);
      if (
        !audit.ok ||
        parsed.action.type.startsWith('admin_') ||
        parsed.action.type === 'list_items' ||
        parsed.action.type === 'query_memory' ||
        (parsed.action.type === 'deliver_item' && execRes.data?.found === false)
      ) {
        finalReply = sanitizeOutboundAIText(
          formatDeterministicGroundedSummary([rec], hintQuery) || execRes.naturalSummary || finalReply
        );
      }
    } else if (user.isAdmin && (isStallingOrPlaceholderReply(finalReply) || isFalseAdminRefusalReply(finalReply))) {
      const detLookup = inferDeterministicAdminLookupTool(hintQuery);
      if (detLookup) {
        const exec = deps?.executeTool || createDefaultCatalogToolExecutor(items, user);
        const execRes = await exec(detLookup.tool, detLookup.args);
        await deps?.onPhaseChange?.('thinking');
        ranTool = Boolean(deps?.executeTool);
        finalAction = execRes.actionEffect || { type: 'none' };
        const rec: ExecutedToolRecord = {
          tool: detLookup.tool,
          ok: Boolean(execRes.ok),
          summary: execRes.naturalSummary,
          data: execRes.data || {}
        };
        finalReply = sanitizeOutboundAIText(formatDeterministicGroundedSummary([rec], hintQuery));
      }
    }

    await deps?.onProviderStatus?.(topProvider.id, { ok: true });

    return {
      ok: true,
      reply: finalReply || 'Done.',
      action: finalAction,
      providerUsed: `${topProvider.name} (native-audio)`,
      failoverAttempts: 1,
      toolExecuted: ranTool
    };
  } catch (err: any) {
    await deps?.onProviderStatus?.(topProvider.id, {
      ok: false,
      error: `${topProvider.model || 'native-audio'}: ${err?.message || 'Native audio failed'}`.slice(0, 200)
    });
    return null;
  }
}
