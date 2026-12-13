import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { 
  AdminUser, MessageTemplate, TemplateCategory, BotSettings, ModerationDurationPreset, UserReportRecord, FraudKeywordRule, JoinRequestRecord, AllowedChatEntry, KeyPoolRecord, KeyPoolMode, KeyGeneratorCharType, GuestAccountRecord, InlineButtonConfig, InlineButtonActionType, InlineButtonStyle, InlineButtonPlacement, AIProviderType, AIProviderClientConfig, AIConfigResponse, AIInstructionRule, AIMemoryCategory, AIMemoryEntry, BotUserRecord, BotDocsSnapshot, api, getActiveBotId 
} from '../lib/api';
import { toast } from '../lib/toast';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { 
  MessageSquare, Users, Trash2, Settings, LogOut, 
  ChevronRight, Edit2, Check, RefreshCw, Plus, Minus, Shield, Send, Sparkles, X, CheckCircle2, AlertCircle, Clock, Smile, Wifi,
  Megaphone, Image as ImageIcon, Video as VideoIcon, Music, Mic, Pin, Paperclip, Loader2, Radio,
  Flag, Ban, CheckCircle, ShieldAlert, ExternalLink, ShieldCheck,
  Copy, Upload, Bot, VolumeX, Play, Square, RotateCcw, Key, Link2, UserPlus,
  MousePointerClick, Lock, Search, ArrowUp, ArrowDown, Cpu, Database, BookOpen, History
} from 'lucide-react';
import { EmojiStore } from './EmojiStore';

export const ALL_PERMISSIONS: { key: keyof AdminUser['permissions']; label: string; category: string; desc: string }[] = [
  { key: 'files_view', label: 'View Files', category: 'Files & Media', desc: 'Browse file list and search files' },
  { key: 'files_add', label: 'Upload / Add Files', category: 'Files & Media', desc: 'Upload documents, videos, photos' },
  { key: 'files_edit', label: 'Edit Files', category: 'Files & Media', desc: 'Change file triggers, names, videos' },
  { key: 'files_delete', label: 'Delete Files', category: 'Files & Media', desc: 'Permanently remove files' },
  { key: 'links_view', label: 'View Links', category: 'Links & Web', desc: 'Browse configured link triggers' },
  { key: 'links_add', label: 'Create Links', category: 'Links & Web', desc: 'Add new link triggers and buttons' },
  { key: 'links_edit', label: 'Edit Links', category: 'Links & Web', desc: 'Modify link buttons, URLs, previews' },
  { key: 'links_delete', label: 'Delete Links', category: 'Links & Web', desc: 'Permanently remove links' },
  { key: 'messages_view', label: 'View Templates', category: 'Bot Messages', desc: 'View bot /start and automated messages' },
  { key: 'messages_edit', label: 'Edit Templates', category: 'Bot Messages', desc: 'Modify bot messages and replies' },
  { key: 'settings_edit', label: 'Bot Settings', category: 'System Control', desc: 'Configure bot token, force-sub, channels' },
  { key: 'cleanup_manage', label: 'Message Cleanup', category: 'System Control', desc: 'Run cleanup and purge old messages' },
  { key: 'admins_manage', label: 'Manage Sub-Admins', category: 'System Control', desc: 'Create and edit sub-admin permissions' },
  { key: 'design_edit', label: 'Customize Design', category: 'System Control', desc: 'Change panel themes, colors, branding' },
];

interface MoreTabProps {
  currentUser: AdminUser;
  templates: Record<string, MessageTemplate>;
  settings: BotSettings | null;
  onRefreshTemplates: () => void;
  onRefreshSettings: () => void;
  onLogout: () => void;
  onOpenBotSwitcher?: () => void;
}

type MoreSubView = 'menu' | 'templates' | 'inline_buttons' | 'admins' | 'settings' | 'sub_force' | 'group_management' | 'webhook' | 'broadcast' | 'emoji' | 'reports' | 'fraud' | 'whitelist' | 'key_generator' | 'guest_accounts' | 'ai_management' | 'bot_docs';

export const MoreTab: React.FC<MoreTabProps> = ({
  currentUser,
  templates,
  settings,
  onRefreshTemplates,
  onRefreshSettings,
  onLogout,
  onOpenBotSwitcher
}) => {
  const [subView, setSubView] = useState<MoreSubView>('menu');

  // Chat Whitelist / Ignore state
  const [chatWhitelistEnabled, setChatWhitelistEnabled] = useState<boolean>(Boolean(settings?.chatWhitelistEnabled));
  const [allowedChats, setAllowedChats] = useState<AllowedChatEntry[]>(Array.isArray(settings?.allowedChats) ? settings!.allowedChats : []);
  const [whitelistLoading, setWhitelistLoading] = useState<boolean>(false);
  const [whitelistSaving, setWhitelistSaving] = useState<boolean>(false);
  const [newWhitelistChatId, setNewWhitelistChatId] = useState<string>('');
  const [newWhitelistTitle, setNewWhitelistTitle] = useState<string>('');

  // Webhook standalone state
  const [webhookAppUrl, setWebhookAppUrl] = useState<string>(
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [webhookLoading, setWebhookLoading] = useState<boolean>(false);
  const [webhookStatusMsg, setWebhookStatusMsg] = useState<{ type: 'success' | 'error'; text: string; details?: any } | null>(null);

  // Broadcast state
  const [broadcastUsersCount, setBroadcastUsersCount] = useState<number>(0);
  const [broadcastUsersList, setBroadcastUsersList] = useState<BotUserRecord[]>([]);
  const [broadcastUsersLimit, setBroadcastUsersLimit] = useState<number>(20);
  const [broadcastTargetMode, setBroadcastTargetMode] = useState<'all' | 'specific'>('all');
  const [broadcastTargetInput, setBroadcastTargetInput] = useState<string>('');
  const [broadcastMediaType, setBroadcastMediaType] = useState<'text' | 'photo' | 'video' | 'audio' | 'voice'>('text');
  const [broadcastMessage, setBroadcastMessage] = useState<string>('');
  const [broadcastMediaSource, setBroadcastMediaSource] = useState<'upload' | 'url'>('upload');
  const [broadcastMediaUrl, setBroadcastMediaUrl] = useState<string>('');
  const [broadcastFile, setBroadcastFile] = useState<File | null>(null);
  const [broadcastPin, setBroadcastPin] = useState<boolean>(false);
  const [broadcastSending, setBroadcastSending] = useState<boolean>(false);
  const [broadcastTesting, setBroadcastTesting] = useState<boolean>(false);
  const [broadcastResult, setBroadcastResult] = useState<{
    type: 'success' | 'error';
    text: string;
    details?: { total: number; sent: number; failed: number; timedOut?: boolean; cancelled?: number; durationMs?: number };
  } | null>(null);

  // Reports state
  const [reportsList, setReportsList] = useState<UserReportRecord[]>([]);
  const [reportsLoading, setReportsLoading] = useState<boolean>(false);
  const [reportFilter, setReportFilter] = useState<'all' | 'pending' | 'resolved' | 'dismissed'>('all');
  const [reportsLimit, setReportsLimit] = useState<number>(30);
  const [reportActionLoading, setReportActionLoading] = useState<string | null>(null);

  const [fraudRulesList, setFraudRulesList] = useState<FraudKeywordRule[]>([]);
  const [fraudRulesLoading, setFraudRulesLoading] = useState<boolean>(false);
  const [showAddFraudRule, setShowAddFraudRule] = useState<boolean>(false);
  const [editingFraudRule, setEditingFraudRule] = useState<FraudKeywordRule | null>(null);
  const [newFraudKeyword, setNewFraudKeyword] = useState<string>('');
  const [newFraudMatchType, setNewFraudMatchType] = useState<'contains' | 'exact' | 'regex'>('contains');
  const [newFraudAction, setNewFraudAction] = useState<'delete_and_warn' | 'delete' | 'warn' | 'mute' | 'ban' | 'reply_only'>('delete_and_warn');
  const [newFraudDuration, setNewFraudDuration] = useState<string>('30m');
  const [newFraudDurationUnit, setNewFraudDurationUnit] = useState<'minutes' | 'hours' | 'days' | 'permanent'>('minutes');
  const [newFraudDurationValue, setNewFraudDurationValue] = useState<number>(30);
  const [newFraudMaxWarnings, setNewFraudMaxWarnings] = useState<number>(3);
  const [newFraudWarningText, setNewFraudWarningText] = useState<string>('');
  const [newFraudMediaUrl, setNewFraudMediaUrl] = useState<string>('');
  const [newFraudVideoFile, setNewFraudVideoFile] = useState<File | null>(null);
  const [newFraudVideoName, setNewFraudVideoName] = useState<string>('');
  const fraudVideoInputRef = useRef<HTMLInputElement>(null);
  const [newFraudMediaType, setNewFraudMediaType] = useState<'text' | 'photo' | 'video' | 'audio' | 'voice'>('text');
  const [savingFraudRule, setSavingFraudRule] = useState<boolean>(false);

  // Key Generator state
  const [keyPoolsList, setKeyPoolsList] = useState<KeyPoolRecord[]>([]);
  const [keyPoolsLoading, setKeyPoolsLoading] = useState<boolean>(false);
  const [keyGenMode, setKeyGenMode] = useState<KeyPoolMode>('pool');
  const [keyGenTitle, setKeyGenTitle] = useState<string>('');
  const [keyGenText, setKeyGenText] = useState<string>('');
  const [keyGenSharedText, setKeyGenSharedText] = useState<string>('');
  const [keyGenPrefix, setKeyGenPrefix] = useState<string>('DARK-');
  const [keyGenLength, setKeyGenLength] = useState<string>('12');
  const [keyGenCharType, setKeyGenCharType] = useState<KeyGeneratorCharType>('alphanumeric');
  const [keyGenDurationUnit, setKeyGenDurationUnit] = useState<'never' | 'minutes' | 'hours' | 'days'>('never');
  const [keyGenDurationValue, setKeyGenDurationValue] = useState<string>('24');
  const [keyGenCreating, setKeyGenCreating] = useState<boolean>(false);
  const [expandedKeyPoolId, setExpandedKeyPoolId] = useState<string | null>(null);
  const [keyPoolKeysLimit, setKeyPoolKeysLimit] = useState<number>(30);
  const [editingKeyPool, setEditingKeyPool] = useState<KeyPoolRecord | null>(null);
  const [editKeyTitle, setEditKeyTitle] = useState<string>('');
  const [editKeyText, setEditKeyText] = useState<string>('');
  const [editSharedText, setEditSharedText] = useState<string>('');
  const [editKeyPrefix, setEditKeyPrefix] = useState<string>('');
  const [editKeyLength, setEditKeyLength] = useState<string>('12');
  const [editKeyCharType, setEditKeyCharType] = useState<KeyGeneratorCharType>('alphanumeric');
  const [editKeyStatus, setEditKeyStatus] = useState<'active' | 'disabled'>('active');
  const [editKeyExpiryMode, setEditKeyExpiryMode] = useState<'keep' | 'never' | 'minutes' | 'hours' | 'days'>('keep');
  const [editKeyDurationValue, setEditKeyDurationValue] = useState<string>('24');
  const [editKeyResetClaims, setEditKeyResetClaims] = useState<boolean>(false);
  const [savingKeyPool, setSavingKeyPool] = useState<boolean>(false);

  // More Guest Account state
  const [guestLikesEnabled, setGuestLikesEnabled] = useState<boolean>(
    settings?.guestLikesEnabled !== undefined ? Boolean(settings.guestLikesEnabled) : true
  );
  const [guestAccounts, setGuestAccounts] = useState<GuestAccountRecord[]>([]);
  const [guestAccountsLoading, setGuestAccountsLoading] = useState<boolean>(false);
  const [refreshingGuestAccounts, setRefreshingGuestAccounts] = useState<boolean>(false);
  const [togglingGuestSystem, setTogglingGuestSystem] = useState<boolean>(false);
  const [togglingGuestId, setTogglingGuestId] = useState<string | null>(null);
  const [showAddGuestForm, setShowAddGuestForm] = useState<boolean>(false);
  const [guestUidInput, setGuestUidInput] = useState<string>('');
  const [guestPasswordInput, setGuestPasswordInput] = useState<string>('');
  const [savingGuestAccount, setSavingGuestAccount] = useState<boolean>(false);
  const [editingGuestId, setEditingGuestId] = useState<string | null>(null);
  const [editGuestUidInput, setEditGuestUidInput] = useState<string>('');
  const [editGuestPasswordInput, setEditGuestPasswordInput] = useState<string>('');
  const [savingEditGuest, setSavingEditGuest] = useState<boolean>(false);
  const [deletingGuestId, setDeletingGuestId] = useState<string | null>(null);
  const [uploadingGuestFile, setUploadingGuestFile] = useState<boolean>(false);
  const [guestActionError, setGuestActionError] = useState<string | null>(null);
  const guestFileInputRef = useRef<HTMLInputElement | null>(null);

  // AI Management state
  const [aiSubTab, setAiSubTab] = useState<'providers' | 'prompt' | 'memory'>('providers');
  const [aiConfigState, setAiConfigState] = useState<AIConfigResponse>({
    enabled: true,
    idleTimeoutMinutes: 3,
    memoryRetentionDays: 7,
    systemPrompt: '',
    instructions: [],
    providers: []
  });
  const [aiConfigLoading, setAiConfigLoading] = useState<boolean>(false);
  const [aiSaving, setAiSaving] = useState<boolean>(false);
  const [aiTestingId, setAiTestingId] = useState<string | null>(null);
  const [aiPromptDraft, setAiPromptDraft] = useState<string>('');
  const [aiInstructions, setAiInstructions] = useState<AIInstructionRule[]>([]);
  const [newRuleTitle, setNewRuleTitle] = useState<string>('');
  const [newRuleContent, setNewRuleContent] = useState<string>('');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editRuleTitle, setEditRuleTitle] = useState<string>('');
  const [editRuleContent, setEditRuleContent] = useState<string>('');
  const [aiIdleMinutesInput, setAiIdleMinutesInput] = useState<number>(3);
  const [aiMemoryDaysInput, setAiMemoryDaysInput] = useState<number>(7);
  const [aiMemoryEntries, setAiMemoryEntries] = useState<AIMemoryEntry[]>([]);
  const [aiMemoryTotalRetained, setAiMemoryTotalRetained] = useState<number>(0);
  const [aiMemoryLoading, setAiMemoryLoading] = useState<boolean>(false);
  const [aiMemoryCategory, setAiMemoryCategory] = useState<AIMemoryCategory | 'all'>('all');
  const [aiMemorySearch, setAiMemorySearch] = useState<string>('');
  const debouncedAiMemorySearch = useDebouncedValue(aiMemorySearch, 250);
  const [aiMemoryVisibleCount, setAiMemoryVisibleCount] = useState<number>(30);
  const [showAIProviderForm, setShowAIProviderForm] = useState<boolean>(false);
  const [editingAIProviderId, setEditingAIProviderId] = useState<string | null>(null);
  const [aiFormName, setAiFormName] = useState<string>('');
  const [aiFormProvider, setAiFormProvider] = useState<AIProviderType>('gemini');
  const [aiFormModel, setAiFormModel] = useState<string>('gemini-4-hydrogen');
  const [aiFormFallbackModels, setAiFormFallbackModels] = useState<string>('');
  const [aiFormApiKey, setAiFormApiKey] = useState<string>('');
  const [aiFormBaseUrl, setAiFormBaseUrl] = useState<string>('');
  const [aiFormPriority, setAiFormPriority] = useState<number>(1);
  const [aiFormConfirmImmediately, setAiFormConfirmImmediately] = useState<boolean>(true);
  const [aiActionFeedback, setAiActionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [xkiroFreeModels, setXkiroFreeModels] = useState<string[]>([
    'qwen/qwen3.8-omni-flash:free',
    'qwen/qwen3.8-max:free',
    'qwen/qwen3.8-max-preview:free',
    'qwen/qwen3.7-max:free',
    'qwen/qwen3.7-plus:free',
    'qwen/qwen3.7-flash:free',
    'qwen/qwen3.6-plus:free'
  ]);
  const [xkiroFetchingModels, setXkiroFetchingModels] = useState<boolean>(false);
  const [aiSttEndpointDraft, setAiSttEndpointDraft] = useState<string>('');
  const [aiSttKeyDraft, setAiSttKeyDraft] = useState<string>('');
  const [aiSttModelDraft, setAiSttModelDraft] = useState<string>('whisper-1');
  const [activeAiOptionPanel, setActiveAiOptionPanel] = useState<'idle' | 'memory' | 'retention' | 'voice' | null>(null);

  // Bot System Documentation (/docs & /doc) state
  const [botDocsSnapshot, setBotDocsSnapshot] = useState<BotDocsSnapshot | null>(null);
  const [botDocsDraft, setBotDocsDraft] = useState<string>('');
  const [botDocsLoading, setBotDocsLoading] = useState<boolean>(false);
  const [botDocsSaving, setBotDocsSaving] = useState<boolean>(false);



  // Admin Details Popup State & 7-Tap Gesture Trigger
  const tapCountRef = useRef(0);
  const lastTapTimeRef = useRef(0);
  const [gestureFeedback, setGestureFeedback] = useState(false);
  const [showAdminDetailsPopup, setShowAdminDetailsPopup] = useState(false);

  // Dynamic Telegram Profile Photo resolution (WebApp initData / session photoUrl / Bot API proxy -> SVG User fallback)
  const [ownerAvatarSrc, setOwnerAvatarSrc] = useState<string | null>(null);
  const [ownerAvatarError, setOwnerAvatarError] = useState<boolean>(false);
  const avatarBlobUrlRef = useRef<string | null>(null);
  const triedProxyAvatarRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const revokePreviousBlob = () => {
      if (avatarBlobUrlRef.current) {
        try { URL.revokeObjectURL(avatarBlobUrlRef.current); } catch {}
        avatarBlobUrlRef.current = null;
      }
    };

    revokePreviousBlob();
    triedProxyAvatarRef.current = false;
    setOwnerAvatarError(false);

    const tgWebAppUser =
      typeof window !== 'undefined' ? (window as any).Telegram?.WebApp?.initDataUnsafe?.user : undefined;
    const tgIdMatches =
      !tgWebAppUser?.id ||
      !currentUser.telegramId ||
      !/^\d+$/.test(String(currentUser.telegramId)) ||
      String(tgWebAppUser.id) === String(currentUser.telegramId);
    const directPhotoUrl =
      (tgIdMatches && typeof tgWebAppUser?.photo_url === 'string' && tgWebAppUser.photo_url.trim()) ||
      (typeof currentUser.photoUrl === 'string' && currentUser.photoUrl.trim()) ||
      '';

    if (directPhotoUrl) {
      setOwnerAvatarSrc(directPhotoUrl);
    } else if (/^\d+$/.test(String(currentUser.telegramId || '').trim())) {
      setOwnerAvatarSrc(null);
      triedProxyAvatarRef.current = true;
      api.getAuthAvatarBlobUrl().then((blobUrl) => {
        if (cancelled) {
          if (blobUrl) {
            try { URL.revokeObjectURL(blobUrl); } catch {}
          }
          return;
        }
        if (blobUrl) {
          avatarBlobUrlRef.current = blobUrl;
          setOwnerAvatarSrc(blobUrl);
        }
      }).catch(() => {});
    } else {
      setOwnerAvatarSrc(null);
    }

    return () => {
      cancelled = true;
      revokePreviousBlob();
    };
  }, [currentUser.id, currentUser.telegramId, currentUser.photoUrl]);

  const handleOwnerAvatarError = () => {
    if (!triedProxyAvatarRef.current && /^\d+$/.test(String(currentUser.telegramId || '').trim())) {
      triedProxyAvatarRef.current = true;
      api.getAuthAvatarBlobUrl().then((blobUrl) => {
        if (blobUrl) {
          if (avatarBlobUrlRef.current) {
            try { URL.revokeObjectURL(avatarBlobUrlRef.current); } catch {}
          }
          avatarBlobUrlRef.current = blobUrl;
          setOwnerAvatarSrc(blobUrl);
          setOwnerAvatarError(false);
        } else {
          setOwnerAvatarError(true);
        }
      }).catch(() => setOwnerAvatarError(true));
    } else {
      setOwnerAvatarError(true);
    }
  };

  const handleHeaderSecretTap = () => {
    const now = Date.now();
    // Reset if more than 2 seconds between taps
    if (now - lastTapTimeRef.current > 2000) {
      tapCountRef.current = 1;
    } else {
      tapCountRef.current += 1;
    }
    lastTapTimeRef.current = now;

    if (tapCountRef.current >= 7) {
      tapCountRef.current = 0;
      setGestureFeedback(true);
      setShowAdminDetailsPopup(true);
      setTimeout(() => setGestureFeedback(false), 800);
    }
  };

  // Templates state
  const [editingTemplate, setEditingTemplate] = useState<MessageTemplate | null>(null);
  const [templateContent, setTemplateContent] = useState('');
  const [templateMediaType, setTemplateMediaType] = useState<'none' | 'photo' | 'video' | 'audio' | 'user_photo'>('none');
  const [templateMediaUrl, setTemplateMediaUrl] = useState('');
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateDrafts, setTemplateDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    Object.values(templates || {}).forEach((t) => {
      if (t?.key) initial[t.key] = t.content || '';
    });
    return initial;
  });
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState<'All' | TemplateCategory>('All');
  const [templateSearch, setTemplateSearch] = useState('');
  const [savingTemplateKey, setSavingTemplateKey] = useState<string | null>(null);
  const [resettingTemplateKey, setResettingTemplateKey] = useState<string | null>(null);
  const [syncingClones, setSyncingClones] = useState(false);
  const [syncTemplatesWithClones, setSyncTemplatesWithClones] = useState(true);
  const prevTemplatesRef = useRef<Record<string, string>>({});
  const cardTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const cardSelectionsRef = useRef<Record<string, { start: number; end: number } | null>>({});

  useEffect(() => {
    setTemplateDrafts((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.values(templates || {}).forEach((t) => {
        if (!t?.key) return;
        const prevSrvContent = prevTemplatesRef.current[t.key];
        const currSrvContent = t.content || '';
        if (!(t.key in next) || prevSrvContent !== currSrvContent) {
          next[t.key] = currSrvContent;
          changed = true;
        }
        prevTemplatesRef.current[t.key] = currSrvContent;
      });
      return changed ? next : prev;
    });
  }, [templates]);

  // Inline Button Manager state
  const [inlineButtonsMap, setInlineButtonsMap] = useState<Record<string, InlineButtonConfig>>({});
  const [inlineButtonsLoading, setInlineButtonsLoading] = useState(false);
  const [inlineButtonSearch, setInlineButtonSearch] = useState('');
  const [inlineButtonCategory, setInlineButtonCategory] = useState<string>('all');
  const [inlineButtonStatusFilter, setInlineButtonStatusFilter] = useState<'all' | 'enabled' | 'disabled' | 'deleted' | 'custom'>('all');
  const [inlineModalOpen, setInlineModalOpen] = useState(false);
  const [editingInlineButton, setEditingInlineButton] = useState<InlineButtonConfig | null>(null);
  const [btnName, setBtnName] = useState('');
  const [btnText, setBtnText] = useState('');
  const [btnEmoji, setBtnEmoji] = useState('');
  const [btnCustomEmojiId, setBtnCustomEmojiId] = useState('');
  const [btnActionType, setBtnActionType] = useState<InlineButtonActionType>('url');
  const [btnUrl, setBtnUrl] = useState('');
  const [btnCallbackData, setBtnCallbackData] = useState('');
  const [btnCallbackResponse, setBtnCallbackResponse] = useState('');
  const [btnStyle, setBtnStyle] = useState<InlineButtonStyle>('primary');
  const [btnPlacement, setBtnPlacement] = useState<InlineButtonPlacement>('start_welcome');
  const [btnEnabled, setBtnEnabled] = useState(true);
  const [btnSaving, setBtnSaving] = useState(false);
  const [btnActionBusyKey, setBtnActionBusyKey] = useState<string | null>(null);
  const [resettingAllButtons, setResettingAllButtons] = useState(false);

  // Auto-focus, scroll to top, and cursor-position tracking refs for seamless editing
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const templateSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const maintenanceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const maintenanceSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const broadcastTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const broadcastSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);

  const syncTextareaSelection = (
    el: HTMLTextAreaElement | null,
    selectionRef: React.MutableRefObject<{ start: number; end: number } | null>
  ) => {
    if (!el) return;
    if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
    }
  };

  const insertAtCursor = (
    el: HTMLTextAreaElement | null,
    currentValue: string,
    snippet: string,
    onUpdate: (nextValue: string) => void,
    selectionRef?: React.MutableRefObject<{ start: number; end: number } | null>
  ) => {
    if (!el) {
      onUpdate(`${currentValue}${snippet}`);
      return;
    }

    const isFocused = document.activeElement === el;
    const hasLiveSelection =
      typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number';

    let start = hasLiveSelection ? el.selectionStart : currentValue.length;
    let end = hasLiveSelection ? el.selectionEnd : currentValue.length;

    if (!isFocused && selectionRef?.current) {
      start = selectionRef.current.start;
      end = selectionRef.current.end;
    }

    start = Math.max(0, Math.min(start, currentValue.length));
    end = Math.max(start, Math.min(end, currentValue.length));

    const nextValue = currentValue.slice(0, start) + snippet + currentValue.slice(end);
    const nextCursor = start + snippet.length;

    if (selectionRef) {
      selectionRef.current = { start: nextCursor, end: nextCursor };
    }

    onUpdate(nextValue);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const wrapSelectionWithTag = (
    el: HTMLTextAreaElement | null,
    currentValue: string,
    openTag: string,
    closeTag: string,
    fallbackInner: string,
    onUpdate: (nextValue: string) => void,
    selectionRef?: React.MutableRefObject<{ start: number; end: number } | null>
  ) => {
    if (!el) {
      onUpdate(`${currentValue}${openTag}${fallbackInner}${closeTag}`);
      return;
    }

    const isFocused = document.activeElement === el;
    const hasLiveSelection =
      typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number';

    let start = hasLiveSelection ? el.selectionStart : currentValue.length;
    let end = hasLiveSelection ? el.selectionEnd : currentValue.length;

    if (!isFocused && selectionRef?.current) {
      start = selectionRef.current.start;
      end = selectionRef.current.end;
    }

    start = Math.max(0, Math.min(start, currentValue.length));
    end = Math.max(start, Math.min(end, currentValue.length));

    const selected = currentValue.slice(start, end);
    const inner = selected || fallbackInner;
    const snippet = `${openTag}${inner}${closeTag}`;
    const nextValue = currentValue.slice(0, start) + snippet + currentValue.slice(end);
    const nextCursorStart = start + openTag.length;
    const nextCursorEnd = selected ? start + snippet.length : nextCursorStart + inner.length;

    if (selectionRef) {
      selectionRef.current = { start: nextCursorEnd, end: nextCursorEnd };
    }

    onUpdate(nextValue);

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        if (selected) {
          el.setSelectionRange(nextCursorEnd, nextCursorEnd);
        } else {
          el.setSelectionRange(nextCursorStart, nextCursorEnd);
        }
      }
    });
  };

  useEffect(() => {
    if (editingTemplate) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      const timer = setTimeout(() => {
        if (modalScrollRef.current) {
          modalScrollRef.current.scrollTop = 0;
        }
        if (textareaRef.current) {
          textareaRef.current.focus();
          const len = textareaRef.current.value.length;
          textareaRef.current.setSelectionRange(len, len);
          templateSelectionRef.current = { start: len, end: len };
        }
      }, 50);
      return () => clearTimeout(timer);
    } else {
      templateSelectionRef.current = null;
    }
  }, [editingTemplate]);

  // Admins state
  const [adminsList, setAdminsList] = useState<any[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState<any | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [mintedAdminToken, setMintedAdminToken] = useState<{ adminId: string; name: string; token: string } | null>(null);
  const [mintingTokenId, setMintingTokenId] = useState<string | null>(null);
  const [botUsersForAdmin, setBotUsersForAdmin] = useState<any[]>([]);
  const [editAdminForm, setEditAdminForm] = useState<{
    name: string;
    password: string;
    enabled: boolean;
    permissions: Record<string, boolean>;
  }>({
    name: '',
    password: '',
    enabled: true,
    permissions: {
      files_view: true,
      files_add: true,
      files_edit: true,
      files_delete: false,
      links_view: true,
      links_add: true,
      links_edit: true,
      links_delete: false,
      messages_view: true,
      messages_edit: false,
      admins_manage: false,
      design_edit: false,
      settings_edit: false,
      cleanup_manage: false
    }
  });
  const [newAdminData, setNewAdminData] = useState({
    telegramId: '',
    name: '',
    password: '',
    permissions: {
      files_view: true,
      files_add: true,
      files_edit: true,
      files_delete: false,
      links_view: true,
      links_add: true,
      links_edit: true,
      links_delete: false,
      messages_view: true,
      messages_edit: false,
      admins_manage: false,
      design_edit: false,
      settings_edit: false,
      cleanup_manage: false
    }
  });

  // Settings state
  const [botSettings, setBotSettings] = useState<any>({
    botToken: '',
    botUsername: settings?.botUsername || '',
    rootAdminId: settings?.rootAdminId || '',
    maxBotMessagesPerChat: settings?.maxBotMessagesPerChat || 10,
    dailyCleanupEnabled: settings?.dailyCleanupEnabled ?? true,
    cleanupAgeHours: settings?.cleanupAgeHours || 24,
    autoDeleteDeliveryEnabled: settings?.autoDeleteDeliveryEnabled ?? true,
    deliveryTimeoutMinutes: settings?.deliveryTimeoutMinutes || 10,
    autoDeleteNoticeEnabled: settings?.autoDeleteNoticeEnabled ?? false,
    maintenanceMode: settings?.maintenanceMode ?? false,
    maintenanceNotice: settings?.maintenanceNotice || '',
    forceSubEnabled: settings?.forceSubEnabled ?? false,
    forceJoinMode: settings?.forceJoinMode === 'request_only' ? 'request_only' : 'auto_join',
    antiForwardEnabled: settings?.antiForwardEnabled ?? false,
    linkDeleteEnabled: settings?.linkDeleteEnabled ?? false,
    banEnabled: settings?.banEnabled ?? true,
    muteEnabled: settings?.muteEnabled ?? true,
    cleanServiceEnabled: settings?.cleanServiceEnabled ?? false,
    welcomeMessageEnabled: settings?.welcomeMessageEnabled !== false,
    welcomeAutoDeleteEnabled: settings?.welcomeAutoDeleteEnabled ?? false,
    welcomeAutoDeleteSeconds: Math.max(1, Math.round(Number(settings?.welcomeAutoDeleteSeconds) || 60)),
    moderationDurations: Array.isArray(settings?.moderationDurations)
      ? settings.moderationDurations
      : [{ label: '1 Day', value: '1d' }, { label: '5 Days', value: '5d' }],
    groupWarningLimit: settings?.groupWarningLimit ?? 3,
    groupWarningMode: settings?.groupWarningMode === 'mute' ? 'mute' : settings?.groupWarningMode === 'kick' ? 'kick' : 'ban',
    autoApproveJoinRequests: settings?.autoApproveJoinRequests ?? true,
    requiredChannels: settings?.requiredChannels || [],
    adminNewPassword: ''
  });
  const [warningLimitInput, setWarningLimitInput] = useState<number>(settings?.groupWarningLimit ?? 3);
  const [welcomeDeleteUnit, setWelcomeDeleteUnit] = useState<'seconds' | 'minutes'>(() => {
    const sec = Math.max(1, Math.round(Number(settings?.welcomeAutoDeleteSeconds) || 60));
    return sec >= 60 && sec % 60 === 0 ? 'minutes' : 'seconds';
  });
  const [welcomeDeleteInput, setWelcomeDeleteInput] = useState<string>(() => {
    const sec = Math.max(1, Math.round(Number(settings?.welcomeAutoDeleteSeconds) || 60));
    return sec >= 60 && sec % 60 === 0 ? String(sec / 60) : String(sec);
  });
  const [newDurationValue, setNewDurationValue] = useState('');
  const [newDurationLabel, setNewDurationLabel] = useState('');
  const [botStatusMsg, setBotStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingSection, setSavingSection] = useState<'autoDelete' | 'maintenance' | 'antiForward' | 'linkDelete' | 'ban' | 'mute' | 'cleanService' | 'welcomeMessage' | 'welcomeAutoDelete' | 'moderationDurations' | 'warningLimit' | 'forceSub' | null>(null);
  const [botRuntimeStatus, setBotRuntimeStatus] = useState<'active' | 'stopped'>(settings?.botStopped ? 'stopped' : 'active');
  const [botRuntimePolling, setBotRuntimePolling] = useState<boolean>(!settings?.botStopped);
  const [botLifecycleBusy, setBotLifecycleBusy] = useState<'start' | 'stop' | 'restart' | 'clean-memory' | null>(null);
  const [lastMemCleanNote, setLastMemCleanNote] = useState<string>('');

  // Sub Force Add Channel & Sync state
  const [newChannelChatId, setNewChannelChatId] = useState('');
  const [newChannelInviteLink, setNewChannelInviteLink] = useState('');
  const [showManualAddChannel, setShowManualAddChannel] = useState(true);
  const [addingChannel, setAddingChannel] = useState(false);
  const [syncingChannels, setSyncingChannels] = useState(false);
  const [pendingAllowChatError, setPendingAllowChatError] = useState<{
    chatId: string;
    name: string;
    type?: 'channel' | 'supergroup' | 'group';
    username?: string;
    inviteLink?: string;
  } | null>(null);
  const [joinRequests, setJoinRequests] = useState<JoinRequestRecord[]>([]);
  const [loadingJoinRequests, setLoadingJoinRequests] = useState(false);
  const [showJoinRequests, setShowJoinRequests] = useState(false);

  const prevServerSettingsRef = useRef<BotSettings | null>(null);

  useEffect(() => {
    if (settings) {
      const prevSrv = prevServerSettingsRef.current;
      setBotSettings((prev: any) => {
        const next = { ...prev };
        const syncIfChanged = <K extends keyof BotSettings>(key: K, value: any) => {
          const prevVal = prevSrv ? prevSrv[key] : undefined;
          if (!prevSrv || JSON.stringify(prevVal) !== JSON.stringify(settings[key])) {
            next[key] = value;
          }
        };
        syncIfChanged('botUsername', settings.botUsername || '');
        syncIfChanged('rootAdminId', settings.rootAdminId || '');
        syncIfChanged('maxBotMessagesPerChat', settings.maxBotMessagesPerChat || 10);
        syncIfChanged('dailyCleanupEnabled', settings.dailyCleanupEnabled ?? true);
        syncIfChanged('cleanupAgeHours', settings.cleanupAgeHours || 24);
        syncIfChanged('autoDeleteDeliveryEnabled', settings.autoDeleteDeliveryEnabled ?? true);
        syncIfChanged('deliveryTimeoutMinutes', settings.deliveryTimeoutMinutes || 10);
        syncIfChanged('autoDeleteNoticeEnabled', settings.autoDeleteNoticeEnabled ?? false);
        syncIfChanged('maintenanceMode', settings.maintenanceMode ?? false);
        syncIfChanged('maintenanceNotice', settings.maintenanceNotice || '');
        syncIfChanged('forceSubEnabled', settings.forceSubEnabled ?? false);
        syncIfChanged('forceJoinMode', settings.forceJoinMode === 'request_only' ? 'request_only' : 'auto_join');
        syncIfChanged('antiForwardEnabled', settings.antiForwardEnabled ?? false);
        syncIfChanged('linkDeleteEnabled', settings.linkDeleteEnabled ?? false);
        syncIfChanged('banEnabled', settings.banEnabled ?? true);
        syncIfChanged('muteEnabled', settings.muteEnabled ?? true);
        syncIfChanged('cleanServiceEnabled', settings.cleanServiceEnabled ?? false);
        syncIfChanged('welcomeMessageEnabled', settings.welcomeMessageEnabled !== false);
        syncIfChanged('welcomeAutoDeleteEnabled', settings.welcomeAutoDeleteEnabled ?? false);
        syncIfChanged('welcomeAutoDeleteSeconds', Math.max(1, Math.round(Number(settings.welcomeAutoDeleteSeconds) || 60)));
        syncIfChanged(
          'moderationDurations',
          Array.isArray(settings.moderationDurations)
            ? settings.moderationDurations
            : [{ label: '1 Day', value: '1d' }, { label: '5 Days', value: '5d' }]
        );
        syncIfChanged('groupWarningLimit', settings.groupWarningLimit ?? 3);
        syncIfChanged(
          'groupWarningMode',
          settings.groupWarningMode === 'mute' ? 'mute' : settings.groupWarningMode === 'kick' ? 'kick' : 'ban'
        );
        syncIfChanged('autoApproveJoinRequests', settings.autoApproveJoinRequests ?? true);
        syncIfChanged('requiredChannels', Array.isArray(settings.requiredChannels) ? settings.requiredChannels : []);
        return next;
      });
      if (!prevSrv || prevSrv.groupWarningLimit !== settings.groupWarningLimit) {
        setWarningLimitInput(Math.max(1, Math.min(100, Number(settings.groupWarningLimit) || 3)));
      }
      if (!prevSrv || prevSrv.welcomeAutoDeleteSeconds !== settings.welcomeAutoDeleteSeconds) {
        const sec = Math.max(1, Math.round(Number(settings.welcomeAutoDeleteSeconds) || 60));
        if (sec >= 60 && sec % 60 === 0) {
          setWelcomeDeleteUnit('minutes');
          setWelcomeDeleteInput(String(sec / 60));
        } else {
          setWelcomeDeleteUnit('seconds');
          setWelcomeDeleteInput(String(sec));
        }
      }
      if (!prevSrv || prevSrv.chatWhitelistEnabled !== settings.chatWhitelistEnabled) {
        setChatWhitelistEnabled(Boolean(settings.chatWhitelistEnabled));
      }
      if (!prevSrv || JSON.stringify(prevSrv.allowedChats) !== JSON.stringify(settings.allowedChats)) {
        setAllowedChats(Array.isArray(settings.allowedChats) ? settings.allowedChats : []);
      }
      if (typeof settings.botStopped === 'boolean') {
        setBotRuntimeStatus(settings.botStopped ? 'stopped' : 'active');
      }
      prevServerSettingsRef.current = settings;
    }
  }, [settings]);

  const loadChatWhitelist = async () => {
    setWhitelistLoading(true);
    try {
      const res = await api.getChatWhitelist();
      setChatWhitelistEnabled(Boolean(res.chatWhitelistEnabled));
      setAllowedChats(Array.isArray(res.allowedChats) ? res.allowedChats : []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load chat whitelist');
    } finally {
      setWhitelistLoading(false);
    }
  };

  // Load admins / view data when switching subviews
  useEffect(() => {
    if (subView === 'admins') {
      loadAdmins();
    } else if (subView === 'settings') {
      loadBotRuntimeStatus();
    } else if (subView === 'sub_force') {
      onRefreshSettings();
      loadJoinRequests();
      loadChatWhitelist();
    } else if (subView === 'group_management') {
      onRefreshSettings();
      loadChatWhitelist();
    } else if (subView === 'whitelist') {
      loadChatWhitelist();
    } else if (subView === 'key_generator') {
      loadKeyPools();
    } else if (subView === 'guest_accounts') {
      loadGuestAccounts();
    } else if (subView === 'inline_buttons') {
      loadInlineButtons();
    } else if (subView === 'ai_management' || subView === 'menu') {
      loadAIConfig();
      if (subView === 'ai_management') {
        loadAIMemory();
      }
    } else if (subView === 'bot_docs') {
      loadBotDocs();
    }
    // Refresh user count & list only on menu or broadcast view
    if (subView === 'menu' || subView === 'broadcast') {
      api.getUsers().then(users => {
        setBroadcastUsersCount(users.filter(u => !u.isBanned).length || users.length);
        setBroadcastUsersList(users);
      }).catch(() => {});
    }
    if (subView === 'reports') setReportsLimit(30);
    if (subView === 'broadcast') setBroadcastUsersLimit(20);
  }, [subView]);

  useEffect(() => {
    setKeyPoolKeysLimit(30);
  }, [expandedKeyPoolId]);

  useEffect(() => {
    setAiMemoryVisibleCount(30);
    if (subView === 'ai_management' && aiSubTab === 'memory') {
      loadAIMemory(aiMemoryCategory, debouncedAiMemorySearch);
    }
  }, [subView, aiSubTab, aiMemoryCategory, debouncedAiMemorySearch]);

  useEffect(() => {
    if (subView !== 'ai_management' || aiSubTab !== 'providers') return;
    const timer = setInterval(() => {
      if ((typeof document === 'undefined' || !document.hidden) && !showAIProviderForm && !aiSaving && aiTestingId === null) {
        loadAIConfig(true);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [subView, aiSubTab, showAIProviderForm, aiSaving, aiTestingId]);

  const AI_MODEL_DEFAULTS: Record<AIProviderType, string> = {
    gemini: 'gemini-4-hydrogen',
    openai: 'gpt-4o-mini',
    openrouter: 'openai/gpt-4o-mini',
    groq: 'llama-3.3-70b-versatile',
    deepseek: 'deepseek-chat',
    xkiro: 'qwen/qwen3.8-omni-flash:free',
    custom: 'gpt-4o-mini'
  };

  const DEFAULT_XKIRO_FALLBACK_PRESET = [
    'qwen/qwen3.8-max:free',
    'qwen/qwen3.8-max-preview:free',
    'qwen/qwen3.7-max:free',
    'qwen/qwen3.7-flash:free'
  ];

  const loadBotDocs = async () => {
    setBotDocsLoading(true);
    try {
      const res = await api.getBotDocs();
      setBotDocsSnapshot(res.docs);
      setBotDocsDraft(res.docs?.customNotes || '');
    } catch (err: any) {
      if (subView === 'bot_docs') {
        toast.error(err?.message || 'Failed to load bot system documentation');
      }
    } finally {
      setBotDocsLoading(false);
    }
  };

  const handleSaveBotDocs = async (overrideNotes?: string) => {
    const nextNotes = overrideNotes !== undefined ? overrideNotes : botDocsDraft;
    setBotDocsSaving(true);
    try {
      const res = await api.updateBotDocs(nextNotes);
      setBotDocsSnapshot(res.docs);
      setBotDocsDraft(res.docs?.customNotes || '');
      toast.success(
        res.docs?.customNotes
          ? 'Bot System Documentation saved & synced with AI Agent.'
          : 'Cleared custom documentation notes.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save bot documentation');
    } finally {
      setBotDocsSaving(false);
    }
  };

  const loadAIMemory = async (
    categoryOverride?: AIMemoryCategory | 'all',
    queryOverride?: string
  ) => {
    setAiMemoryLoading(true);
    try {
      const cat = categoryOverride !== undefined ? categoryOverride : aiMemoryCategory;
      const q = queryOverride !== undefined ? queryOverride : aiMemorySearch;
      const res = await api.getAIMemory({ category: cat, q: q.trim(), limit: 150 });
      setAiMemoryEntries(Array.isArray(res?.entries) ? res.entries : []);
      setAiMemoryTotalRetained(Number(res?.totalRetained) || 0);
      if (Number.isFinite(Number(res?.retentionDays))) {
        setAiMemoryDaysInput(Math.max(1, Math.min(3650, Number(res.retentionDays))));
      }
    } catch (err: any) {
      if (subView === 'ai_management') {
        toast.error(err?.message || 'Failed to load AI Memory');
      }
    } finally {
      setAiMemoryLoading(false);
    }
  };

  const loadAIConfig = async (silent: boolean = false) => {
    if (!silent) setAiConfigLoading(true);
    try {
      const res = await api.getAIConfig();
      if (res?.config) {
        setAiConfigState(res.config);
        if (!silent) {
          setAiPromptDraft(res.config.systemPrompt || '');
          setAiInstructions(Array.isArray(res.config.instructions) ? res.config.instructions : []);
          setAiIdleMinutesInput(Math.max(1, Math.min(120, Number(res.config.idleTimeoutMinutes) || 3)));
          setAiMemoryDaysInput(Math.max(1, Math.min(3650, Number(res.config.memoryRetentionDays) || 7)));
          setAiSttEndpointDraft(res.config.sttEndpoint || '');
          setAiSttModelDraft(res.config.sttModel || 'whisper-1');
          setAiSttKeyDraft('');
        }
      }
    } catch (err: any) {
      if (!silent && subView === 'ai_management') {
        toast.error(err?.message || 'Failed to load AI configuration');
      }
    } finally {
      if (!silent) setAiConfigLoading(false);
    }
  };

  const saveAIConfigPayload = async (
    next: Partial<AIConfigResponse> & { sttApiKey?: string; clearSttKey?: boolean },
    successMsg?: string
  ): Promise<AIConfigResponse | null> => {
    setAiSaving(true);
    setAiActionFeedback(null);
    try {
      const payload = {
        enabled: next.enabled !== undefined ? next.enabled : aiConfigState.enabled,
        idleTimeoutMinutes:
          next.idleTimeoutMinutes !== undefined
            ? Math.max(1, Math.min(120, Math.round(Number(next.idleTimeoutMinutes) || 3)))
            : aiConfigState.idleTimeoutMinutes,
        memoryRetentionDays:
          next.memoryRetentionDays !== undefined
            ? Math.max(1, Math.min(3650, Math.round(Number(next.memoryRetentionDays) || 7)))
            : (aiConfigState.memoryRetentionDays ?? 7),
        systemPrompt: next.systemPrompt !== undefined ? next.systemPrompt : aiConfigState.systemPrompt,
        instructions: next.instructions !== undefined ? next.instructions : (aiConfigState.instructions || []),
        providers: next.providers !== undefined ? next.providers : aiConfigState.providers,
        ...(next.sttEndpoint !== undefined ? { sttEndpoint: next.sttEndpoint } : {}),
        ...(next.sttApiKey !== undefined ? { sttApiKey: next.sttApiKey } : {}),
        ...(next.sttModel !== undefined ? { sttModel: next.sttModel } : {}),
        ...(next.clearSttKey ? { clearSttKey: true } : {})
      };
      const res = await api.updateAIConfig(payload);
      if (res?.config) {
        setAiConfigState((prev) => ({
          ...res.config,
          inheritedFromMain: res.config.inheritedFromMain ?? prev.inheritedFromMain
        }));
        setAiPromptDraft(res.config.systemPrompt || '');
        setAiInstructions(Array.isArray(res.config.instructions) ? res.config.instructions : []);
        setAiIdleMinutesInput(Math.max(1, Math.min(120, Number(res.config.idleTimeoutMinutes) || 3)));
        setAiMemoryDaysInput(Math.max(1, Math.min(3650, Number(res.config.memoryRetentionDays) || 7)));
        setAiSttEndpointDraft(res.config.sttEndpoint || '');
        setAiSttModelDraft(res.config.sttModel || 'whisper-1');
        setAiSttKeyDraft('');
        if (next.memoryRetentionDays !== undefined) {
          loadAIMemory();
        }
        if (successMsg) {
          toast.success(successMsg);
          setAiActionFeedback({ type: 'success', text: successMsg });
        }
        onRefreshSettings();
        return res.config;
      }
      return null;
    } catch (err: any) {
      const msg = err?.message || 'Failed to save AI configuration';
      toast.error(msg);
      setAiActionFeedback({ type: 'error', text: msg });
      return null;
    } finally {
      setAiSaving(false);
    }
  };

  const handleOpenAddAIProvider = () => {
    const nextPriority = (aiConfigState.providers || []).length + 1;
    setEditingAIProviderId(null);
    setAiFormName('');
    setAiFormProvider('xkiro');
    setAiFormModel(AI_MODEL_DEFAULTS.xkiro);
    setAiFormFallbackModels(DEFAULT_XKIRO_FALLBACK_PRESET.join(', '));
    setAiFormApiKey('');
    setAiFormBaseUrl('');
    setAiFormPriority(nextPriority);
    setAiFormConfirmImmediately(true);
    setAiActionFeedback(null);
    setActiveAiOptionPanel(null);
    setShowAIProviderForm(true);
  };

  const handleToggleAddAIProviderIcon = () => {
    if (showAIProviderForm && !editingAIProviderId) {
      setShowAIProviderForm(false);
      return;
    }
    handleOpenAddAIProvider();
  };

  const handleStartEditAIProvider = (p: AIProviderClientConfig) => {
    setEditingAIProviderId(p.id);
    setAiFormName(p.name || '');
    setAiFormProvider(p.provider || 'gemini');
    setAiFormModel(p.model || AI_MODEL_DEFAULTS[p.provider || 'gemini']);
    setAiFormFallbackModels(Array.isArray(p.fallbackModels) ? p.fallbackModels.join(', ') : '');
    setAiFormApiKey('');
    setAiFormBaseUrl(p.baseUrl || '');
    setAiFormPriority(Number(p.priority) || 1);
    setAiFormConfirmImmediately(Boolean(p.confirmed));
    setAiActionFeedback(null);
    setActiveAiOptionPanel(null);
    setShowAIProviderForm(true);
  };

  const handleFetchXkiroModels = async () => {
    setXkiroFetchingModels(true);
    try {
      const res = await api.fetchXkiroModels({
        apiKey: aiFormApiKey.trim() || undefined,
        providerId: editingAIProviderId || undefined
      });
      if (Array.isArray(res.freeModels) && res.freeModels.length > 0) {
        setXkiroFreeModels(res.freeModels);
        toast.success(`Loaded ${res.freeModels.length} free Xkiro models (${res.source})`);
      } else {
        toast.info('Using preset Xkiro free models');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to sync Xkiro models');
    } finally {
      setXkiroFetchingModels(false);
    }
  };

  const handleToggleFallbackModelChip = (modelId: string) => {
    const currentList = aiFormFallbackModels
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (aiFormModel.trim() === modelId) return;
    const exists = currentList.includes(modelId);
    const updated = exists
      ? currentList.filter((m) => m !== modelId)
      : [...currentList, modelId];
    setAiFormFallbackModels(updated.join(', '));
  };

  const handleSaveAIProviderForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = aiFormName.trim() || (aiFormProvider === 'xkiro' ? 'Xkiro AI' : `${aiFormProvider.toUpperCase()} Key`);
    const cleanModel = aiFormModel.trim() || AI_MODEL_DEFAULTS[aiFormProvider];
    const cleanKey = aiFormApiKey.trim();
    const parsedFallbacks = Array.from(
      new Set(
        aiFormFallbackModels
          .split(/[\n,]+/)
          .map((m) => m.trim())
          .filter((m) => m.length > 0 && m !== cleanModel)
      )
    );
    const existing = editingAIProviderId
      ? (aiConfigState.providers || []).find((p) => p.id === editingAIProviderId)
      : undefined;

    if (!existing && !cleanKey) {
      toast.error('Please enter an API key for the new AI provider');
      return;
    }

    const updatedItem: AIProviderClientConfig = {
      id: existing ? existing.id : `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      provider: aiFormProvider,
      model: cleanModel,
      fallbackModels: parsedFallbacks,
      ...(cleanKey ? { apiKey: cleanKey } : {}),
      baseUrl: aiFormBaseUrl.trim() || undefined,
      enabled: existing ? existing.enabled : true,
      confirmed: aiFormConfirmImmediately,
      priority: Math.max(1, Math.round(Number(aiFormPriority) || 1))
    };

    const nextList = existing
      ? (aiConfigState.providers || []).map((p) => (p.id === existing.id ? updatedItem : p))
      : [...(aiConfigState.providers || []), updatedItem];

    const saved = await saveAIConfigPayload(
      { providers: nextList },
      existing ? 'AI provider updated' : 'AI provider added'
    );
    if (saved) {
      setShowAIProviderForm(false);
      setEditingAIProviderId(null);
      setAiFormApiKey('');
    }
  };

  const handleConfirmToggleAIProvider = async (provider: AIProviderClientConfig) => {
    const nextConfirmed = !provider.confirmed;
    const nextList = (aiConfigState.providers || []).map((p) =>
      p.id === provider.id
        ? { ...p, confirmed: nextConfirmed, ...(nextConfirmed ? { enabled: true } : {}) }
        : p
    );
    await saveAIConfigPayload(
      { providers: nextList },
      nextConfirmed ? `${provider.name} confirmed & activated` : `${provider.name} set to unconfirmed`
    );
  };

  const handleEnableToggleAIProvider = async (provider: AIProviderClientConfig) => {
    const nextEnabled = !provider.enabled;
    const nextList = (aiConfigState.providers || []).map((p) =>
      p.id === provider.id ? { ...p, enabled: nextEnabled } : p
    );
    await saveAIConfigPayload(
      { providers: nextList },
      nextEnabled ? `${provider.name} enabled` : `${provider.name} paused`
    );
  };

  const handleDeleteAIProvider = async (providerId: string) => {
    const nextList = (aiConfigState.providers || []).filter((p) => p.id !== providerId);
    await saveAIConfigPayload({ providers: nextList }, 'AI provider removed');
  };

  const handleMoveAIProvider = async (index: number, direction: -1 | 1) => {
    const isOnline = (p: AIProviderClientConfig) =>
      Boolean(p.isOnline && p.enabled !== false && p.confirmed && !p.lastError && (p.hasKey || p.apiKeyMasked));
    const isReady = (p: AIProviderClientConfig) =>
      Boolean(p.enabled !== false && p.confirmed && (p.hasKey || p.apiKeyMasked));
    const list = [...(aiConfigState.providers || [])].sort((a, b) => {
      const aO = isOnline(a);
      const bO = isOnline(b);
      if (aO !== bO) return aO ? -1 : 1;
      const aR = isReady(a);
      const bR = isReady(b);
      if (aR !== bR) return aR ? -1 : 1;
      if (aR && bR && Boolean(a.lastError) !== Boolean(b.lastError)) return a.lastError ? 1 : -1;
      return (a.priority || 1) - (b.priority || 1);
    });
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    const reindexed = list.map((p, idx) => ({
      ...p,
      priority: idx + 1,
      isOnline: idx === 0 && isReady(p) && !p.lastError
    }));
    await saveAIConfigPayload({ providers: reindexed }, 'Failover order updated');
  };

  const handleTestAIProvider = async (providerId?: string) => {
    setAiTestingId(providerId || 'all');
    setAiActionFeedback(null);
    try {
      const res = await api.testAIProvider(providerId);
      const modelTag = res.modelUsed ? ` [${res.modelUsed}]` : '';
      const msg = `${res.providerName || 'Provider'}${modelTag} responded: ${res.reply || 'OK'}`;
      toast.success(msg);
      setAiActionFeedback({ type: 'success', text: msg });
      loadAIConfig(true);
    } catch (err: any) {
      const msg = err?.message || 'AI provider test failed';
      toast.error(msg);
      setAiActionFeedback({ type: 'error', text: msg });
      loadAIConfig(true);
    } finally {
      setAiTestingId(null);
    }
  };

  const loadBotRuntimeStatus = async () => {
    try {
      const info = await api.getBotInfo();
      const stopped = info?.botStatus === 'stopped';
      setBotRuntimeStatus(stopped ? 'stopped' : 'active');
      setBotRuntimePolling(Boolean(info?.pollingActive));
    } catch {}
  };

  const handleBotLifecycleAction = async (action: 'start' | 'stop' | 'restart' | 'clean-memory') => {
    const targetId = api.getActiveBotId() || currentUser.botId || 'main';
    setBotLifecycleBusy(action);
    setBotStatusMsg(null);
    try {
      if (action === 'start') {
        const res = await api.startBot(targetId);
        setBotRuntimeStatus('active');
        setBotRuntimePolling(true);
        toast.success(res.message || 'Bot started!');
        setBotStatusMsg({ type: 'success', text: res.message || 'Bot started and listening for updates.' });
      } else if (action === 'stop') {
        const res = await api.stopBot(targetId);
        setBotRuntimeStatus('stopped');
        setBotRuntimePolling(false);
        toast.success(res.message || 'Bot stopped!');
        setBotStatusMsg({ type: 'success', text: res.message || 'Bot stopped cleanly.' });
      } else if (action === 'restart') {
        const res = await api.restartBot(targetId);
        setBotRuntimeStatus('active');
        setBotRuntimePolling(true);
        toast.success(res.message || 'Bot restarted!');
        setBotStatusMsg({ type: 'success', text: res.message || 'Bot restarted cleanly.' });
      } else {
        const res = await api.cleanBotMemory(targetId);
        setLastMemCleanNote(`Cleared ${res.clearedRuntimeEntries + res.clearedStorageEntries} cached entries · Heap ${res.heapUsedMb} MB`);
        toast.success(res.message || 'Memory cleaned!');
        setBotStatusMsg({ type: 'success', text: res.message || 'Memory caches cleaned without affecting database items.' });
      }
      onRefreshSettings();
    } catch (err: any) {
      const msg = err?.message || `Failed to ${action} bot`;
      toast.error(msg);
      setBotStatusMsg({ type: 'error', text: msg });
    } finally {
      setBotLifecycleBusy(null);
    }
  };

  const loadJoinRequests = async () => {
    setLoadingJoinRequests(true);
    try {
      const res = await api.getJoinRequests();
      setJoinRequests(res.requests || []);
    } catch (err: any) {
      console.warn('Failed to load join requests:', err);
    } finally {
      setLoadingJoinRequests(false);
    }
  };

  const handleApproveJoinRequest = async (chatId: string, userId: string) => {
    try {
      await api.approveJoinRequest(chatId, userId);
      toast.success('Join request approved successfully!');
      loadJoinRequests();
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve join request');
    }
  };

  const loadAdmins = async () => {
    setAdminsLoading(true);
    try {
      const [data, botUsers] = await Promise.all([
        api.getAdmins(),
        api.getUsers().catch(() => [])
      ]);
      setAdminsList(data);
      setBotUsersForAdmin(Array.isArray(botUsers) ? botUsers : []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setAdminsLoading(false);
    }
  };

  const handleGenerateAdminToken = async (adm: any) => {
    setMintingTokenId(adm.id);
    try {
      const res = await api.generateAdminToken(adm.id);
      setMintedAdminToken({ adminId: adm.id, name: adm.name, token: res.accessToken });
      try {
        await navigator.clipboard.writeText(res.accessToken);
        toast.success(`Access token minted & copied for ${adm.name}`);
      } catch {
        toast.success(`Access token minted for ${adm.name}`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate access token');
    } finally {
      setMintingTokenId(null);
    }
  };

  const savePartialBotSetting = async (
    section: 'autoDelete' | 'maintenance' | 'antiForward' | 'linkDelete' | 'ban' | 'mute' | 'cleanService' | 'welcomeMessage' | 'welcomeAutoDelete' | 'moderationDurations' | 'warningLimit' | 'forceSub',
    partialPayload: Record<string, any>,
    successText: string,
    rollback?: () => void
  ) => {
    setSavingSection(section);
    setBotStatusMsg(null);
    try {
      const res = await api.updateSettings(partialPayload);
      if (res && res.settings) {
        setBotSettings((prev: any) => ({
          ...prev,
          ...partialPayload
        }));
      }
      onRefreshSettings();
      toast.success(successText);
    } catch (err: any) {
      if (rollback) rollback();
      const errText = err?.message || 'Failed to update setting';
      toast.error(errText);
    } finally {
      setSavingSection(null);
    }
  };

  const handleUpdateDeliveryTimeout = async (newMins: number) => {
    const prevMins = botSettings.deliveryTimeoutMinutes || 10;
    const mins = Math.max(1, Math.min(10080, Math.round(Number(newMins) || 10)));
    setBotSettings((prev: any) => ({ ...prev, deliveryTimeoutMinutes: mins }));
    await savePartialBotSetting(
      'autoDelete',
      { deliveryTimeoutMinutes: mins },
      `File auto-delete timer set to ${mins} minute${mins === 1 ? '' : 's'}!`,
      () => setBotSettings((prev: any) => ({ ...prev, deliveryTimeoutMinutes: prevMins }))
    );
  };

  // Initial load for reports, fraud rules, key pools, guest accounts, and inline buttons
  useEffect(() => {
    loadReports();
    loadFraudRules();
    loadKeyPools();
    loadGuestAccounts();
    loadInlineButtons(true);
  }, []);

  useEffect(() => {
    if (subView === 'reports') {
      loadReports();
    } else if (subView === 'fraud') {
      loadFraudRules();
    } else if (subView === 'key_generator') {
      loadKeyPools();
    } else if (subView === 'guest_accounts') {
      loadGuestAccounts(true);
    } else if (subView === 'inline_buttons') {
      loadInlineButtons(true);
    }
  }, [subView]);

  const hasExpiringKeyPools = keyPoolsList.some((p) => Boolean(p.expiresAt));

  useEffect(() => {
    if (subView !== 'key_generator' || !hasExpiringKeyPools) return;
    const timer = window.setInterval(() => {
      loadKeyPools(true);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [subView, hasExpiringKeyPools]);

  const loadKeyPools = async (silent = false) => {
    if (!silent) setKeyPoolsLoading(true);
    try {
      const res = await api.getKeyPools();
      setKeyPoolsList(Array.isArray(res.pools) ? res.pools : []);
    } catch (err: any) {
      if (!silent) console.warn('Failed to load key pools:', err);
    } finally {
      if (!silent) setKeyPoolsLoading(false);
    }
  };

  const loadGuestAccounts = async (silent = false) => {
    if (!silent) setGuestAccountsLoading(true);
    try {
      const res = await api.getGuestAccounts();
      setGuestAccounts(Array.isArray(res.accounts) ? res.accounts : []);
      if (res.enabled !== undefined) {
        setGuestLikesEnabled(Boolean(res.enabled));
      }
    } catch (err: any) {
      if (!silent) console.warn('Failed to load guest accounts:', err);
    } finally {
      if (!silent) setGuestAccountsLoading(false);
    }
  };

  const handleRefreshGuestAccounts = async () => {
    setGuestActionError(null);
    setRefreshingGuestAccounts(true);
    try {
      const res = await api.refreshGuestAccounts();
      setGuestAccounts(Array.isArray(res.accounts) ? res.accounts : []);
      if (res.enabled !== undefined) {
        setGuestLikesEnabled(Boolean(res.enabled));
      }
      toast.success('Guest accounts synced');
    } catch (err: any) {
      const msg = err?.message || 'Failed to refresh guest accounts';
      setGuestActionError(msg);
      toast.error(msg);
    } finally {
      setRefreshingGuestAccounts(false);
    }
  };

  const handleToggleGuestSystem = async (nextEnabled: boolean) => {
    const prev = guestLikesEnabled;
    setGuestLikesEnabled(nextEnabled);
    setTogglingGuestSystem(true);
    try {
      const res = await api.toggleGuestAccountsSystem(nextEnabled);
      setGuestLikesEnabled(Boolean(res.enabled));
      onRefreshSettings();
      toast.success(res.enabled ? 'Guest Account system enabled' : 'Guest Account system disabled');
    } catch (err: any) {
      setGuestLikesEnabled(prev);
      toast.error(err?.message || 'Failed to update setting');
    } finally {
      setTogglingGuestSystem(false);
    }
  };

  const handleSaveGuestAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUid = guestUidInput.trim();
    const cleanPass = guestPasswordInput.trim();
    if (!cleanUid || !cleanPass) {
      toast.error('Guest UID and Guest Password are required');
      return;
    }
    setGuestActionError(null);
    setSavingGuestAccount(true);
    try {
      const res = await api.addGuestAccount(cleanUid, cleanPass);
      setGuestUidInput('');
      setGuestPasswordInput('');
      setShowAddGuestForm(false);
      await loadGuestAccounts(true);
      toast.success(res.updatedExisting ? 'Guest account updated' : 'Guest account saved');
    } catch (err: any) {
      const msg = err?.message || 'Failed to save guest account';
      setGuestActionError(msg);
      toast.error(msg);
    } finally {
      setSavingGuestAccount(false);
    }
  };

  const handleUploadGuestFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setGuestActionError(null);
    setUploadingGuestFile(true);
    try {
      const res = await api.uploadGuestAccountFile(file);
      if (Array.isArray(res.accounts)) {
        setGuestAccounts(res.accounts);
      } else {
        await loadGuestAccounts(true);
      }
      if (res.enabled !== undefined) {
        setGuestLikesEnabled(Boolean(res.enabled));
      }
      setShowAddGuestForm(false);
      toast.success(
        `Detected ${res.detectedCount}: ${res.addedCount} added${res.updatedCount > 0 ? `, ${res.updatedCount} updated` : ''}`
      );
      const banned = Number(res.bannedCount || 0);
      const unauth = Number(res.unauthorizedCount || 0);
      if (banned > 0 || unauth > 0) {
        const parts: string[] = [];
        if (banned > 0) parts.push(`${banned} Account Banned`);
        if (unauth > 0) parts.push(`${unauth} Unauthorized`);
        const skipMsg = `Skipped: ${parts.join(', ')}`;
        setGuestActionError(skipMsg);
        toast.error(skipMsg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload guest file';
      setGuestActionError(msg);
      toast.error(msg);
    } finally {
      setUploadingGuestFile(false);
    }
  };

  const handleToggleIndividualGuestAccount = async (acc: GuestAccountRecord) => {
    const nextEnabled = !(acc.enabled !== false);
    setTogglingGuestId(acc.id);
    setGuestAccounts((prev) =>
      prev.map((item) => (item.id === acc.id ? { ...item, enabled: nextEnabled } : item))
    );
    try {
      const res = await api.updateGuestAccount(acc.id, { enabled: nextEnabled });
      setGuestAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? res.account : item))
      );
      const label = acc.accountName || 'Guest account';
      toast.success(nextEnabled ? `${label} enabled` : `${label} disabled`);
    } catch (err: any) {
      setGuestAccounts((prev) =>
        prev.map((item) => (item.id === acc.id ? { ...item, enabled: acc.enabled } : item))
      );
      toast.error(err?.message || 'Failed to update guest account');
    } finally {
      setTogglingGuestId(null);
    }
  };

  const handleStartEditGuestAccount = (acc: GuestAccountRecord) => {
    setGuestActionError(null);
    setEditingGuestId(acc.id);
    setEditGuestUidInput(acc.guestUid);
    setEditGuestPasswordInput('');
  };

  const handleSaveEditGuestAccount = async (e: React.FormEvent, id: string) => {
    e.preventDefault();
    const cleanUid = editGuestUidInput.trim();
    const cleanPass = editGuestPasswordInput.trim();
    if (!cleanUid) {
      toast.error('Guest UID cannot be empty');
      return;
    }
    setGuestActionError(null);
    setSavingEditGuest(true);
    try {
      const updates: { guestUid: string; guestPassword?: string } = { guestUid: cleanUid };
      if (cleanPass) updates.guestPassword = cleanPass;
      await api.updateGuestAccount(id, updates);
      setEditingGuestId(null);
      setEditGuestUidInput('');
      setEditGuestPasswordInput('');
      await loadGuestAccounts(true);
      toast.success('Guest account updated');
    } catch (err: any) {
      const msg = err?.message || 'Failed to update guest account';
      setGuestActionError(msg);
      toast.error(msg);
    } finally {
      setSavingEditGuest(false);
    }
  };

  const handleDeleteGuestAccount = async (id: string) => {
    setDeletingGuestId(id);
    try {
      await api.deleteGuestAccount(id);
      if (editingGuestId === id) {
        setEditingGuestId(null);
      }
      await loadGuestAccounts(true);
      toast.success('Guest account removed');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete guest account');
    } finally {
      setDeletingGuestId(null);
    }
  };

  const loadReports = async () => {
    setReportsLoading(true);
    try {
      const data = await api.getReports();
      setReportsList(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.warn('Failed to load reports:', err);
    } finally {
      setReportsLoading(false);
    }
  };

  const loadFraudRules = async () => {
    setFraudRulesLoading(true);
    try {
      const data = await api.getFraudRules();
      const sorted = (Array.isArray(data) ? [...data] : []).sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeB !== timeA) return timeB - timeA;
        return String(b.id || '').localeCompare(String(a.id || ''));
      });
      setFraudRulesList(sorted);
    } catch (err: any) {
      console.warn('Failed to load fraud rules:', err);
    } finally {
      setFraudRulesLoading(false);
    }
  };

  const handleResolveReport = async (reportId: string, banUser: boolean) => {
    setReportActionLoading(reportId);
    try {
      await api.updateReport(reportId, { status: 'resolved', banUser });
      toast.success(banUser ? 'User banned and report marked as resolved!' : 'Report resolved!');
      await loadReports();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update report');
    } finally {
      setReportActionLoading(null);
    }
  };

  const handleDismissReport = async (reportId: string) => {
    setReportActionLoading(reportId);
    try {
      await api.updateReport(reportId, { status: 'dismissed' });
      toast.info('Report dismissed.');
      await loadReports();
    } catch (err: any) {
      toast.error(err.message || 'Failed to dismiss report');
    } finally {
      setReportActionLoading(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!window.confirm('Delete this report record?')) return;
    try {
      await api.deleteReport(reportId);
      toast.success('Report deleted.');
      await loadReports();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete report');
    }
  };

  const resetFraudForm = () => {
    setEditingFraudRule(null);
    setNewFraudKeyword('');
    setNewFraudMatchType('contains');
    setNewFraudAction('delete_and_warn');
    setNewFraudDuration('30m');
    setNewFraudDurationUnit('minutes');
    setNewFraudDurationValue(30);
    setNewFraudMaxWarnings(3);
    setNewFraudWarningText('');
    setNewFraudMediaUrl('');
    setNewFraudVideoFile(null);
    setNewFraudVideoName('');
    setNewFraudMediaType('text');
    if (fraudVideoInputRef.current) fraudVideoInputRef.current.value = '';
  };

  const startEditFraudRule = (rule: FraudKeywordRule) => {
    setEditingFraudRule(rule);
    setNewFraudKeyword(rule.keyword || '');
    setNewFraudMatchType(rule.matchType || 'contains');
    setNewFraudAction(rule.action || 'delete_and_warn');
    const dur = rule.duration || '30m';
    setNewFraudDuration(dur);
    if (dur === 'permanent') {
      setNewFraudDurationUnit('permanent');
      setNewFraudDurationValue(30);
    } else if (dur.endsWith('h')) {
      setNewFraudDurationUnit('hours');
      setNewFraudDurationValue(Math.max(1, parseInt(dur, 10) || 1));
    } else if (dur.endsWith('d')) {
      setNewFraudDurationUnit('days');
      setNewFraudDurationValue(Math.max(1, parseInt(dur, 10) || 1));
    } else {
      setNewFraudDurationUnit('minutes');
      setNewFraudDurationValue(Math.max(1, parseInt(dur, 10) || 30));
    }
    setNewFraudMaxWarnings(rule.maxWarnings || 3);
    setNewFraudWarningText(rule.warningText || rule.customMessage || '');
    setNewFraudMediaUrl(rule.mediaUrl || '');
    setNewFraudMediaType((rule.mediaType && rule.mediaType !== 'none' ? rule.mediaType : 'text') as any);
    setNewFraudVideoFile(null);
    setNewFraudVideoName('');
    if (fraudVideoInputRef.current) fraudVideoInputRef.current.value = '';
    setShowAddFraudRule(true);
  };

  const handleCreateFraudRule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newFraudKeyword.trim()) {
      toast.error('Please enter a keyword');
      return;
    }
    setSavingFraudRule(true);
    try {
      let finalMediaUrl = newFraudMediaUrl.trim();
      let finalMediaType = newFraudMediaType;

      // Handle direct video file upload if provided from device/gallery
      if (newFraudVideoFile) {
        toast.info('Uploading video file from device...');
        const vFd = new FormData();
        vFd.append('file', newFraudVideoFile);
        vFd.append('fileName', newFraudVideoFile.name);
        vFd.append('fileType', 'video');
        const vRes = await api.uploadFile(vFd);
        finalMediaUrl = vRes.fileId || vRes.uploadedFileId || '';
        finalMediaType = 'video';
      }

      if (editingFraudRule) {
        await api.updateFraudRule(editingFraudRule.id, {
          keyword: newFraudKeyword.trim(),
          matchType: newFraudMatchType,
          action: newFraudAction,
          duration: (newFraudAction === 'mute' || newFraudAction === 'ban') ? newFraudDuration : undefined,
          maxWarnings: newFraudMaxWarnings,
          warningText: newFraudWarningText.trim(),
          mediaUrl: finalMediaUrl,
          mediaType: finalMediaType !== 'text' ? (finalMediaType as any) : 'text',
        });
        toast.success(`Rule for "${newFraudKeyword.trim()}" updated!`);
      } else {
        await api.createFraudRule({
          keyword: newFraudKeyword.trim(),
          matchType: newFraudMatchType,
          action: newFraudAction,
          duration: (newFraudAction === 'mute' || newFraudAction === 'ban') ? newFraudDuration : undefined,
          maxWarnings: newFraudMaxWarnings,
          warningText: newFraudWarningText.trim() || undefined,
          mediaUrl: finalMediaUrl || undefined,
          mediaType: finalMediaType !== 'text' ? (finalMediaType as any) : undefined,
          enabled: true
        });
        toast.success(`Rule for "${newFraudKeyword.trim()}" created!`);
      }

      resetFraudForm();
      setShowAddFraudRule(false);
      await loadFraudRules();
    } catch (err: any) {
      toast.error(err.message || (editingFraudRule ? 'Failed to update rule' : 'Failed to create rule'));
    } finally {
      setSavingFraudRule(false);
    }
  };

  const handleToggleFraudRule = async (rule: FraudKeywordRule) => {
    try {
      await api.updateFraudRule(rule.id, { enabled: !rule.enabled });
      toast.info(`Rule ${!rule.enabled ? 'activated' : 'paused'}`);
      await loadFraudRules();
    } catch (err: any) {
      toast.error(err.message || 'Failed to toggle rule');
    }
  };

  const handleDeleteFraudRule = async (ruleId: string) => {
    if (!window.confirm('Delete this restricted keyword rule?')) return;
    try {
      await api.deleteFraudRule(ruleId);
      toast.success('Rule deleted.');
      await loadFraudRules();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete rule');
    }
  };

  const isMainBotContext = (api.getActiveBotId() || currentUser.botId || 'main') === 'main';

  // Save template edit (from modal)
  const handleSaveTemplate = async () => {
    if (!editingTemplate) return;
    setTemplateSaving(true);
    try {
      const res = await api.updateTemplate(editingTemplate.key, templateContent, {
        mediaType: templateMediaType,
        mediaUrl: templateMediaUrl.trim(),
        syncToClones: isMainBotContext ? syncTemplatesWithClones : false
      });
      setTemplateDrafts((prev) => ({ ...prev, [editingTemplate.key]: templateContent }));
      const syncNote = isMainBotContext && syncTemplatesWithClones && (res.syncedClones || 0) > 0
        ? ` (Synced to ${res.syncedClones} clone bot${res.syncedClones === 1 ? '' : 's'})`
        : '';
      toast.success(`Template "${editingTemplate.name}" saved!${syncNote}`);
      onRefreshTemplates();
      setEditingTemplate(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to save template');
    } finally {
      setTemplateSaving(false);
    }
  };

  // Save template inline card directly
  const handleSaveTemplateKey = async (tpl: MessageTemplate) => {
    const contentToSave = templateDrafts[tpl.key] ?? tpl.content;
    setSavingTemplateKey(tpl.key);
    try {
      const res = await api.updateTemplate(tpl.key, contentToSave, {
        mediaType: tpl.mediaType,
        mediaUrl: tpl.mediaUrl,
        syncToClones: isMainBotContext ? syncTemplatesWithClones : false
      });
      prevTemplatesRef.current[tpl.key] = contentToSave;
      setTemplateDrafts((prev) => ({ ...prev, [tpl.key]: contentToSave }));
      const syncNote = isMainBotContext && syncTemplatesWithClones && (res.syncedClones || 0) > 0
        ? ` & synced to ${res.syncedClones} clone bot${res.syncedClones === 1 ? '' : 's'}`
        : '';
      toast.success(`Saved "${tpl.name}"${syncNote}!`);
      onRefreshTemplates();
    } catch (err: any) {
      toast.error(err.message || `Failed to save ${tpl.name}`);
    } finally {
      setSavingTemplateKey(null);
    }
  };

  // Reset single template to built-in default
  const handleResetSingleTemplate = async (tpl: MessageTemplate) => {
    setResettingTemplateKey(tpl.key);
    try {
      const res = await api.resetTemplate(tpl.key, isMainBotContext ? syncTemplatesWithClones : false);
      const resetContent = res.template?.content ?? tpl.content;
      prevTemplatesRef.current[tpl.key] = resetContent;
      setTemplateDrafts((prev) => ({ ...prev, [tpl.key]: resetContent }));
      if (editingTemplate && editingTemplate.key === tpl.key && res.template) {
        setEditingTemplate(res.template);
        setTemplateContent(res.template.content);
        setTemplateMediaType(res.template.mediaType || 'none');
        setTemplateMediaUrl(res.template.mediaUrl || '');
      }
      const syncNote = isMainBotContext && syncTemplatesWithClones && (res.syncedClones || 0) > 0
        ? ` & synced to ${res.syncedClones} clone bot${res.syncedClones === 1 ? '' : 's'}`
        : '';
      toast.success(`Reset "${tpl.name}" to default${syncNote}.`);
      onRefreshTemplates();
    } catch (err: any) {
      toast.error(err.message || `Failed to reset ${tpl.name}`);
    } finally {
      setResettingTemplateKey(null);
    }
  };

  // Manually push all current main templates to all Clone Bots
  const handleSyncAllTemplatesToClones = async () => {
    setSyncingClones(true);
    try {
      const res = await api.syncTemplatesToClones();
      const count = res.syncedClones || 0;
      toast.success(
        count > 0
          ? `Synced all templates to ${count} clone bot${count === 1 ? '' : 's'}!`
          : 'No clone bots found to sync.'
      );
    } catch (err: any) {
      toast.error(err.message || 'Failed to sync templates to clone bots');
    } finally {
      setSyncingClones(false);
    }
  };

  // Insert placeholder token at cursor inside inline card textarea
  const insertPlaceholderInCard = (key: string, currentVal: string, token: string) => {
    const el = cardTextareaRefs.current[key] || null;
    const selRef = {
      get current() {
        return cardSelectionsRef.current[key] || null;
      },
      set current(val: { start: number; end: number } | null) {
        cardSelectionsRef.current[key] = val;
      }
    };
    insertAtCursor(
      el,
      currentVal,
      token,
      (nextVal) => setTemplateDrafts((prev) => ({ ...prev, [key]: nextVal })),
      selRef
    );
  };

  // Inline Button Manager helpers & handlers
  const normalizeCustomEmojiInput = (raw: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const tagMatch = trimmed.match(/emoji-id=["']?(\d{5,30})["']?/i);
    if (tagMatch?.[1]) return tagMatch[1];
    return trimmed;
  };

  const extractTgEmojiFromButtonText = (
    raw: string
  ): { customEmojiId: string; strippedText: string } | null => {
    const str = String(raw || '');
    if (!str) return null;
    const tagMatches = Array.from(
      str.matchAll(
        /(?:<|&lt;)tg-emoji\b[^>]*\bemoji-id\s*=\s*(?:["']|&quot;|&#39;)?(\d{5,30})(?:["']|&quot;|&#39;)?[^>]*(?:>|&gt;)(?:([\s\S]*?)(?:<\/tg-emoji>|&lt;\/tg-emoji&gt;))?/gi
      )
    );
    const validMatches = tagMatches.filter((m) => /^\d{5,30}$/.test(String(m[1] || '').trim()));
    if (validMatches.length === 0) return null;

    const stripAllTags = (input: string) =>
      input
        .replace(/<tg-emoji\b[^>]*>([\s\S]*?)<\/tg-emoji>/gi, '$1')
        .replace(/&lt;tg-emoji\b[\s\S]*?&gt;([\s\S]*?)&lt;\/tg-emoji&gt;/gi, '$1')
        .replace(/<\/?tg-emoji\b[^>]*>/gi, '')
        .replace(/&lt;\/?tg-emoji\b[\s\S]*?&gt;/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();

    const cleanAll = stripAllTags(str);
    const emojiClusterRe =
      /(?:[#*0-9]\uFE0F?\u20E3|[\u{1F1E6}-\u{1F1FF}]{2}|(?:[\u2600-\u27BF]|\p{Extended_Pictographic})(?:\uFE0F|\uFE0E)?(?:\u200D(?:[\u2600-\u27BF]|\p{Extended_Pictographic})(?:\uFE0F|\uFE0E)?)*)/gu;
    const totalEmojiClusters = (cleanAll.match(emojiClusterRe) || []).length;
    const firstMatch = validMatches[0];
    const firstIdx = typeof firstMatch.index === 'number' ? firstMatch.index : -1;
    const rawBeforeFirst = firstIdx > 0 ? stripAllTags(str.slice(0, firstIdx)) : '';
    const isSingleLeading =
      validMatches.length === 1 &&
      rawBeforeFirst.length === 0 &&
      totalEmojiClusters <= 1;

    let strippedText = cleanAll;
    if (isSingleLeading) {
      const withoutFirst = stripAllTags(str.replace(firstMatch[0], ''));
      if (withoutFirst) strippedText = withoutFirst;
    }

    return {
      customEmojiId: String(firstMatch[1]).trim(),
      strippedText: strippedText || cleanAll
    };
  };

  const hasLeadingOrTrailingEmoji = (raw: string): boolean => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return false;
    const leadingRe =
      /^(?:[\u2600-\u27BF]|\p{Extended_Pictographic})(?:\uFE0F|\uFE0E|\u200D(?:[\u2600-\u27BF]|\p{Extended_Pictographic}))*/u;
    const trailingRe =
      /(?:[\u2600-\u27BF]|\p{Extended_Pictographic})(?:\uFE0F|\uFE0E|\u200D(?:[\u2600-\u27BF]|\p{Extended_Pictographic}))*$/u;
    return leadingRe.test(trimmed) || trailingRe.test(trimmed);
  };

  const loadInlineButtons = async (silent = false) => {
    if (!silent) setInlineButtonsLoading(true);
    try {
      const res = await api.getInlineButtons();
      setInlineButtonsMap(res?.buttons && typeof res.buttons === 'object' ? res.buttons : {});
    } catch (err: any) {
      if (!silent) toast.error(err?.message || 'Failed to load inline buttons');
    } finally {
      if (!silent) setInlineButtonsLoading(false);
    }
  };

  const openEditInlineButtonModal = (btn: InlineButtonConfig) => {
    setEditingInlineButton(btn);
    setBtnName(btn.name || '');
    setBtnText(btn.text || '');
    setBtnEmoji(btn.emoji || '');
    setBtnCustomEmojiId(btn.customEmojiId || '');
    setBtnActionType(btn.actionType === 'callback' ? 'callback' : 'url');
    setBtnUrl(btn.url || '');
    setBtnCallbackData(btn.callbackData || '');
    setBtnCallbackResponse(btn.callbackResponse || '');
    setBtnStyle((btn.style as InlineButtonStyle) || 'primary');
    setBtnPlacement((btn.placement as InlineButtonPlacement) || 'start_welcome');
    setBtnEnabled(btn.enabled !== false && !btn.deleted);
    setInlineModalOpen(true);
  };

  const openAddInlineButtonModal = () => {
    setEditingInlineButton(null);
    setBtnName('');
    setBtnText('');
    setBtnEmoji('✨');
    setBtnCustomEmojiId('');
    setBtnActionType('url');
    setBtnUrl('https://');
    setBtnCallbackData('');
    setBtnCallbackResponse('');
    setBtnStyle('primary');
    setBtnPlacement('start_welcome');
    setBtnEnabled(true);
    setInlineModalOpen(true);
  };

  const handleSaveInlineButton = async () => {
    const cleanName = btnName.trim();
    const rawCleanText = btnText.trim();
    if (!cleanName) {
      toast.error('Button Name is required');
      return;
    }
    if (!rawCleanText) {
      toast.error('Button Text is required');
      return;
    }

    const explicitFromText = extractTgEmojiFromButtonText(rawCleanText);
    const cleanText = explicitFromText ? explicitFromText.strippedText : rawCleanText;
    if (!cleanText) {
      toast.error('Button Text needs visible text alongside the custom emoji');
      return;
    }

    const cleanCustomEmojiId = explicitFromText
      ? explicitFromText.customEmojiId
      : normalizeCustomEmojiInput(btnCustomEmojiId);
    if (cleanCustomEmojiId && !/^\d{5,30}$/.test(cleanCustomEmojiId)) {
      toast.error('Custom Emoji ID must be a 5–30 digit Telegram Custom Emoji ID (or paste <tg-emoji emoji-id="...">)');
      return;
    }

    const isActionEditable = !editingInlineButton || !editingInlineButton.actionLocked;
    if (isActionEditable) {
      if (btnActionType === 'url') {
        const cleanUrl = btnUrl.trim();
        if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(cleanUrl) && !/^tg:\/\/[^\s]+$/i.test(cleanUrl)) {
          toast.error('Please enter a valid URL starting with https://, http://, or tg://');
          return;
        }
      } else {
        const cleanCb = btnCallbackData.trim();
        if (!cleanCb) {
          toast.error('Callback Data is required for callback buttons');
          return;
        }
        if (new TextEncoder().encode(cleanCb).length > 64) {
          toast.error('Callback Data cannot exceed 64 bytes');
          return;
        }
      }
    }

    setBtnSaving(true);
    try {
      if (editingInlineButton) {
        let finalEmoji = explicitFromText ? '' : btnEmoji.trim();
        if (
          finalEmoji &&
          hasLeadingOrTrailingEmoji(cleanText) &&
          !cleanText.startsWith(finalEmoji) &&
          !cleanText.endsWith(finalEmoji)
        ) {
          finalEmoji = '';
        }
        const payload: Partial<InlineButtonConfig> = {
          name: cleanName,
          text: cleanText,
          emoji: finalEmoji,
          customEmojiId: cleanCustomEmojiId,
          style: btnStyle,
          enabled: btnEnabled
        };
        if (!editingInlineButton.actionLocked) {
          payload.actionType = btnActionType;
          payload.url = btnActionType === 'url' ? btnUrl.trim() : '';
          payload.callbackData = btnActionType === 'callback' ? btnCallbackData.trim() : '';
          payload.callbackResponse = btnActionType === 'callback' ? btnCallbackResponse.trim() : '';
          payload.placement = btnPlacement;
        }
        const res = await api.updateInlineButton(editingInlineButton.key, payload);
        if (res.buttons) {
          setInlineButtonsMap(res.buttons);
        } else if (res.button) {
          setInlineButtonsMap((prev) => ({ ...prev, [res.button.key]: res.button }));
        }
        if (editingInlineButton.key === 'group_get_file' || editingInlineButton.key === 'group_get_link') {
          onRefreshTemplates();
        }
        toast.success('Inline button saved!');
      } else {
        const res = await api.createInlineButton({
          name: cleanName,
          text: cleanText,
          emoji: explicitFromText ? '' : btnEmoji.trim(),
          customEmojiId: cleanCustomEmojiId,
          actionType: btnActionType,
          url: btnActionType === 'url' ? btnUrl.trim() : '',
          callbackData: btnActionType === 'callback' ? btnCallbackData.trim() : '',
          callbackResponse: btnActionType === 'callback' ? btnCallbackResponse.trim() : '',
          style: btnStyle,
          placement: btnPlacement,
          enabled: btnEnabled
        });
        if (res.buttons) {
          setInlineButtonsMap(res.buttons);
        } else if (res.button) {
          setInlineButtonsMap((prev) => ({ ...prev, [res.button.key]: res.button }));
        }
        toast.success('New inline button added!');
      }
      setInlineModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save inline button');
    } finally {
      setBtnSaving(false);
    }
  };

  const handleToggleInlineButtonEnabled = async (btn: InlineButtonConfig) => {
    const nextEnabled = !(btn.enabled !== false && !btn.deleted);
    setBtnActionBusyKey(btn.key);
    try {
      const res = await api.updateInlineButton(btn.key, {
        enabled: nextEnabled,
        ...(btn.deleted && nextEnabled ? { deleted: false } : {})
      });
      if (res.buttons) {
        setInlineButtonsMap(res.buttons);
      } else if (res.button) {
        setInlineButtonsMap((prev) => ({ ...prev, [res.button.key]: res.button }));
      }
      if (btn.key === 'group_get_file' || btn.key === 'group_get_link') {
        onRefreshTemplates();
      }
      toast.success(nextEnabled ? `"${btn.name}" enabled` : `"${btn.name}" disabled`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to toggle button status');
    } finally {
      setBtnActionBusyKey(null);
    }
  };

  const handleDeleteInlineButton = async (btn: InlineButtonConfig) => {
    setBtnActionBusyKey(btn.key);
    try {
      const res = await api.deleteInlineButton(btn.key);
      if (res.buttons) {
        setInlineButtonsMap(res.buttons);
      }
      if (btn.key === 'group_get_file' || btn.key === 'group_get_link') {
        onRefreshTemplates();
      }
      toast.success(btn.isCustom ? `Deleted "${btn.name}"` : `Hidden "${btn.name}" (you can restore it anytime)`);
      if (editingInlineButton?.key === btn.key) {
        setInlineModalOpen(false);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete button');
    } finally {
      setBtnActionBusyKey(null);
    }
  };

  const handleRestoreInlineButton = async (btn: InlineButtonConfig) => {
    setBtnActionBusyKey(btn.key);
    try {
      const res = await api.restoreInlineButton(btn.key);
      if (res.buttons) {
        setInlineButtonsMap(res.buttons);
      } else if (res.button) {
        setInlineButtonsMap((prev) => ({ ...prev, [res.button.key]: res.button }));
      }
      if (btn.key === 'group_get_file' || btn.key === 'group_get_link') {
        onRefreshTemplates();
      }
      toast.success(`Restored "${btn.name}"`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to restore button');
    } finally {
      setBtnActionBusyKey(null);
    }
  };

  const handleResetInlineButton = async (btn: InlineButtonConfig, syncModal = false) => {
    setBtnActionBusyKey(btn.key);
    try {
      const res = await api.resetInlineButton(btn.key);
      if (res.buttons) {
        setInlineButtonsMap(res.buttons);
      } else if (res.button) {
        setInlineButtonsMap((prev) => ({ ...prev, [res.button.key]: res.button }));
      }
      if (syncModal && res.button) {
        setEditingInlineButton(res.button);
        setBtnName(res.button.name || '');
        setBtnText(res.button.text || '');
        setBtnEmoji(res.button.emoji || '');
        setBtnCustomEmojiId(res.button.customEmojiId || '');
        setBtnStyle((res.button.style as InlineButtonStyle) || 'primary');
        setBtnEnabled(res.button.enabled !== false);
      }
      if (btn.key === 'group_get_file' || btn.key === 'group_get_link') {
        onRefreshTemplates();
      }
      toast.success(`Reset "${btn.defaultName || btn.name}" to default`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reset button');
    } finally {
      setBtnActionBusyKey(null);
    }
  };

  const handleResetAllInlineButtons = async () => {
    setResettingAllButtons(true);
    try {
      const res = await api.resetAllInlineButtons();
      if (res.buttons) {
        setInlineButtonsMap(res.buttons);
      }
      onRefreshTemplates();
      toast.success('All built-in inline buttons restored to defaults!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reset inline buttons');
    } finally {
      setResettingAllButtons(false);
    }
  };

  const renderInlineButtonPreviewPill = (
    text: string,
    emoji?: string,
    customEmojiId?: string,
    style: InlineButtonStyle = 'primary'
  ) => {
    const styleClasses: Record<InlineButtonStyle, string> = {
      primary: 'bg-sky-500/20 border-sky-400/45 text-sky-100',
      success: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-100',
      danger: 'bg-rose-500/20 border-rose-400/45 text-rose-100',
      secondary: 'bg-zinc-800/90 border-zinc-600/60 text-zinc-100'
    };
    const explicitFromText = extractTgEmojiFromButtonText(text);
    const cleanId = explicitFromText?.customEmojiId || normalizeCustomEmojiInput(customEmojiId || '');
    const trimmedText = (explicitFromText ? explicitFromText.strippedText : text || '').trim();
    const trimmedEmoji = (emoji || '').trim();
    const shouldPrependEmoji =
      !cleanId &&
      Boolean(trimmedEmoji) &&
      !trimmedText.startsWith(trimmedEmoji) &&
      !trimmedText.endsWith(trimmedEmoji) &&
      !hasLeadingOrTrailingEmoji(trimmedText);

    return (
      <div
        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold shadow-sm max-w-full ${styleClasses[style] || styleClasses.primary}`}
      >
        {cleanId ? (
          <span
            title={`Custom Emoji ID: ${cleanId}`}
            className="px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/40 text-amber-200 font-mono text-[10px] shrink-0"
          >
            ✨ ID:{cleanId.slice(-4)}
          </span>
        ) : shouldPrependEmoji ? (
          <span className="shrink-0 leading-none">{trimmedEmoji}</span>
        ) : null}
        <span className="truncate">{trimmedText || 'Button Text'}</span>
      </div>
    );
  };

  const renderInlineButtonModal = () => {
    if (!inlineModalOpen) return null;
    const isEditing = Boolean(editingInlineButton);
    const isActionLocked = Boolean(editingInlineButton?.actionLocked);
    const cleanCustomId = normalizeCustomEmojiInput(btnCustomEmojiId);
    const quickEmojis = ['📁', '🔗', '💬', '🎬', '🔄', '❌', '⬅️', '➡️', '🌐', '📱', '✅', '📢', '👥', '🛡️', '👑', '📋', '💎', '⚡'];

    return createPortal(
      <div
        onClick={() => !btnSaving && setInlineModalOpen(false)}
        className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 backdrop-blur-[6px] overflow-y-auto overscroll-contain"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="glass-panel w-full max-w-lg md:max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl p-4 sm:p-5 border border-sky-500/35 space-y-4 my-auto relative"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-500/30 flex items-center justify-center shrink-0">
                <MousePointerClick className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-white text-sm truncate">
                  {isEditing ? `Edit Button: ${editingInlineButton?.name}` : 'Add New Inline Button'}
                </h4>
                <p className="text-[11px] text-zinc-400 truncate">
                  {isEditing
                    ? editingInlineButton?.actionDescription || 'Customize button name, label, and emoji'
                    : 'Create a custom Telegram inline button for bot menus'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => !btnSaving && setInlineModalOpen(false)}
              aria-label="Close modal"
              className="app-close-btn w-8 h-8 rounded-xl border border-transparent bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Live Telegram Button Preview */}
          <div className="p-3 rounded-2xl bg-[#0e1118] border border-zinc-800 flex flex-col items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider font-bold text-zinc-500">Live Telegram Button Preview</span>
            {renderInlineButtonPreviewPill(btnText, btnEmoji, cleanCustomId, btnStyle)}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Button Name (Admin Label)</label>
              <input
                type="text"
                value={btnName}
                onChange={(e) => setBtnName(e.target.value)}
                placeholder="e.g. Support Channel"
                className="w-full bg-[#101018] border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Button Text (Shown on Telegram)</label>
              <input
                type="text"
                value={btnText}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setBtnText(nextVal);
                  if (
                    btnEmoji &&
                    hasLeadingOrTrailingEmoji(nextVal) &&
                    !nextVal.trim().startsWith(btnEmoji.trim()) &&
                    !nextVal.trim().endsWith(btnEmoji.trim())
                  ) {
                    setBtnEmoji('');
                  }
                }}
                placeholder="e.g. Join Official Channel"
                className="w-full bg-[#101018] border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
              />
              {editingInlineButton?.defaultText && /\{[^}]+\}/.test(editingInlineButton.defaultText) && (
                <p className="text-[10px] text-amber-300/90 mt-1 font-mono">
                  Supports placeholder: {editingInlineButton.defaultText.match(/\{[^}]+\}/g)?.join(', ')}
                </p>
              )}
            </div>
          </div>

          {/* Unicode Emoji & Telegram Premium Custom Emoji ID */}
          <div className="p-3.5 rounded-2xl bg-[#0f0f18] border border-zinc-800 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-zinc-300">Normal Unicode Emoji</label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={btnEmoji}
                    onChange={(e) => setBtnEmoji(e.target.value)}
                    placeholder="Empty (no emoji)"
                    className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setBtnEmoji('')}
                    disabled={!btnEmoji}
                    title="Remove Normal Unicode Emoji"
                    className="px-2.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 disabled:hover:bg-rose-500/15 text-rose-200 border border-rose-500/30 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:cursor-default shrink-0 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-amber-300 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>Premium Custom Emoji ID</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={btnCustomEmojiId}
                    onChange={(e) => setBtnCustomEmojiId(normalizeCustomEmojiInput(e.target.value))}
                    placeholder="5432109876543210987 or <tg-emoji...>"
                    className="flex-1 min-w-0 bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setBtnCustomEmojiId('')}
                    disabled={!btnCustomEmojiId}
                    title="Clear Premium Custom Emoji ID"
                    className="px-2.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 border border-zinc-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:cursor-default shrink-0 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] text-zinc-400 block">Quick Unicode Emoji Picker (tap to select or remove):</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setBtnEmoji('')}
                  className={`h-7 px-2 rounded-lg text-[10px] font-semibold flex items-center justify-center border transition-all cursor-pointer ${
                    !btnEmoji
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600'
                  }`}
                >
                  🚫 None
                </button>
                {quickEmojis.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setBtnEmoji(em)}
                    className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center border transition-all cursor-pointer ${
                      btnEmoji === em
                        ? 'bg-sky-500/25 border-sky-400 text-white scale-105'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[10px] text-zinc-400 leading-relaxed">
              When a valid Telegram Premium Custom Emoji ID is set, the bot attaches it via Telegram Bot API <code className="text-amber-300">icon_custom_emoji_id</code>. Use <code className="text-sky-300">/emojiid</code> in the bot to inspect any custom emoji ID.
            </p>
          </div>

          {/* Button Action (URL or Callback Data) */}
          <div className="p-3.5 rounded-2xl bg-[#0f0f18] border border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-white flex items-center gap-1.5">
                {isActionLocked && <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                <span>Button Action ({btnActionType === 'url' ? 'URL' : 'Callback Data'})</span>
              </label>
              {isActionLocked && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                  Functionality Preserved
                </span>
              )}
            </div>

            {isActionLocked ? (
              <div className="space-y-2">
                <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300 break-all">
                  {editingInlineButton?.actionType === 'url'
                    ? `URL → ${editingInlineButton?.url || editingInlineButton?.defaultUrl}`
                    : `Callback → ${editingInlineButton?.callbackData || editingInlineButton?.defaultCallbackData}`}
                </div>
                <p className="text-[11px] text-zinc-400">
                  Built-in button actions are protected so changing the Name, Text, or Emoji updates the appearance everywhere without altering what the button does.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBtnActionType('url')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      btnActionType === 'url'
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    🌐 Open URL Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setBtnActionType('callback')}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      btnActionType === 'callback'
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400/60'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    ⚡ Callback Action
                  </button>
                </div>

                {btnActionType === 'url' ? (
                  <div>
                    <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Target URL</label>
                    <input
                      type="text"
                      value={btnUrl}
                      onChange={(e) => setBtnUrl(e.target.value)}
                      placeholder="https://t.me/yourchannel"
                      className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Callback Data (max 64 bytes)</label>
                      <input
                        type="text"
                        value={btnCallbackData}
                        onChange={(e) => setBtnCallbackData(e.target.value)}
                        placeholder="e.g. custom_help_info"
                        className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Popup Response Message (Optional)</label>
                      <input
                        type="text"
                        value={btnCallbackResponse}
                        onChange={(e) => setBtnCallbackResponse(e.target.value)}
                        placeholder="Text shown when user taps this button"
                        className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Display Placement in Bot</label>
                  <select
                    value={btnPlacement}
                    onChange={(e) => setBtnPlacement(e.target.value as InlineButtonPlacement)}
                    className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value="start_welcome">/start Welcome Menu</option>
                    <option value="force_sub">Force Subscribe Prompt</option>
                    <option value="both">Both (/start &amp; Force Sub)</option>
                    <option value="none">Saved Only (Do not auto-attach)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Style & Enable/Disable */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div>
              <label className="text-xs font-semibold text-zinc-300 block mb-1.5">Button Color Style</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['primary', 'success', 'danger', 'secondary'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBtnStyle(st)}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold capitalize border transition-all cursor-pointer ${
                      btnStyle === st
                        ? 'bg-sky-500/20 text-sky-200 border-sky-400'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-2xl bg-[#0f0f18] border border-zinc-800">
              <div>
                <div className="text-xs font-bold text-white">Button Status</div>
                <div className="text-[10px] text-zinc-400">{btnEnabled ? 'Active in bot menus' : 'Disabled / hidden'}</div>
              </div>
              <button
                type="button"
                onClick={() => setBtnEnabled(!btnEnabled)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  btnEnabled
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
              >
                {btnEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInlineModalOpen(false)}
              disabled={btnSaving}
              className="py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer transition-all"
            >
              Cancel
            </button>
            {isEditing && !editingInlineButton?.isCustom && (
              <button
                type="button"
                onClick={() => editingInlineButton && handleResetInlineButton(editingInlineButton, true)}
                disabled={btnSaving || btnActionBusyKey === editingInlineButton?.key}
                className="py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Default</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveInlineButton}
              disabled={btnSaving}
              className="flex-1 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold cursor-pointer shadow-md shadow-sky-500/25 disabled:opacity-50 transition-all"
            >
              {btnSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Button'}
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  const renderTemplateEditModal = () => {
    if (!editingTemplate) return null;

    return createPortal(
      <div
        ref={modalScrollRef}
        onClick={() => setEditingTemplate(null)}
        className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 backdrop-blur-[6px] overflow-y-auto overscroll-contain"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="glass-panel w-full max-w-lg md:max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl p-4 sm:p-5 border border-red-500/35 space-y-4 my-auto relative"
        >
          {/* Subtle top border glow */}
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-[1.5px] pointer-events-none"
            style={{ background: 'linear-gradient(90deg, transparent, #ef4444, transparent)' }}
          />

          <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
                <Edit2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-white text-sm truncate">{editingTemplate.name}</h4>
                <p className="text-[11px] text-zinc-400 truncate">{editingTemplate.description || 'Edit bot message template'}</p>
              </div>
            </div>
            <button
              onClick={() => setEditingTemplate(null)}
              aria-label="Close modal"
              className="app-close-btn w-8 h-8 rounded-xl border border-transparent bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
              <label className="text-xs font-semibold text-zinc-300">Message Text (HTML format)</label>
              <span className="text-[10px] text-zinc-500">Supports &lt;b&gt;, &lt;i&gt;, &lt;code&gt;</span>
            </div>
            <textarea
              ref={textareaRef}
              rows={5}
              value={templateContent}
              onChange={(e) => {
                setTemplateContent(e.target.value);
                syncTextareaSelection(e.currentTarget, templateSelectionRef);
              }}
              onSelect={(e) => syncTextareaSelection(e.currentTarget, templateSelectionRef)}
              onKeyUp={(e) => syncTextareaSelection(e.currentTarget, templateSelectionRef)}
              onClick={(e) => syncTextareaSelection(e.currentTarget, templateSelectionRef)}
              onBlur={(e) => syncTextareaSelection(e.currentTarget, templateSelectionRef)}
              className="w-full bg-[#101018] border border-zinc-700/80 rounded-2xl p-3.5 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/40"
              placeholder="Type your bot message..."
            />
          </div>

          {/* Rich Media Attachment for /start & Group Welcome Messages */}
          {(editingTemplate.key === 'START_MESSAGE' || editingTemplate.key === 'GROUP_WELCOME_MESSAGE') && (
            <div className="p-3.5 rounded-2xl bg-[#0f0f18] border border-zinc-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-white">Attached Media Header</label>
                <span className="text-[10px] text-zinc-400">
                  {editingTemplate.key === 'START_MESSAGE' ? 'Photo, Video, Audio, or User Photo' : 'Optional Photo or Video'}
                </span>
              </div>

              <div className={`grid gap-1.5 ${editingTemplate.key === 'START_MESSAGE' ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'}`}>
                {(editingTemplate.key === 'START_MESSAGE'
                  ? (['none', 'photo', 'video', 'audio', 'user_photo'] as const)
                  : (['none', 'photo', 'video'] as const)
                ).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTemplateMediaType(m)}
                    className={`min-w-0 py-2 px-1 sm:px-2 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer truncate ${
                      templateMediaType === m
                        ? 'bg-blue-600/20 text-sky-300 border-blue-500/60 shadow-sm'
                        : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {m === 'none'
                      ? 'None'
                      : m === 'photo'
                      ? '📸 Photo'
                      : m === 'video'
                      ? '🎥 Video'
                      : m === 'audio'
                      ? '🎵 Audio'
                      : '👤 User Photo'}
                  </button>
                ))}
              </div>

              {templateMediaType === 'user_photo' && editingTemplate.key === 'START_MESSAGE' && (
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200">
                  Fetches and sends the user&apos;s own Telegram profile photo automatically on normal <code>/start</code> (falls back cleanly to text if they have none).
                </div>
              )}

              {templateMediaType !== 'none' && templateMediaType !== 'user_photo' && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={templateMediaUrl}
                    onChange={(e) => setTemplateMediaUrl(e.target.value)}
                    placeholder={
                      templateMediaType === 'photo'
                        ? 'https://example.com/banner.jpg, Telegram file_id, or upload'
                        : templateMediaType === 'audio'
                        ? 'https://example.com/audio.mp3, Telegram file_id, or upload'
                        : 'https://example.com/video.mp4, Telegram file_id, or upload'
                    }
                    className="w-full bg-zinc-950 border border-zinc-700/80 rounded-xl py-2 px-3 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/40"
                  />

                  <div className="flex items-center gap-2">
                    <label className="flex-1 py-2 px-3 rounded-xl border border-dashed border-red-500/40 hover:border-red-400 bg-red-500/10 hover:bg-red-500/15 flex items-center justify-center gap-1.5 cursor-pointer text-xs text-red-300 font-semibold transition-all">
                      <span>📁 Choose {templateMediaType === 'photo' ? 'Photo' : templateMediaType === 'audio' ? 'Audio' : 'Video'} from Device</span>
                      <input
                        type="file"
                        accept={templateMediaType === 'photo' ? 'image/*' : templateMediaType === 'audio' ? 'audio/*' : 'video/*'}
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const formData = new FormData();
                            formData.append('file', file);
                            formData.append('fileType', templateMediaType);
                            formData.append('fileName', file.name);
                            const data = await api.uploadFile(formData);
                            if (data.success && (data.fileId || data.uploadedFileId)) {
                              setTemplateMediaUrl(data.uploadedFileId || data.fileId);
                            } else {
                              alert('Upload failed');
                            }
                          } catch (err: any) {
                            alert(err.message || 'Upload error');
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Available Placeholders / Variables */}
          <div className="text-[11px] text-zinc-400">
            <span className="font-medium text-zinc-300">Quick Variables (Tap to insert):</span>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {editingTemplate.key === 'START_MESSAGE' && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    insertAtCursor(
                      textareaRef.current,
                      templateContent,
                      '@username',
                      setTemplateContent,
                      templateSelectionRef
                    )
                  }
                  className="bg-indigo-950/70 border border-indigo-500/50 px-2 py-1 rounded-lg text-indigo-300 text-[10px] font-mono hover:bg-indigo-900/60 cursor-pointer font-bold transition-all active:scale-95"
                >
                  +@username
                </button>
              )}
              {(editingTemplate.variables || ['user_name', 'user_id', 'bot_name']).map((v) => (
                <button
                  key={v}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    insertAtCursor(
                      textareaRef.current,
                      templateContent,
                      `{${v}}`,
                      setTemplateContent,
                      templateSelectionRef
                    )
                  }
                  className="bg-zinc-800/90 border border-zinc-700/80 px-2 py-1 rounded-lg text-red-400 text-[10px] font-mono hover:bg-zinc-700 cursor-pointer transition-all active:scale-95"
                >
                  +{`{${v}}`}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => handleResetSingleTemplate(editingTemplate)}
              disabled={resettingTemplateKey === editingTemplate.key || templateSaving}
              className="px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700 text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 transition-all active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{resettingTemplateKey === editingTemplate.key ? 'Resetting...' : 'Reset Default'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingTemplate(null)}
              className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-red-600/30 transition-all active:scale-95"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveTemplate}
              disabled={templateSaving}
              className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-blue-600/30 disabled:opacity-50 transition-all active:scale-95"
            >
              {templateSaving ? 'Saving...' : 'Save Template'}
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  // Add sub-admin
  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createAdmin(newAdminData);
      setShowAddAdmin(false);
      loadAdmins();
      setNewAdminData({
        telegramId: '',
        name: '',
        password: '',
        permissions: {
          files_view: true,
          files_add: true,
          files_edit: true,
          files_delete: false,
          links_view: true,
          links_add: true,
          links_edit: true,
          links_delete: false,
          messages_view: true,
          messages_edit: false,
          admins_manage: false,
          design_edit: false,
          settings_edit: false,
          cleanup_manage: false
        }
      });
      toast.success('Sub-admin created successfully!');
    } catch (err: any) {
      toast.error(err.message || 'Failed to add admin');
    }
  };

  const handleStartEditAdmin = (adm: any) => {
    setEditingAdmin(adm);
    setEditAdminForm({
      name: adm.name || '',
      password: '',
      enabled: adm.enabled !== false,
      permissions: {
        files_view: Boolean(adm.permissions?.files_view),
        files_add: Boolean(adm.permissions?.files_add),
        files_edit: Boolean(adm.permissions?.files_edit),
        files_delete: Boolean(adm.permissions?.files_delete),
        links_view: Boolean(adm.permissions?.links_view),
        links_add: Boolean(adm.permissions?.links_add),
        links_edit: Boolean(adm.permissions?.links_edit),
        links_delete: Boolean(adm.permissions?.links_delete),
        messages_view: Boolean(adm.permissions?.messages_view),
        messages_edit: Boolean(adm.permissions?.messages_edit),
        admins_manage: Boolean(adm.permissions?.admins_manage),
        design_edit: Boolean(adm.permissions?.design_edit),
        settings_edit: Boolean(adm.permissions?.settings_edit),
        cleanup_manage: Boolean(adm.permissions?.cleanup_manage),
      }
    });
  };

  const handleUpdateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdmin) return;
    setSavingAdmin(true);
    try {
      const payload: any = {
        name: editAdminForm.name.trim(),
        enabled: editAdminForm.enabled,
        permissions: editAdminForm.permissions
      };
      if (editAdminForm.password && editAdminForm.password.trim().length >= 6) {
        payload.password = editAdminForm.password.trim();
      }
      await api.updateAdmin(editingAdmin.id, payload);
      toast.success(`Sub-admin "${editAdminForm.name}" updated successfully!`);
      setEditingAdmin(null);
      await loadAdmins();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update admin');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminStatus = async (adm: any) => {
    try {
      const nextStatus = adm.enabled === false;
      await api.updateAdmin(adm.id, { enabled: nextStatus });
      toast.success(`Admin "${adm.name}" ${nextStatus ? 'enabled' : 'disabled'}`);
      await loadAdmins();
    } catch (err: any) {
      toast.error(err.message || 'Failed to change admin status');
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    if (!confirm('Are you sure you want to remove this admin?')) return;
    try {
      await api.deleteAdmin(id);
      loadAdmins();
      toast.success('Sub-admin removed successfully');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete admin');
    }
  };

  // Sub Force Channel Management Handlers
  const handleAddForceSubChannel = async () => {
    const cleanChatId = newChannelChatId.trim();
    const cleanInviteLink = newChannelInviteLink.trim();
    if (!cleanChatId) {
      toast.error('Please enter the Channel ID or Username');
      return;
    }

    setAddingChannel(true);
    setPendingAllowChatError(null);
    try {
      const res = await api.addForceSubChannel({
        chatId: cleanChatId,
        inviteLink: cleanInviteLink || undefined
      });
      setBotSettings((prev: any) => ({
        ...prev,
        requiredChannels: Array.isArray(res.channels) ? res.channels : prev.requiredChannels
      }));
      setNewChannelChatId('');
      setNewChannelInviteLink('');
      onRefreshSettings();
      toast.success(
        res.detectedByTelegram
          ? `Detected "${res.channel.name}" and added to Sub Force!`
          : `Added "${res.channel.name}" to Sub Force!`
      );
    } catch (err: any) {
      if (err?.requiresAllowChat && err?.resolvedChat) {
        setPendingAllowChatError(err.resolvedChat);
      }
      toast.error(err?.message || 'Failed to add channel');
    } finally {
      setAddingChannel(false);
    }
  };

  const handleSyncBotChannels = async () => {
    setSyncingChannels(true);
    try {
      const res = await api.syncChannels();
      setBotSettings((prev: any) => ({
        ...prev,
        requiredChannels: Array.isArray(res.channels) ? res.channels : prev.requiredChannels
      }));
      onRefreshSettings();
      toast.success(res.message || `Synced ${res.channels?.length || 0} channel(s)`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to sync bot channels');
    } finally {
      setSyncingChannels(false);
    }
  };

  const handleAllowSubForceChannelChat = async (
    target: { chatId: string; name?: string; type?: 'channel' | 'supergroup' | 'group'; username?: string },
    retryAddAfterAllow: boolean = false
  ) => {
    setWhitelistSaving(true);
    try {
      const wlRes = await api.addAllowedChat({
        chatId: target.chatId,
        title: target.name,
        type: target.type || 'channel',
        username: target.username
      });
      setChatWhitelistEnabled(Boolean(wlRes.chatWhitelistEnabled));
      setAllowedChats(Array.isArray(wlRes.allowedChats) ? wlRes.allowedChats : []);

      if (retryAddAfterAllow) {
        const res = await api.addForceSubChannel({
          chatId: newChannelChatId.trim() || target.chatId,
          inviteLink: newChannelInviteLink.trim() || undefined
        });
        setBotSettings((prev: any) => ({
          ...prev,
          requiredChannels: Array.isArray(res.channels) ? res.channels : prev.requiredChannels
        }));
        setPendingAllowChatError(null);
        setNewChannelChatId('');
        setNewChannelInviteLink('');
        toast.success(`Allowed chat & added "${res.channel.name}" to Sub Force!`);
      } else {
        toast.success(`Allow Chat granted for ${target.name || target.chatId}`);
      }
      onRefreshSettings();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to grant Allow Chat permission');
    } finally {
      setWhitelistSaving(false);
    }
  };

  const handleToggleChannel = async (channelId: string, currentEnabled: boolean) => {
    const nextEnabled = !currentEnabled;
    setBotSettings((prev: any) => {
      const existing = Array.isArray(prev.requiredChannels) ? prev.requiredChannels : [];
      const updated = existing.map((c: any) => 
        c.id === channelId ? { ...c, enabled: nextEnabled } : c
      );
      return { ...prev, requiredChannels: updated };
    });

    try {
      await api.toggleChannel(channelId, nextEnabled);
      onRefreshSettings();
      toast.success(nextEnabled ? 'Channel enabled for Sub Force' : 'Channel disabled & excluded from Sub Force');
    } catch (err: any) {
      setBotSettings((prev: any) => {
        const existing = Array.isArray(prev.requiredChannels) ? prev.requiredChannels : [];
        const reverted = existing.map((c: any) => 
          c.id === channelId ? { ...c, enabled: currentEnabled } : c
        );
        return { ...prev, requiredChannels: reverted };
      });
      toast.error(err.message || 'Failed to toggle channel status');
    }
  };

  const handleToggleChannelAutoApprove = async (channelId: string, currentAutoApprove: boolean) => {
    const nextAutoApprove = !currentAutoApprove;
    setBotSettings((prev: any) => {
      const existing = Array.isArray(prev.requiredChannels) ? prev.requiredChannels : [];
      const updated = existing.map((c: any) =>
        c.id === channelId ? { ...c, autoApprove: nextAutoApprove } : c
      );
      return { ...prev, requiredChannels: updated };
    });

    try {
      await api.toggleChannelAutoApprove(channelId, nextAutoApprove);
      onRefreshSettings();
      toast.success(nextAutoApprove ? 'Auto Approval ON for this channel' : 'Auto Approval OFF (Request Only mode)');
    } catch (err: any) {
      setBotSettings((prev: any) => {
        const existing = Array.isArray(prev.requiredChannels) ? prev.requiredChannels : [];
        const reverted = existing.map((c: any) =>
          c.id === channelId ? { ...c, autoApprove: currentAutoApprove } : c
        );
        return { ...prev, requiredChannels: reverted };
      });
      toast.error(err.message || 'Failed to toggle channel auto approval');
    }
  };

  const handleOpenForceSubTemplate = () => {
    const forceSubTpl = templates['FORCESUB_PROMPT'];
    if (forceSubTpl) {
      setEditingTemplate(forceSubTpl);
      setTemplateContent(forceSubTpl.content);
      setTemplateMediaType(forceSubTpl.mediaType || 'none');
      setTemplateMediaUrl(forceSubTpl.mediaUrl || '');
    } else {
      setSubView('templates');
    }
  };

  const handleRemoveForceSubChannel = async (channelId: string) => {
    const prevList = Array.isArray(botSettings.requiredChannels) ? botSettings.requiredChannels : [];
    setBotSettings((prev: any) => ({
      ...prev,
      requiredChannels: prevList.filter((c: any) => c.id !== channelId && c.chatId !== channelId)
    }));
    try {
      const res = await api.removeForceSubChannel(channelId);
      setBotSettings((prev: any) => ({
        ...prev,
        requiredChannels: Array.isArray(res.channels) ? res.channels : prev.requiredChannels
      }));
      onRefreshSettings();
      toast.success('Channel removed from Sub Force');
    } catch (err: any) {
      setBotSettings((prev: any) => ({ ...prev, requiredChannels: prevList }));
      toast.error(err?.message || 'Failed to remove channel');
    }
  };

  const handleSaveForceSubChannels = async () => {
    await savePartialBotSetting(
      'forceSub',
      {
        forceSubEnabled: Boolean(botSettings.forceSubEnabled),
        requiredChannels: Array.isArray(botSettings.requiredChannels) ? botSettings.requiredChannels : []
      },
      'Sub Force settings saved!'
    );
  };

  const handleRegisterWebhook = async () => {
    if (!webhookAppUrl.trim()) {
      setWebhookStatusMsg({ type: 'error', text: 'Please enter a valid Application URL' });
      toast.error('Please enter a valid Application URL');
      return;
    }
    setWebhookLoading(true);
    setWebhookStatusMsg(null);
    try {
      const res = await api.setWebhook(webhookAppUrl.trim());
      if (res.ok) {
        setWebhookStatusMsg({ type: 'success', text: 'Telegram webhook registered successfully!' });
        toast.success('Telegram webhook registered successfully!');
      } else {
        const errText = res.description || 'Webhook registration error';
        setWebhookStatusMsg({ type: 'error', text: errText });
        toast.error(errText);
      }
    } catch (err: any) {
      const errText = err.message || 'Webhook failed';
      setWebhookStatusMsg({ type: 'error', text: errText });
      toast.error(errText);
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleCheckBotInfo = async () => {
    setWebhookLoading(true);
    setWebhookStatusMsg(null);
    try {
      const res = await api.getBotInfo();
      if (res.ok && res.result) {
        setWebhookStatusMsg({
          type: 'success',
          text: `Connected: @${res.result.username} (${res.result.first_name || 'Bot'})`,
          details: res.result
        });
      } else {
        setWebhookStatusMsg({ type: 'error', text: res.description || 'Bot token invalid or unreachable' });
      }
    } catch (err: any) {
      setWebhookStatusMsg({ type: 'error', text: err.message || 'Connection test failed' });
    } finally {
      setWebhookLoading(false);
    }
  };

  // Broadcast Handlers
  const parseBroadcastTargetTokens = (raw: string): string[] => {
    return Array.from(
      new Set(
        raw
          .split(/[\s,;]+/)
          .map((t) => t.trim())
          .filter(Boolean)
      )
    );
  };

  const handleToggleQuickPickUser = (uid: string) => {
    const existing = parseBroadcastTargetTokens(broadcastTargetInput);
    const has = existing.includes(uid);
    const next = has ? existing.filter((x) => x !== uid) : [...existing, uid];
    setBroadcastTargetInput(next.join(', '));
  };

  const handleSendBroadcast = async () => {
    if (broadcastMediaType === 'text' && !broadcastMessage.trim()) {
      toast.error('Please enter a notification message to broadcast.');
      return;
    }
    if (broadcastMediaType !== 'text' && broadcastMediaSource === 'upload' && !broadcastFile) {
      toast.error('Please select a media file to upload from your device.');
      return;
    }
    if (broadcastMediaType !== 'text' && broadcastMediaSource === 'url' && !broadcastMediaUrl.trim()) {
      toast.error('Please enter a media URL or Telegram file_id.');
      return;
    }

    const parsedTargets = broadcastTargetMode === 'specific'
      ? parseBroadcastTargetTokens(broadcastTargetInput)
      : [];
    if (broadcastTargetMode === 'specific' && parsedTargets.length === 0) {
      toast.error('Enter at least one Telegram User ID or @username for targeted broadcast.');
      return;
    }

    setBroadcastSending(true);
    setBroadcastResult(null);

    try {
      let res;
      if (broadcastMediaType !== 'text' && broadcastMediaSource === 'upload' && broadcastFile) {
        const formData = new FormData();
        formData.append('media', broadcastFile);
        formData.append('mediaType', broadcastMediaType);
        if (broadcastMessage.trim()) formData.append('message', broadcastMessage.trim());
        if (broadcastPin) formData.append('pinMessage', 'true');
        if (parsedTargets.length > 0) {
          formData.append('targetUserIds', JSON.stringify(parsedTargets));
        }
        res = await api.sendBroadcast(formData);
      } else {
        res = await api.sendBroadcast({
          mediaType: broadcastMediaType,
          message: broadcastMessage.trim() || undefined,
          mediaUrl: (broadcastMediaType !== 'text' && broadcastMediaSource === 'url') ? broadcastMediaUrl.trim() : undefined,
          pinMessage: broadcastPin,
          ...(parsedTargets.length > 0 ? { targetUserIds: parsedTargets } : {})
        });
      }

      setBroadcastResult({
        type: 'success',
        text: res.message,
        details: {
          total: res.total,
          sent: res.sent,
          failed: res.failed,
          timedOut: res.timedOut,
          cancelled: res.cancelled,
          durationMs: res.durationMs
        }
      });
    } catch (err: any) {
      setBroadcastResult({
        type: 'error',
        text: err.message || 'Failed to send broadcast'
      });
    } finally {
      setBroadcastSending(false);
    }
  };

  const handleTestBroadcast = async () => {
    if (broadcastMediaType === 'text' && !broadcastMessage.trim()) {
      alert('Please enter a notification message to test.');
      return;
    }
    if (broadcastMediaType !== 'text' && broadcastMediaSource === 'upload' && !broadcastFile) {
      alert('Please select a media file to upload.');
      return;
    }
    if (broadcastMediaType !== 'text' && broadcastMediaSource === 'url' && !broadcastMediaUrl.trim()) {
      alert('Please enter a media URL or Telegram file_id.');
      return;
    }

    setBroadcastTesting(true);
    setBroadcastResult(null);

    try {
      let res;
      if (broadcastMediaType !== 'text' && broadcastMediaSource === 'upload' && broadcastFile) {
        const formData = new FormData();
        formData.append('media', broadcastFile);
        formData.append('mediaType', broadcastMediaType);
        if (broadcastMessage.trim()) formData.append('message', broadcastMessage.trim());
        if (broadcastPin) formData.append('pinMessage', 'true');
        res = await api.sendTestBroadcast(formData);
      } else {
        res = await api.sendTestBroadcast({
          mediaType: broadcastMediaType,
          message: broadcastMessage.trim() || undefined,
          mediaUrl: (broadcastMediaType !== 'text' && broadcastMediaSource === 'url') ? broadcastMediaUrl.trim() : undefined,
          pinMessage: broadcastPin
        });
      }

      setBroadcastResult({
        type: 'success',
        text: res.message
      });
    } catch (err: any) {
      setBroadcastResult({
        type: 'error',
        text: err.message || 'Test broadcast failed'
      });
    } finally {
      setBroadcastTesting(false);
    }
  };

  // -------------------------------------------------------------
  // SUB-VIEW: MENU
  // -------------------------------------------------------------
  if (subView === 'menu') {
    return (
      <div className="space-y-4 pb-28 md:pb-8">
        {/* Admin Profile Header Card (Liquid Glass Capsule with 7-Tap Webhook Setup Gesture) */}
        <div 
          onClick={handleHeaderSecretTap}
          title="Admin Profile"
          className={`glass-panel lg-rise tap rounded-full py-3 sm:py-3.5 px-3.5 sm:px-5 flex items-center justify-between gap-2.5 sm:gap-3 cursor-pointer select-none ${
            gestureFeedback
              ? '!border-emerald-400/60 shadow-[0_0_30px_rgba(52,211,153,0.35)]'
              : ''
          }`}
        >
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
            {/* Dynamic Telegram Profile Photo with Minimalist User Account SVG Fallback */}
            <div className="w-11 h-11 shrink-0 rounded-full overflow-hidden flex items-center justify-center bg-white/10 border border-white/20 text-white/85 shadow-[0_6px_16px_rgba(0,0,0,0.28)]">
              {ownerAvatarSrc && !ownerAvatarError ? (
                <img
                  src={ownerAvatarSrc}
                  alt={currentUser.name || 'Admin'}
                  onError={handleOwnerAvatarError}
                  className="w-full h-full object-cover"
                />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 text-white/80"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20 21a8 8 0 0 0-16 0" />
                  <circle cx="12" cy="8" r="4" />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">
                {currentUser.name}
              </div>
              <div className="text-xs text-white/55 font-mono mt-0.5 truncate tabular-nums">
                ID: {currentUser.telegramId}
              </div>
            </div>
          </div>

          <div className="shrink-0 text-right pr-1">
            <span className={`lg-badge text-[11px] font-bold tracking-wide ${
              currentUser.role?.toLowerCase() === 'owner' ? 'text-amber-300' : 'text-white/85'
            }`}>
              <span className="lg-dot" />
              {currentUser.role?.toLowerCase() === 'owner' ? 'Owner' : 'Admin'}
            </span>
          </div>
        </div>

        {/* Smooth Animated Admin Details Popup */}
        {showAdminDetailsPopup && createPortal(
          <div 
            className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/75 backdrop-blur-[6px]"
            onClick={() => setShowAdminDetailsPopup(false)}
          >
            <div 
              className="glass-panel w-full max-w-sm max-h-[90dvh] overflow-y-auto overscroll-contain rounded-[24px] p-4 sm:p-5 text-white relative"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header Title */}
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="lg-tile w-8 h-8 rounded-xl bg-[#7c9cff]/20 flex items-center justify-center text-[#7c9cff] shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-white tracking-tight truncate">Admin Details</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAdminDetailsPopup(false)}
                  aria-label="Close modal"
                  className="tap app-close-btn w-7 h-7 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/10 text-white/70 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Full Telegram Details */}
              <div className="space-y-3 pt-4">
                <div className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider block">Admin ID</span>
                  <span className="text-sm font-mono font-bold text-white block select-all break-all">{currentUser.telegramId || currentUser.id || 'N/A'}</span>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider block">Username</span>
                  <span className="text-sm font-mono font-bold text-[#7c9cff] block select-all break-all">
                    {currentUser.username ? (currentUser.username.startsWith('@') ? currentUser.username : `@${currentUser.username}`) : `@${(currentUser.name || 'admin').toLowerCase().replace(/\s+/g, '_')}`}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider block">Role</span>
                  <span className="text-xs font-bold text-amber-300 block uppercase tracking-wide">
                    {currentUser.role === 'owner' ? 'Owner / Super Administrator' : 'Administrator'}
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider block">Credentials</span>
                  <span className="text-xs font-mono text-white/75 block break-all">
                    Authorized Session Token ({currentUser.role || 'admin'})
                  </span>
                </div>
              </div>

              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setShowAdminDetailsPopup(false)}
                  className="tap w-full py-2.5 px-4 rounded-xl bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Menu Items */}
        <div className="more-menu-grid lg-rise">
          {/* Switch Bot & Fleet Management (Main Panel Only) */}
          {onOpenBotSwitcher && (
            <button
              onClick={() => onOpenBotSwitcher()}
              className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer bg-white/[0.02]"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="lg-tile shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--a) 24%, rgba(255,255,255,.06))',
                    '--c': 'rgba(124,156,255,0.45)',
                  } as React.CSSProperties}
                >
                  <Bot className="w-4 h-4 text-sky-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    <span>Switch Bot &amp; Fleet Manager</span>
                    <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-white/10 text-sky-200 font-semibold border border-white/20">
                      Multi-Bot
                    </span>
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
            </button>
          )}

          {/* Templates */}
          <button
            onClick={() => setSubView('templates')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #60a5fa 20%, rgba(255,255,255,.06))' }}>
                <MessageSquare className="w-4 h-4 text-sky-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">Message Templates</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Inline Button Manager */}
          <button
            onClick={() => setSubView('inline_buttons')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #38bdf8 22%, rgba(255,255,255,.06))' }}>
                <MousePointerClick className="w-4 h-4 text-sky-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>🔘 Inline Button Manager</span>
                  {Object.keys(inlineButtonsMap).length > 0 && (
                    <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-200 font-mono font-semibold tabular-nums border border-sky-400/25">
                      {Object.values(inlineButtonsMap).filter((b) => b.enabled !== false && !b.deleted).length}/{Object.values(inlineButtonsMap).filter((b) => !b.deleted).length} Active
                    </span>
                  )}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Admins */}
          <button
            onClick={() => setSubView('admins')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #818cf8 20%, rgba(255,255,255,.06))' }}>
                <Users className="w-4 h-4 text-indigo-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">Sub-Admins &amp; Permissions</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Bot Settings */}
          <button
            onClick={() => setSubView('settings')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #fbbf24 20%, rgba(255,255,255,.06))' }}>
                <Settings className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white truncate">Bot Settings</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Sub Force */}
          <button
            onClick={() => setSubView('sub_force')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #6366f1 22%, rgba(255,255,255,.06))' }}>
                <Radio className="w-4 h-4 text-indigo-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Sub Force</span>
                  <span className={`hidden text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums border ${
                    botSettings.forceSubEnabled
                      ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30'
                      : 'bg-white/10 text-white/70 border-white/15'
                  }`}>
                    {botSettings.forceSubEnabled
                      ? `${(botSettings.requiredChannels || []).filter((c: any) => c.enabled !== false).length} Active`
                      : 'Off'}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Group Management */}
          <button
            onClick={() => setSubView('group_management')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #38bdf8 22%, rgba(255,255,255,.06))' }}>
                <ShieldCheck className="w-4 h-4 text-sky-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Group Management</span>
                  <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-200 font-mono font-semibold tabular-nums border border-sky-400/25">
                    {[
                      Boolean(botSettings.linkDeleteEnabled),
                      Boolean(botSettings.antiForwardEnabled),
                      botSettings.banEnabled !== false,
                      botSettings.muteEnabled !== false
                    ].filter(Boolean).length}/4 Active
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Broadcast Notification System */}
          <button
            onClick={() => setSubView('broadcast')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #c084fc 22%, rgba(255,255,255,.06))' }}>
                <Megaphone className="w-4 h-4 text-purple-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Broadcast System</span>
                  <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-purple-500/20 text-purple-200 font-mono font-semibold border border-purple-400/25">
                    {broadcastUsersCount > 0 ? `${broadcastUsersCount} Users` : 'Rich Media'}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* User Reports & Moderation */}
          <button
            onClick={() => setSubView('reports')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #fb7185 20%, rgba(255,255,255,.06))' }}>
                <Flag className="w-4 h-4 text-rose-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>User Reports</span>
                  {reportsList.filter(r => r.status === 'pending').length > 0 ? (
                    <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-rose-500/30 text-rose-200 font-mono font-semibold animate-pulse">
                      {reportsList.filter(r => r.status === 'pending').length} Pending
                    </span>
                  ) : (
                    <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-white/10 text-white/70 font-mono">
                      {reportsList.length} Total
                    </span>
                  )}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Fraud Protection & Word Filter */}
          <button
            onClick={() => setSubView('fraud')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #fbbf24 20%, rgba(255,255,255,.06))' }}>
                <ShieldAlert className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Fraud &amp; Word Filter</span>
                  <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 font-mono font-semibold border border-amber-400/25">
                    {fraudRulesList.filter(r => r.enabled).length} Active Rules
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Chat Ignore / Whitelist */}
          <button
            onClick={() => setSubView('whitelist')}
            className="more-menu-item tap w-full p-4 flex items-center justify-between hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #34d3ee 20%, rgba(255,255,255,.06))' }}>
                <VolumeX className="w-4 h-4 text-cyan-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Chat Ignore / Whitelist</span>
                  <span
                    className={`hidden text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums ${
                      chatWhitelistEnabled
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/25'
                        : 'bg-white/10 text-white/70'
                    }`}
                  >
                    {chatWhitelistEnabled ? `Strict · ${allowedChats.length}` : `${allowedChats.length} Saved`}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Key Generator */}
          <button
            onClick={() => setSubView('key_generator')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #10b981 20%, rgba(255,255,255,.06))' }}>
                <Key className="w-4 h-4 text-emerald-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Key Generator</span>
                  <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-200 font-mono font-semibold border border-emerald-400/25 tabular-nums">
                    {keyPoolsList.length} Links
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* Emoji Store */}
          <button
            onClick={() => setSubView('emoji')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #f472b6 20%, rgba(255,255,255,.06))' }}>
                <Smile className="w-4 h-4 text-pink-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Emoji Store</span>
                  <span className="hidden text-[10px] px-1.5 py-0.5 rounded-md bg-pink-500/20 text-pink-200 font-mono font-semibold">
                    Hot
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* More Guest Account */}
          <button
            onClick={() => setSubView('guest_accounts')}
            className="hidden more-menu-item tap w-full p-3.5 sm:p-4 items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #f59e0b 20%, rgba(255,255,255,.06))' }}>
                <UserPlus className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>More Guest Account</span>
                  <span
                    className={`hidden text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums border ${
                      guestLikesEnabled
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/25'
                        : 'bg-white/10 text-white/70 border-white/15'
                    }`}
                  >
                    {guestAccounts.length} {guestAccounts.length === 1 ? 'Account' : 'Accounts'} · {guestLikesEnabled ? 'On' : 'Off'}
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* AI Management */}
          <button
            onClick={() => setSubView('ai_management')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #8b5cf6 24%, rgba(255,255,255,.06))' }}>
                <Sparkles className="w-4 h-4 text-violet-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>AI Management</span>
                  <span
                    className={`hidden text-[10px] px-1.5 py-0.5 rounded-md font-mono font-semibold tabular-nums border ${
                      aiConfigState.enabled && (aiConfigState.providers || []).some((p) => p.enabled && p.confirmed && p.hasKey)
                        ? 'bg-violet-500/20 text-violet-200 border-violet-400/30'
                        : 'bg-white/10 text-white/70 border-white/15'
                    }`}
                  >
                    {(aiConfigState.providers || []).filter((p) => p.enabled && p.confirmed && p.hasKey).length} Active
                  </span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>

          {/* System Docs (/docs & /doc) */}
          <button
            onClick={() => setSubView('bot_docs')}
            className="more-menu-item tap w-full p-3.5 sm:p-4 flex items-center justify-between gap-2.5 hover:bg-white/[0.06] text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="lg-tile shrink-0" style={{ background: 'color-mix(in srgb, #0ea5e9 24%, rgba(255,255,255,.06))' }}>
                <BookOpen className="w-4 h-4 text-sky-300" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>System Docs</span>
                  <span className="text-[10px] font-mono text-zinc-400">/docs · /doc</span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/50 shrink-0" />
          </button>
        </div>

        {/* Logout */}
        <button
          onClick={onLogout}
          className="glass tap lg-rise w-full md:w-auto md:px-6 p-3.5 rounded-[20px] border-rose-400/25 text-rose-300 hover:bg-rose-500/15 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out of Admin Portal</span>
        </button>
      </div>
    );
  }

  const renderSubViewBackButton = (targetView: MoreSubView = 'menu', label: string = 'Back to More') => (
    <button
      type="button"
      onClick={() => setSubView(targetView)}
      aria-label={label}
      className="glass tap p-2 rounded-xl text-white/80 hover:text-white shrink-0"
    >
      <ChevronRight className="w-4 h-4 rotate-180" />
    </button>
  );

  // -------------------------------------------------------------
  // SUB-VIEW: EMOJI STORE
  // -------------------------------------------------------------
  if (subView === 'emoji') {
    return <EmojiStore onBack={() => setSubView('menu')} />;
  }

  // -------------------------------------------------------------
  // SUB-VIEW: MESSAGE TEMPLATES (Core, Utility, Moderation, System)
  // -------------------------------------------------------------
  if (subView === 'templates') {
    const CATEGORY_ORDER: TemplateCategory[] = [
      'Utility Commands',
      'Group Moderation',
      'Core & Delivery',
      'Clone & System'
    ];
    const CATEGORY_META: Record<TemplateCategory, { badgeClass: string; desc: string }> = {
      'Utility Commands': {
        badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
        desc: 'Editable responses for /u UID Checker, /baninfo, and /like commands'
      },
      'Group Moderation': {
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        desc: 'Ban, unban, mute, unmute, warning system, anti-link & Sub Force guard notices'
      },
      'Core & Delivery': {
        badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        desc: '/start, welcome, /info, file delivery status, auto-delete, /ai & buttons'
      },
      'Clone & System': {
        badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        desc: '/clone setup/confirmation and missing/expired item messages'
      }
    };

    const resolveCategory = (tpl: MessageTemplate): TemplateCategory => {
      if (tpl.category) return tpl.category;
      if (tpl.key.startsWith('UID_CHECK_') || tpl.key.startsWith('BANINFO_') || tpl.key.startsWith('LIKE_')) {
        return 'Utility Commands';
      }
      if (
        tpl.key.startsWith('GROUP_BAN') ||
        tpl.key.startsWith('GROUP_UNBAN') ||
        tpl.key.startsWith('GROUP_MUTE') ||
        tpl.key.startsWith('GROUP_UNMUTE') ||
        tpl.key.startsWith('GROUP_WARNING') ||
        tpl.key.startsWith('GROUP_MAX_WARNING') ||
        tpl.key === 'ANTI_LINK_WARNING' ||
        tpl.key === 'BAN_NOTICE' ||
        tpl.key === 'FRAUD_KEYWORD_DEFAULT_REPLY' ||
        tpl.key.startsWith('FORCESUB_')
      ) {
        return 'Group Moderation';
      }
      if (tpl.key.startsWith('CLONE_') || tpl.key === 'ITEM_NOT_FOUND_MESSAGE') {
        return 'Clone & System';
      }
      return 'Core & Delivery';
    };

    const allTemplatesList = Object.values(templates || {}).filter(
      (t) => t && t.key && t.key !== 'WEB_CODE_MESSAGE'
    );
    const searchLower = templateSearch.trim().toLowerCase();

    const filteredTemplates = allTemplatesList.filter((tpl) => {
      const cat = resolveCategory(tpl);
      if (templateCategoryFilter !== 'All' && cat !== templateCategoryFilter) {
        return false;
      }
      if (!searchLower) return true;
      return (
        tpl.name.toLowerCase().includes(searchLower) ||
        tpl.key.toLowerCase().includes(searchLower) ||
        (tpl.description || '').toLowerCase().includes(searchLower) ||
        (tpl.content || '').toLowerCase().includes(searchLower) ||
        (tpl.variables || []).some((v) => v.toLowerCase().includes(searchLower))
      );
    });

    const openModalForTemplate = (tpl: MessageTemplate) => {
      const liveDraft = templateDrafts[tpl.key] ?? tpl.content;
      setEditingTemplate(tpl);
      setTemplateContent(liveDraft);
      setTemplateMediaType(tpl.mediaType || 'none');
      setTemplateMediaUrl(tpl.mediaUrl || '');
    };

    const renderTemplateCard = (tpl: MessageTemplate) => {
      const cat = resolveCategory(tpl);
      const draftValue = templateDrafts[tpl.key] ?? tpl.content ?? '';
      const hasChanges = draftValue !== (tpl.content ?? '');
      const isSaving = savingTemplateKey === tpl.key;
      const isResetting = resettingTemplateKey === tpl.key;
      const supportsMedia = tpl.key === 'START_MESSAGE' || tpl.key === 'GROUP_WELCOME_MESSAGE';
      const lineCount = Math.max(3, Math.min(10, draftValue.split('\n').length + 1));

      return (
        <div
          key={tpl.key}
          className={`glass-panel rounded-2xl p-4 border transition-all space-y-3 flex flex-col ${
            hasChanges ? 'border-blue-500/60 shadow-md shadow-blue-500/10' : 'border-zinc-800/80 hover:border-zinc-700/80'
          }`}
        >
          {/* Card Header */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${CATEGORY_META[cat].badgeClass}`}>
                  {cat}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-zinc-900 text-zinc-400 border border-zinc-800">
                  {tpl.key}
                </span>
                {supportsMedia && tpl.mediaType && tpl.mediaType !== 'none' && (tpl.mediaType === 'user_photo' || tpl.mediaUrl) && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-800 text-zinc-200 border border-zinc-700">
                    {tpl.mediaType === 'video'
                      ? '🎥 Video'
                      : tpl.mediaType === 'audio'
                      ? '🎵 Audio'
                      : tpl.mediaType === 'user_photo'
                      ? '👤 User Photo'
                      : '📸 Photo'}
                  </span>
                )}
                {hasChanges && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Unsaved
                  </span>
                )}
              </div>
              <h4 className="text-sm font-bold text-white break-words">{tpl.name}</h4>
              {tpl.description && (
                <p className="text-[11px] text-zinc-400 leading-relaxed">{tpl.description}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => openModalForTemplate(tpl)}
              title={supportsMedia ? 'Edit text & media attachment' : 'Open expanded editor'}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <Edit2 className="w-3 h-3" />
              <span>{supportsMedia ? 'Media / Full' : 'Expand'}</span>
            </button>
          </div>

          {/* Inline Editable Textarea */}
          <div
            data-no-tab-swipe="true"
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
          >
            <textarea
              ref={(el) => {
                cardTextareaRefs.current[tpl.key] = el;
              }}
              rows={lineCount}
              value={draftValue}
              onChange={(e) => {
                const val = e.target.value;
                setTemplateDrafts((prev) => ({ ...prev, [tpl.key]: val }));
                if (typeof e.currentTarget.selectionStart === 'number' && typeof e.currentTarget.selectionEnd === 'number') {
                  cardSelectionsRef.current[tpl.key] = {
                    start: e.currentTarget.selectionStart,
                    end: e.currentTarget.selectionEnd
                  };
                }
              }}
              onSelect={(e) => {
                if (typeof e.currentTarget.selectionStart === 'number' && typeof e.currentTarget.selectionEnd === 'number') {
                  cardSelectionsRef.current[tpl.key] = {
                    start: e.currentTarget.selectionStart,
                    end: e.currentTarget.selectionEnd
                  };
                }
              }}
              onBlur={(e) => {
                if (typeof e.currentTarget.selectionStart === 'number' && typeof e.currentTarget.selectionEnd === 'number') {
                  cardSelectionsRef.current[tpl.key] = {
                    start: e.currentTarget.selectionStart,
                    end: e.currentTarget.selectionEnd
                  };
                }
              }}
              className="w-full bg-zinc-950/90 border border-zinc-800 rounded-xl p-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/30 leading-relaxed"
              placeholder="Enter template HTML text..."
            />
          </div>

          {/* Dynamic Variables / Placeholders */}
          {(tpl.key === 'START_MESSAGE' || (tpl.variables && tpl.variables.length > 0)) && (
            <div className="space-y-1">
              <span className="text-[10px] font-semibold text-zinc-400">
                Available Placeholders (tap to insert):
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {tpl.key === 'START_MESSAGE' && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertPlaceholderInCard(tpl.key, draftValue, '@username')}
                    className="px-2 py-0.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-[10px] font-mono font-semibold cursor-pointer transition-all active:scale-95"
                  >
                    +@username
                  </button>
                )}
                {(tpl.variables || []).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertPlaceholderInCard(tpl.key, draftValue, `{${v}}`)}
                    className="px-2 py-0.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-red-400 text-[10px] font-mono cursor-pointer transition-all active:scale-95"
                  >
                    +{`{${v}}`}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Save & Reset Default Action Row */}
          <div className="flex items-center gap-2 pt-1 mt-auto">
            <button
              type="button"
              onClick={() => handleResetSingleTemplate(tpl)}
              disabled={isResetting || isSaving}
              className="px-3 py-2 rounded-xl bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-amber-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all active:scale-95"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? 'animate-spin' : ''}`} />
              <span>{isResetting ? 'Resetting...' : 'Reset Default'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveTemplateKey(tpl)}
              disabled={isSaving || isResetting}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all active:scale-95 ${
                hasChanges
                  ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/25'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </div>
      );
    };

    const categoriesToRender: TemplateCategory[] =
      templateCategoryFilter === 'All' ? CATEGORY_ORDER : [templateCategoryFilter];

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Message Templates</h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-zinc-800 border border-zinc-700 text-zinc-300 tabular-nums">
              {filteredTemplates.length} / {allTemplatesList.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isMainBotContext && (
              <>
                <button
                  type="button"
                  onClick={() => setSyncTemplatesWithClones((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                    syncTemplatesWithClones
                      ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Auto-Sync Clones: {syncTemplatesWithClones ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSyncAllTemplatesToClones}
                  disabled={syncingClones}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-all active:scale-95"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingClones ? 'animate-spin' : ''}`} />
                  <span>{syncingClones ? 'Syncing...' : 'Sync All to Clones'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Category Tabs */}
        <div className="glass-panel rounded-2xl p-3 border border-zinc-800/80 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              placeholder="Search templates by command (/u, /baninfo, /like, /ban, /warning), title, or placeholder..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
            />
            {templateSearch && (
              <button
                type="button"
                onClick={() => setTemplateSearch('')}
                aria-label="Clear template search"
                className="app-close-btn absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md border border-transparent text-zinc-400 hover:text-white cursor-pointer flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['All', ...CATEGORY_ORDER] as const).map((cat) => {
              const count =
                cat === 'All'
                  ? allTemplatesList.length
                  : allTemplatesList.filter((t) => resolveCategory(t) === cat).length;
              const active = templateCategoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTemplateCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all ${
                    active
                      ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  {cat} <span className="opacity-75 font-mono">({count})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Categorized Template Grid */}
        {filteredTemplates.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 border border-zinc-800 text-center space-y-2">
            <p className="text-sm font-semibold text-white">No templates match your search</p>
            <p className="text-xs text-zinc-400">Clear your filter or search query to view all bot message templates.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {categoriesToRender.map((cat) => {
              const catTemplates = filteredTemplates.filter((t) => resolveCategory(t) === cat);
              if (catTemplates.length === 0) return null;
              return (
                <div key={cat} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold text-white flex items-center gap-2">
                        <span>{cat}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${CATEGORY_META[cat].badgeClass}`}>
                          {catTemplates.length}
                        </span>
                      </h3>
                      <p className="text-[11px] text-zinc-400">{CATEGORY_META[cat].desc}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-stretch">
                    {catTemplates.map(renderTemplateCard)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {renderTemplateEditModal()}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: INLINE BUTTON MANAGER
  // -------------------------------------------------------------
  if (subView === 'inline_buttons') {
    const allButtons = Object.values(inlineButtonsMap);
    const categories = ['all', ...Array.from(new Set(allButtons.map((b) => b.category || 'Custom')))];
    const query = inlineButtonSearch.trim().toLowerCase();
    const filteredButtons = allButtons.filter((btn) => {
      if (inlineButtonCategory !== 'all' && (btn.category || 'Custom') !== inlineButtonCategory) {
        return false;
      }
      if (inlineButtonStatusFilter === 'enabled' && (btn.enabled === false || btn.deleted)) return false;
      if (inlineButtonStatusFilter === 'disabled' && (btn.enabled !== false || btn.deleted)) return false;
      if (inlineButtonStatusFilter === 'deleted' && !btn.deleted) return false;
      if (inlineButtonStatusFilter === 'custom' && !btn.isCustom) return false;
      if (inlineButtonStatusFilter !== 'deleted' && btn.deleted) return false;

      if (query) {
        const hay = `${btn.name} ${btn.text} ${btn.key} ${btn.category} ${btn.url || ''} ${btn.callbackData || ''} ${btn.customEmojiId || ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const activeCount = allButtons.filter((b) => b.enabled !== false && !b.deleted).length;
    const deletedCount = allButtons.filter((b) => Boolean(b.deleted)).length;
    const customCount = allButtons.filter((b) => Boolean(b.isCustom) && !b.deleted).length;

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">🔘 Inline Button Manager</h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={openAddInlineButtonModal}
              className="py-1.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Inline Button</span>
            </button>
            <button
              type="button"
              onClick={() => loadInlineButtons()}
              disabled={inlineButtonsLoading}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700/70 cursor-pointer transition-colors"
              title="Refresh buttons"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${inlineButtonsLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleResetAllInlineButtons}
              disabled={resettingAllButtons}
              className="py-1.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resettingAllButtons ? 'animate-spin' : ''}`} />
              <span>Reset All Defaults</span>
            </button>
          </div>
        </div>

        {/* Info Banner */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-300 flex items-start gap-2.5">
          <MousePointerClick className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">Centralized Inline Buttons:</span> Customize any button&apos;s Name, Label Text, Unicode Emoji, or Telegram Premium Custom Emoji ID across the entire bot. Built-in button functionality remains intact automatically.
          </div>
        </div>

        {/* Search + Status Filters */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={inlineButtonSearch}
              onChange={(e) => setInlineButtonSearch(e.target.value)}
              placeholder="Search buttons by name, label text, category, URL, or callback..."
              className="w-full bg-zinc-950/90 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'all', label: `All (${allButtons.filter((b) => !b.deleted).length})` },
              { id: 'enabled', label: `Enabled (${activeCount})` },
              { id: 'disabled', label: `Disabled (${allButtons.filter((b) => b.enabled === false && !b.deleted).length})` },
              { id: 'custom', label: `Custom (${customCount})` },
              { id: 'deleted', label: `Hidden / Deleted (${deletedCount})` }
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInlineButtonStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer ${
                  inlineButtonStatusFilter === tab.id
                    ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                    : 'bg-zinc-900/80 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setInlineButtonCategory(cat)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer ${
                  inlineButtonCategory === cat
                    ? 'bg-white/15 text-white border-white/30'
                    : 'bg-zinc-950/70 text-zinc-400 border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {cat === 'all' ? 'All Categories' : cat}
              </button>
            ))}
          </div>
        </div>

        {inlineButtonsLoading && allButtons.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
            <span>Loading inline buttons...</span>
          </div>
        ) : filteredButtons.length === 0 ? (
          <div className="p-8 rounded-2xl bg-zinc-900/60 border border-zinc-800 text-center text-xs text-zinc-400">
            No inline buttons match the current filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 items-start">
            {filteredButtons.map((btn) => {
              const isEnabled = btn.enabled !== false && !btn.deleted;
              const isBusy = btnActionBusyKey === btn.key;
              return (
                <div
                  key={btn.key}
                  className={`glass-panel rounded-2xl p-4 border transition-all space-y-3 ${
                    btn.deleted
                      ? 'border-rose-900/40 bg-rose-950/10 opacity-75'
                      : isEnabled
                      ? 'border-zinc-800/90 hover:border-zinc-700/80'
                      : 'border-zinc-800/60 opacity-70'
                  }`}
                >
                  {/* Top Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-800 text-zinc-300 border border-zinc-700/70 font-medium">
                          {btn.category}
                        </span>
                        {btn.isCustom ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-purple-500/20 text-purple-200 border border-purple-400/30 font-semibold">
                            Custom
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-semibold flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5" />
                            <span>Action Locked</span>
                          </span>
                        )}
                        {btn.deleted && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-200 border border-rose-500/30 font-semibold">
                            Hidden
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-white break-words">{btn.name}</h4>
                    </div>

                    {!btn.deleted && (
                      <button
                        type="button"
                        onClick={() => handleToggleInlineButtonEnabled(btn)}
                        disabled={isBusy}
                        title={isEnabled ? 'Disable button' : 'Enable button'}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer shrink-0 ${
                          isEnabled
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                            : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:text-white'
                        }`}
                      >
                        {isEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    )}
                  </div>

                  {/* Live Pill Preview */}
                  <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/90 flex items-center justify-center">
                    {renderInlineButtonPreviewPill(btn.text, btn.emoji, btn.customEmojiId, (btn.style as InlineButtonStyle) || 'primary')}
                  </div>

                  {/* Action Metadata */}
                  <div className="text-[10px] font-mono text-zinc-400 bg-zinc-900/80 border border-zinc-800 rounded-xl px-2.5 py-1.5 break-all">
                    {btn.actionType === 'url'
                      ? `URL: ${btn.url || btn.defaultUrl || '—'}`
                      : `Callback: ${btn.callbackData || btn.defaultCallbackData || '—'}`}
                  </div>

                  {btn.customEmojiId && (
                    <div className="text-[10px] text-amber-300 font-mono truncate">
                      Custom Emoji ID: {btn.customEmojiId}
                    </div>
                  )}

                  {/* Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {btn.deleted ? (
                      <button
                        type="button"
                        onClick={() => handleRestoreInlineButton(btn)}
                        disabled={isBusy}
                        className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/35 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Button</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditInlineButtonModal(btn)}
                          disabled={isBusy}
                          className="flex-1 py-1.5 px-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/30 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {!btn.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleResetInlineButton(btn)}
                            disabled={isBusy}
                            title="Reset to Default"
                            className="py-1.5 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reset</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteInlineButton(btn)}
                          disabled={isBusy}
                          title={btn.isCustom ? 'Delete button' : 'Hide / delete button'}
                          className="p-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {renderInlineButtonModal()}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: ADMINS & PERMISSIONS (Section 19 & 42)
  // -------------------------------------------------------------
  if (subView === 'admins') {
    const categories = ['Files & Media', 'Links & Web', 'Bot Messages', 'System Control'];

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Sub-Admins</h2>
          </div>
          {currentUser.role === 'owner' && (
            <button
              onClick={() => setShowAddAdmin(true)}
              className="py-1.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Sub-Admin</span>
            </button>
          )}
        </div>

        {/* Info Banner */}
        <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-300 flex items-start gap-2.5">
          <Shield className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">Owner Access Control:</span> As the Owner/Master Admin, you have full authority to grant or revoke any of the 14 granular capabilities for each sub-admin, issue signed session tokens, toggle account access, or reset passwords.
          </div>
        </div>

        {/* Newly Minted Access Token Display */}
        {mintedAdminToken && (
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/35 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sky-300">
                <Key className="w-4 h-4 shrink-0" />
                <span>Session Access Token for {mintedAdminToken.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setMintedAdminToken(null)}
                aria-label="Dismiss access token banner"
                className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer flex items-center justify-center shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 bg-black/50 border border-white/10 rounded-xl px-2.5 py-2">
              <code className="font-mono text-[11px] text-sky-200 truncate">{mintedAdminToken.token}</code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(mintedAdminToken.token).then(() => toast.success('Token copied!')).catch(() => {});
                }}
                className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            </div>
          </div>
        )}

        {adminsLoading ? (
          <div className="p-8 text-center text-xs text-zinc-500 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-red-400" />
            <span>Loading admin accounts...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            {adminsList.map((adm) => {
              const activePermCount = ALL_PERMISSIONS.filter(p => adm.role === 'owner' || adm.permissions?.[p.key]).length;
              const isOwner = adm.role === 'owner';
              const isEnabled = adm.enabled !== false;

              return (
                <div
                  key={adm.id}
                  className={`glass-panel rounded-2xl p-4 border transition-all space-y-3 ${
                    !isEnabled 
                      ? 'border-rose-900/30 bg-rose-950/10 opacity-75' 
                      : isOwner
                      ? 'border-amber-500/30 bg-amber-950/5'
                      : 'border-zinc-800/90'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <span className="break-words">{adm.name}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-semibold uppercase ${
                          isOwner 
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        }`}>
                          {adm.role}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-semibold ${
                          isEnabled
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}>
                          {isEnabled ? '● Active' : '○ Disabled'}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 font-mono mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="break-all">Telegram ID: <span className="text-zinc-200 font-semibold">{adm.telegramId}</span></span>
                        {adm.lastLoginAt && (
                          <span className="text-zinc-500 text-[10px]">
                            • Last active {new Date(adm.lastLoginAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {currentUser.role === 'owner' && !isOwner && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Generate Signed Session Access Token */}
                        <button
                          type="button"
                          onClick={() => handleGenerateAdminToken(adm)}
                          disabled={!isEnabled || mintingTokenId === adm.id}
                          title="Issue signed session access token"
                          className="p-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 cursor-pointer transition-colors disabled:opacity-40"
                        >
                          {mintingTokenId === adm.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Key className="w-3.5 h-3.5" />
                          )}
                        </button>

                        {/* Toggle enabled/disabled */}
                        <button
                          type="button"
                          onClick={() => handleToggleAdminStatus(adm)}
                          title={isEnabled ? 'Disable sub-admin' : 'Enable sub-admin'}
                          className={`p-1.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            isEnabled
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/20 hover:bg-rose-500/20'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Edit Permissions */}
                        <button
                          type="button"
                          onClick={() => handleStartEditAdmin(adm)}
                          title="Edit sub-admin permissions & password"
                          className="p-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 cursor-pointer transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => handleDeleteAdmin(adm.id)}
                          title="Remove sub-admin"
                          className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 text-rose-400 border border-rose-500/20 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Permissions Granted Progress & Tags */}
                  <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400 font-medium">Permissions Granted:</span>
                      <span className="font-mono text-zinc-300 font-semibold">
                        {isOwner ? '14 / 14 (Full Master Access)' : `${activePermCount} / 14 Allowed`}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {ALL_PERMISSIONS.map(p => {
                        const isGranted = isOwner || Boolean(adm.permissions?.[p.key]);
                        return (
                          <span
                            key={p.key}
                            className={`text-[10px] px-2 py-0.5 rounded-md font-mono transition-colors ${
                              isGranted
                                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30 font-medium'
                                : 'bg-zinc-900/60 text-zinc-600 border border-zinc-800 line-through'
                            }`}
                          >
                            {isGranted ? '✓ ' : '✕ '}{p.label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Add Sub Admin Modal */}
        {showAddAdmin && createPortal(
          <div
            onClick={() => setShowAddAdmin(false)}
            className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 backdrop-blur-[6px] overflow-y-auto overscroll-contain"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="glass-panel w-full max-w-lg md:max-w-2xl lg:max-w-3xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl p-4 sm:p-5 border border-sky-500/35 space-y-4 my-auto relative"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
                    <Plus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-white text-sm truncate">Add New Sub-Admin</h4>
                    <p className="text-[11px] text-zinc-400 truncate">Configure credentials & granular permissions</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowAddAdmin(false)}
                  aria-label="Close modal"
                  className="app-close-btn w-8 h-8 rounded-xl border border-transparent bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateAdmin} className="space-y-4">
                {botUsersForAdmin.filter((u) => !u.isAdmin && !u.isBanned).length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Quick Select Bot User <span className="text-zinc-500 font-normal">(optional)</span>
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        const selected = botUsersForAdmin.find((u) => String(u.id) === e.target.value);
                        if (selected) {
                          const display = [selected.firstName, selected.lastName].filter(Boolean).join(' ').trim() || selected.username || `User ${selected.id}`;
                          setNewAdminData((prev) => ({
                            ...prev,
                            name: display,
                            telegramId: String(selected.id),
                          }));
                        }
                      }}
                      className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                    >
                      <option value="">-- Pick a tracked Telegram user --</option>
                      {botUsersForAdmin
                        .filter((u) => !u.isAdmin && !u.isBanned)
                        .map((u) => {
                          const label = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.id;
                          return (
                            <option key={u.id} value={u.id}>
                              {label} {u.username ? `(@${u.username.replace(/^@/, '')})` : ''} — ID: {u.id}
                            </option>
                          );
                        })}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">Display Name</label>
                    <input
                      type="text"
                      required
                      value={newAdminData.name}
                      onChange={(e) => setNewAdminData({ ...newAdminData, name: e.target.value })}
                      placeholder="e.g. Moderator Alex"
                      className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">Telegram User ID</label>
                    <input
                      type="text"
                      required
                      value={newAdminData.telegramId}
                      onChange={(e) => setNewAdminData({ ...newAdminData, telegramId: e.target.value })}
                      placeholder="e.g. 8153757163"
                      className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={newAdminData.password}
                    onChange={(e) => setNewAdminData({ ...newAdminData, password: e.target.value })}
                    placeholder="Min 6 characters"
                    className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                </div>

                {/* Permissions Toggles with Select All / Deselect All */}
                <div className="pt-2 border-t border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-xs">Granular Permissions (14 Capabilities)</div>
                      <div className="text-[10px] text-zinc-400">Toggle exactly what this sub-admin is allowed to do</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const allTrue: Record<string, boolean> = {};
                          ALL_PERMISSIONS.forEach(p => { allTrue[p.key] = true; });
                          setNewAdminData({ ...newAdminData, permissions: allTrue as any });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/30 hover:bg-sky-500/30 cursor-pointer font-medium"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const allFalse: Record<string, boolean> = {};
                          ALL_PERMISSIONS.forEach(p => { allFalse[p.key] = false; });
                          setNewAdminData({ ...newAdminData, permissions: allFalse as any });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer font-medium"
                      >
                        Deselect All
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {categories.map(cat => {
                      const permsInCat = ALL_PERMISSIONS.filter(p => p.category === cat);
                      return (
                        <div key={cat} className="p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 space-y-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            {cat}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {permsInCat.map(p => {
                              const isChecked = Boolean(newAdminData.permissions[p.key]);
                              return (
                                <label
                                  key={p.key}
                                  className={`p-2 rounded-xl border flex items-start gap-2 cursor-pointer transition-colors ${
                                    isChecked
                                      ? 'bg-sky-500/10 border-sky-500/40 text-white'
                                      : 'bg-zinc-900/60 border-zinc-800/80 text-zinc-400 hover:bg-zinc-800/50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) =>
                                      setNewAdminData({
                                        ...newAdminData,
                                        permissions: { ...newAdminData.permissions, [p.key]: e.target.checked }
                                      })
                                    }
                                    className="mt-0.5 rounded accent-sky-500 shrink-0 cursor-pointer"
                                  />
                                  <div className="text-left">
                                    <div className="text-xs font-semibold leading-tight">{p.label}</div>
                                    <div className="text-[10px] text-zinc-400 leading-tight mt-0.5">{p.desc}</div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddAdmin(false)}
                    className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-blue-600/30 transition-all active:scale-95"
                  >
                    Create Sub-Admin
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

        {/* Edit Sub Admin Modal */}
        {editingAdmin && createPortal(
          <div
            onClick={() => setEditingAdmin(null)}
            className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 backdrop-blur-[6px] overflow-y-auto overscroll-contain"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="glass-panel w-full max-w-lg md:max-w-2xl lg:max-w-3xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-3xl p-4 sm:p-5 border border-blue-500/35 space-y-4 my-auto relative"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0">
                    <Edit2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-bold text-white text-sm truncate">Edit Sub-Admin</h4>
                    <p className="text-[11px] text-zinc-400 truncate">Telegram ID: {editingAdmin.telegramId}</p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingAdmin(null)}
                  aria-label="Close modal"
                  className="app-close-btn w-8 h-8 rounded-xl border border-transparent bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleUpdateAdmin} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">Display Name</label>
                    <input
                      type="text"
                      required
                      value={editAdminForm.name}
                      onChange={(e) => setEditAdminForm({ ...editAdminForm, name: e.target.value })}
                      className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Account Status
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditAdminForm({ ...editAdminForm, enabled: !editAdminForm.enabled })}
                      className={`w-full p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                        editAdminForm.enabled
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25'
                          : 'bg-rose-500/15 border-rose-500/30 text-rose-300 hover:bg-rose-500/25'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{editAdminForm.enabled ? 'Account Active' : 'Account Disabled'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-zinc-300">Reset Password</label>
                    <span className="text-[10px] text-zinc-500">Leave blank to keep existing password</span>
                  </div>
                  <input
                    type="password"
                    value={editAdminForm.password}
                    onChange={(e) => setEditAdminForm({ ...editAdminForm, password: e.target.value })}
                    placeholder="Enter new password (optional)"
                    className="w-full bg-[#101018] border border-zinc-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* Permissions Toggles with Select All / Deselect All */}
                <div className="pt-2 border-t border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white text-xs">Granular Permissions (14 Capabilities)</div>
                      <div className="text-[10px] text-zinc-400">Toggle permissions individually without restrictions</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const allTrue: Record<string, boolean> = {};
                          ALL_PERMISSIONS.forEach(p => { allTrue[p.key] = true; });
                          setEditAdminForm({ ...editAdminForm, permissions: allTrue });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30 hover:bg-blue-500/30 cursor-pointer font-medium"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const allFalse: Record<string, boolean> = {};
                          ALL_PERMISSIONS.forEach(p => { allFalse[p.key] = false; });
                          setEditAdminForm({ ...editAdminForm, permissions: allFalse });
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-700 cursor-pointer font-medium"
                      >
                        Deselect All
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {categories.map(cat => {
                      const permsInCat = ALL_PERMISSIONS.filter(p => p.category === cat);
                      return (
                        <div key={cat} className="p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 space-y-2">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            {cat}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {permsInCat.map(p => {
                              const isChecked = Boolean(editAdminForm.permissions[p.key]);
                              return (
                                <label
                                  key={p.key}
                                  className={`p-2 rounded-xl border flex items-start gap-2 cursor-pointer transition-colors ${
                                    isChecked
                                      ? 'bg-blue-500/10 border-blue-500/40 text-white'
                                      : 'bg-zinc-900/60 border-zinc-800/80 text-zinc-400 hover:bg-zinc-800/50'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={(e) =>
                                      setEditAdminForm({
                                        ...editAdminForm,
                                        permissions: { ...editAdminForm.permissions, [p.key]: e.target.checked }
                                      })
                                    }
                                    className="mt-0.5 rounded accent-blue-500 shrink-0 cursor-pointer"
                                  />
                                  <div className="text-left">
                                    <div className="text-xs font-semibold leading-tight">{p.label}</div>
                                    <div className="text-[10px] text-zinc-400 leading-tight mt-0.5">{p.desc}</div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingAdmin(null)}
                    className="flex-1 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAdmin}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-blue-600/30 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    {savingAdmin ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save Changes</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: SETTINGS & BOT (Independent Self-Contained Cards)
  // -------------------------------------------------------------
  if (subView === 'settings') {
    return (
      <div className="space-y-4 pb-28 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Bot Settings</h2>
          </div>
          <span className="text-xs text-zinc-400 shrink-0">Runtime &amp; Controls</span>
        </div>

        {botStatusMsg && (
          <div
            className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
              botStatusMsg.type === 'success'
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
                : 'bg-rose-500/10 border border-rose-500/20 text-rose-300'
            }`}
          >
            {botStatusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span>{botStatusMsg.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* 1. Bot Process & Memory Control Card */}
        <div className="lg:col-span-2 glass-panel rounded-2xl p-4 border border-zinc-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                botRuntimeStatus === 'stopped'
                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
              }`}>
                <Bot className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>Bot Process &amp; Memory Control</span>
                </div>
                <div className="text-[11px] text-zinc-400 flex items-center gap-1.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    botRuntimeStatus === 'stopped' ? 'bg-rose-400' : 'bg-emerald-400 animate-pulse'
                  }`} />
                  <span className={botRuntimeStatus === 'stopped' ? 'text-rose-300 font-semibold' : 'text-emerald-300 font-semibold'}>
                    {botRuntimeStatus === 'stopped' ? 'Stopped' : botRuntimePolling ? 'Running (Polling Active)' : 'Running'}
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={loadBotRuntimeStatus}
              className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Refresh runtime status"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              disabled={botLifecycleBusy !== null || botRuntimeStatus === 'active'}
              onClick={() => handleBotLifecycleAction('start')}
              className="min-w-0 py-2 px-2 sm:px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {botLifecycleBusy === 'start' ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">Start Bot</span>
            </button>

            <button
              type="button"
              disabled={botLifecycleBusy !== null || botRuntimeStatus === 'stopped'}
              onClick={() => handleBotLifecycleAction('stop')}
              className="min-w-0 py-2 px-2 sm:px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {botLifecycleBusy === 'stop' ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Square className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">Stop Bot</span>
            </button>

            <button
              type="button"
              disabled={botLifecycleBusy !== null}
              onClick={() => handleBotLifecycleAction('restart')}
              className="min-w-0 py-2 px-2 sm:px-3 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
            >
              {botLifecycleBusy === 'restart' ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <RotateCcw className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">Restart</span>
            </button>

            <button
              type="button"
              disabled={botLifecycleBusy !== null}
              onClick={() => handleBotLifecycleAction('clean-memory')}
              className="min-w-0 py-2 px-2 sm:px-3 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
            >
              {botLifecycleBusy === 'clean-memory' ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Sparkles className="w-3.5 h-3.5 shrink-0" />}
              <span className="truncate">Clean Memory</span>
            </button>
          </div>

          {lastMemCleanNote && (
            <div className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3 py-1.5 font-mono">
              {lastMemCleanNote}
            </div>
          )}
        </div>

        {/* 2. Delivery File Auto-Delete Card (Independent) */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-rose-950/20 via-zinc-900/80 to-zinc-950/90 border border-rose-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white break-words">Delivery File Auto-Delete (Timeout)</div>
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.autoDeleteDeliveryEnabled)}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = Boolean(botSettings.autoDeleteDeliveryEnabled);
                  setBotSettings((prev: any) => ({ ...prev, autoDeleteDeliveryEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'autoDelete',
                    { autoDeleteDeliveryEnabled: nextEnabled },
                    nextEnabled ? 'File auto-delete enabled' : 'File auto-delete disabled',
                    () => setBotSettings((prev: any) => ({ ...prev, autoDeleteDeliveryEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-500"></div>
            </label>
          </div>

          {botSettings.autoDeleteDeliveryEnabled && (
            <div className="space-y-3 pt-2 border-t border-rose-500/20 text-xs">
              {/* Quick Preset Buttons */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-300">Quick Duration Presets:</span>
                  <span className="text-rose-400 font-mono font-bold">
                    {botSettings.deliveryTimeoutMinutes || 10} min
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                  {[1, 3, 5, 10, 15, 30, 60, 120].map((presetMins) => {
                    const isSelected = (botSettings.deliveryTimeoutMinutes || 10) === presetMins;
                    return (
                      <button
                        key={presetMins}
                        type="button"
                        disabled={savingSection === 'autoDelete'}
                        onClick={() => handleUpdateDeliveryTimeout(presetMins)}
                        className={`py-1.5 px-2 rounded-xl text-xs font-semibold font-mono flex items-center justify-center transition-all cursor-pointer disabled:opacity-60 ${
                          isSelected
                            ? 'bg-rose-500 text-white shadow-md shadow-rose-500/30 ring-1 ring-white/30 scale-102 font-bold'
                            : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800'
                        }`}
                      >
                        {presetMins}m
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Custom Duration (Minutes)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingSection === 'autoDelete'}
                    onClick={() => {
                      const cur = botSettings.deliveryTimeoutMinutes || 10;
                      handleUpdateDeliveryTimeout(Math.max(1, cur - 1));
                    }}
                    className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                    title="Decrease 1 minute"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>

                  <input
                    type="number"
                    min="1"
                    max="10080"
                    value={botSettings.deliveryTimeoutMinutes}
                    onChange={(e) => setBotSettings((prev: any) => ({ ...prev, deliveryTimeoutMinutes: Math.max(1, Number(e.target.value) || 1) }))}
                    placeholder="e.g. 10"
                    className="w-24 bg-zinc-950 border border-zinc-700 rounded-xl py-1.5 px-3 text-xs text-white font-mono font-bold text-center focus:outline-none focus:border-rose-400"
                  />

                  <button
                    type="button"
                    disabled={savingSection === 'autoDelete'}
                    onClick={() => {
                      const cur = botSettings.deliveryTimeoutMinutes || 10;
                      handleUpdateDeliveryTimeout(cur + 1);
                    }}
                    className="w-8 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
                    title="Increase 1 minute"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                  <span className="text-rose-400 font-semibold text-xs ml-1">Minutes</span>

                  <button
                    type="button"
                    disabled={savingSection === 'autoDelete'}
                    onClick={() => handleUpdateDeliveryTimeout(botSettings.deliveryTimeoutMinutes || 10)}
                    className="ml-auto px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-sm disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingSection === 'autoDelete' ? 'Saving...' : 'Save Timer'}</span>
                  </button>
                </div>
                <span className="text-[10px] text-zinc-400 block mt-1">
                  Files will remain accessible for exactly {botSettings.deliveryTimeoutMinutes || 10} minute(s) before self-destructing.
                </span>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-2 border-t border-zinc-800/80">
                <input
                  type="checkbox"
                  checked={Boolean(botSettings.autoDeleteNoticeEnabled)}
                  onChange={async (e) => {
                    const nextNotice = e.target.checked;
                    const prevNotice = Boolean(botSettings.autoDeleteNoticeEnabled);
                    setBotSettings((prev: any) => ({ ...prev, autoDeleteNoticeEnabled: nextNotice }));
                    await savePartialBotSetting(
                      'autoDelete',
                      { autoDeleteNoticeEnabled: nextNotice },
                      nextNotice ? 'Auto-delete notice enabled' : 'Auto-delete notice disabled',
                      () => setBotSettings((prev: any) => ({ ...prev, autoDeleteNoticeEnabled: prevNotice }))
                    );
                  }}
                  className="rounded accent-rose-500"
                />
                <span>Send companion self-destruct warning notice message with the file</span>
              </label>
            </div>
          )}
        </div>

        {/* 3. Bot Maintenance Mode Card (Independent) */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-amber-950/25 via-zinc-900/80 to-zinc-950/90 border border-amber-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Bot Maintenance Mode</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.maintenanceMode 
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}>
                    {botSettings.maintenanceMode ? 'ACTIVE (OFFLINE)' : 'ONLINE'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.maintenanceMode)}
                onChange={async (e) => {
                  const nextMode = e.target.checked;
                  const prevMode = Boolean(botSettings.maintenanceMode);
                  setBotSettings((prev: any) => ({ ...prev, maintenanceMode: nextMode }));
                  await savePartialBotSetting(
                    'maintenance',
                    { maintenanceMode: nextMode },
                    nextMode ? 'Bot Maintenance Mode activated' : 'Bot is now ONLINE',
                    () => setBotSettings((prev: any) => ({ ...prev, maintenanceMode: prevMode }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
            </label>
          </div>

          {/* Maintenance Notice Customization Input with Dynamic Variable Support */}
          <div className="pt-2 border-t border-amber-500/20 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-zinc-300">
                Maintenance Notice
              </label>
              <span className="text-[10px] text-amber-400 font-mono">Dynamic Tags</span>
            </div>
            <textarea
              ref={maintenanceTextareaRef}
              rows={2}
              value={botSettings.maintenanceNotice || ''}
              onChange={(e) => {
                setBotSettings((prev: any) => ({ ...prev, maintenanceNotice: e.target.value }));
                syncTextareaSelection(e.currentTarget, maintenanceSelectionRef);
              }}
              onSelect={(e) => syncTextareaSelection(e.currentTarget, maintenanceSelectionRef)}
              onKeyUp={(e) => syncTextareaSelection(e.currentTarget, maintenanceSelectionRef)}
              onClick={(e) => syncTextareaSelection(e.currentTarget, maintenanceSelectionRef)}
              onBlur={(e) => syncTextareaSelection(e.currentTarget, maintenanceSelectionRef)}
              placeholder="e.g. ⚠️ Hello @username! {bot_name} is under maintenance. User ID: {user_id}"
              className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-2.5 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { tag: '@username', label: '@username' },
                  { tag: '{user_id}', label: '{user_id}' },
                  { tag: '{bot_name}', label: '{bot_name}' },
                  { tag: '{name}', label: '{name}' },
                ].map(({ tag, label }) => (
                  <button
                    key={tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const current = botSettings.maintenanceNotice || '';
                      insertAtCursor(
                        maintenanceTextareaRef.current,
                        current,
                        tag,
                        (nextVal) =>
                          setBotSettings((prev: any) =>
                            prev ? { ...prev, maintenanceNotice: nextVal } : prev
                          ),
                        maintenanceSelectionRef
                      );
                    }}
                    className="px-2 py-0.5 rounded-md bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700/80 text-[10px] font-mono text-zinc-300 hover:text-white transition-colors cursor-pointer"
                    title={`Click to insert ${tag}`}
                  >
                    +{label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={savingSection === 'maintenance'}
                onClick={() =>
                  savePartialBotSetting(
                    'maintenance',
                    { maintenanceNotice: String(botSettings.maintenanceNotice || '') },
                    'Maintenance notice saved!'
                  )
                }
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-sm disabled:opacity-50 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingSection === 'maintenance' ? 'Saving...' : 'Save Notice'}</span>
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: SUB FORCE (Dedicated Force Subscribe Management)
  // -------------------------------------------------------------
  if (subView === 'sub_force') {
    const requiredList = Array.isArray(botSettings.requiredChannels) ? botSettings.requiredChannels : [];
    const activeChannels = requiredList.filter((c: any) => c.enabled !== false);
    const isChanAllowed = (ch: any) => {
      if (!chatWhitelistEnabled) return true;
      const cid = String(ch?.chatId || '').trim();
      return allowedChats.some((a) => String(a.chatId || '').trim() === cid);
    };

    return (
      <div className="space-y-4 pb-28 md:pb-8 animate-tab-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-1.5 truncate">
                <Radio className="w-4 h-4 text-indigo-400 shrink-0" />
                <span className="truncate">Sub Force</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={syncingChannels}
            onClick={handleSyncBotChannels}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-indigo-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingChannels ? 'animate-spin' : ''}`} />
            <span>{syncingChannels ? 'Syncing...' : 'Sync Bot'}</span>
          </button>
        </div>

        {/* Master Sub Force Card */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-indigo-950/25 via-zinc-900/80 to-zinc-950/90 border border-indigo-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <Radio className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">Sub Force</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                  botSettings.forceSubEnabled
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}>
                  {botSettings.forceSubEnabled ? 'ON' : 'OFF'}
                </span>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.forceSubEnabled)}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = Boolean(botSettings.forceSubEnabled);
                  setBotSettings((prev: any) => ({ ...prev, forceSubEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'forceSub',
                    { forceSubEnabled: nextEnabled },
                    nextEnabled ? 'Sub Force enabled' : 'Sub Force disabled',
                    () => setBotSettings((prev: any) => ({ ...prev, forceSubEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-500"></div>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-950/70 border border-indigo-500/20">
            <div className="flex items-center gap-2 text-xs text-indigo-300 font-semibold min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="hidden sm:inline-flex text-[10px] font-mono text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                /connect &lt;chat_id&gt;
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenForceSubTemplate}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-indigo-300 hover:text-indigo-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer border border-zinc-700/80 whitespace-nowrap shrink-0"
              title="Edit Force Sub Message Template"
            >
              <Edit2 className="w-3 h-3" />
              <span>Edit Msg Template</span>
            </button>
          </div>

          {/* Allow Chat Status Notice */}
          {chatWhitelistEnabled && (
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-cyan-200">
              <span className="min-w-0 flex-1 font-medium">
                Allow Chat active
              </span>
              <button
                type="button"
                onClick={() => setSubView('whitelist')}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 font-semibold text-[10px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage Allow Chat
              </button>
            </div>
          )}

          {/* Force Join Mode & Auto-Approve Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {/* Force Join Mode Toggle */}
          <div className="p-3 rounded-xl bg-zinc-950/70 border border-indigo-500/30 space-y-2">
            <div className="text-xs font-bold text-white">Force Join Mode</div>

            <div className="grid grid-cols-2 gap-2">
              {([
                {
                  id: 'auto_join' as const,
                  title: 'Auto Join'
                },
                {
                  id: 'request_only' as const,
                  title: 'Request Only'
                }
              ]).map((mode) => {
                const isSelected = (botSettings.forceJoinMode || 'auto_join') === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={async () => {
                      const prevMode = botSettings.forceJoinMode === 'request_only' ? 'request_only' : 'auto_join';
                      if (prevMode === mode.id) return;
                      setBotSettings((prev: any) => ({ ...prev, forceJoinMode: mode.id }));
                      await savePartialBotSetting(
                        'forceSub',
                        { forceJoinMode: mode.id },
                        mode.id === 'request_only'
                          ? 'Force Join Mode switched to Request Only'
                          : 'Force Join Mode switched to Auto Join',
                        () => setBotSettings((prev: any) => ({ ...prev, forceJoinMode: prevMode }))
                      );
                    }}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-indigo-500/20 border-indigo-400/60 text-white shadow-sm'
                        : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-xs font-bold whitespace-nowrap">{mode.title}</span>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelected ? 'bg-indigo-400 shadow-[0_0_8px_#818cf8]' : 'bg-zinc-700'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Join Request & Auto-Approval Settings */}
          <div className="p-3 rounded-xl bg-zinc-950/70 border border-emerald-500/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-white truncate">Auto-Approve Join Requests</span>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={botSettings.autoApproveJoinRequests !== false}
                  onChange={async (e) => {
                    const nextApprove = e.target.checked;
                    const prevApprove = botSettings.autoApproveJoinRequests !== false;
                    setBotSettings((prev: any) => ({ ...prev, autoApproveJoinRequests: nextApprove }));
                    await savePartialBotSetting(
                      'forceSub',
                      { autoApproveJoinRequests: nextApprove },
                      nextApprove ? 'Auto-Approve Join Requests enabled' : 'Auto-Approve Join Requests disabled',
                      () => setBotSettings((prev: any) => ({ ...prev, autoApproveJoinRequests: prevApprove }))
                    );
                  }}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>

            {/* Join Request Records Drawer */}
            <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
                <span className="text-zinc-300 font-medium">Join Requests:</span>
                <span className="px-1.5 py-0.5 rounded bg-zinc-800 font-mono text-white text-[10px] border border-zinc-700">
                  {joinRequests.length}
                </span>
                {joinRequests.filter(r => r.status === 'approved').length > 0 && (
                  <span className="text-[10px] text-emerald-400 font-semibold">
                    ({joinRequests.filter(r => r.status === 'approved').length} approved)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => loadJoinRequests()}
                  disabled={loadingJoinRequests}
                  className="p-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  title="Refresh Join Requests"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingJoinRequests ? 'animate-spin text-emerald-400' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowJoinRequests(!showJoinRequests)}
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>{showJoinRequests ? 'Hide' : 'View Log'}</span>
                </button>
              </div>
            </div>

            {showJoinRequests && (
              <div className="mt-2 pt-2 border-t border-zinc-800/80 space-y-2 max-h-60 overflow-y-auto">
                {joinRequests.length === 0 ? (
                  <div className="p-3 rounded-lg bg-zinc-900/60 text-center text-xs text-zinc-400">
                    No join requests yet.
                  </div>
                ) : (
                  joinRequests.slice(0, 15).map((req) => (
                    <div
                      key={req.id}
                      className="p-2 rounded-lg bg-zinc-900/80 border border-zinc-800 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-white truncate">
                            {req.userName || 'User'}
                          </span>
                          {req.userUsername && (
                            <span className="text-[10px] text-zinc-400 truncate">
                              {req.userUsername}
                            </span>
                          )}
                          <span className="text-[9px] font-mono text-zinc-400 bg-zinc-800 px-1 rounded tabular-nums">
                            ID: {req.userId}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate mt-0.5">
                          {req.chatTitle || req.chatId}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                          req.status === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}>
                          {req.status === 'approved' ? 'APPROVED' : 'PENDING'}
                        </span>
                        {req.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleApproveJoinRequest(req.chatId, req.userId)}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
          </div>

          {/* Add Channel Form */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowManualAddChannel(!showManualAddChannel)}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1.5 cursor-pointer py-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showManualAddChannel ? 'Hide Add Channel' : 'Add Channel / Group'}</span>
            </button>

            {showManualAddChannel && (
              <div className="mt-2 p-3 rounded-xl bg-zinc-900/90 border border-zinc-800 space-y-2.5">
                <div className="text-[11px] font-bold text-indigo-300 flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Channel</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-400 mb-1 block">Channel ID or @Username *</label>
                    <input
                      type="text"
                      value={newChannelChatId}
                      onChange={(e) => setNewChannelChatId(e.target.value)}
                      placeholder="-1001234567890 or @channel"
                      className="w-full bg-zinc-950 border border-zinc-700/80 rounded-lg p-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 mb-1 block">Invite Link (Optional)</label>
                    <input
                      type="url"
                      value={newChannelInviteLink}
                      onChange={(e) => setNewChannelInviteLink(e.target.value)}
                      placeholder="https://t.me/+..."
                      className="w-full bg-zinc-950 border border-zinc-700/80 rounded-lg p-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {pendingAllowChatError && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                    <div className="min-w-0 flex-1">
                      Allow Chat required: <b>{pendingAllowChatError.name}</b> (<code className="font-mono">{pendingAllowChatError.chatId}</code>)
                    </div>
                    <button
                      type="button"
                      disabled={whitelistSaving}
                      onClick={() => handleAllowSubForceChannelChat(pendingAllowChatError, true)}
                      className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {whitelistSaving ? 'Allowing...' : 'Allow Chat & Add'}
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    disabled={addingChannel}
                    onClick={handleAddForceSubChannel}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-sm whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {addingChannel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>{addingChannel ? 'Detecting...' : 'Add Channel'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Channels & Groups List */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-[11px] font-semibold text-zinc-300 flex flex-wrap items-center gap-1.5 tabular-nums">
                <span>Channels &amp; Groups</span>
                <span className="text-[10px] font-normal px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                  {activeChannels.length}/{requiredList.length}
                </span>
              </label>
            </div>

            {requiredList.length === 0 ? (
              <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800/80 text-center">
                <div className="text-xs text-zinc-400">
                  No connected channels or groups.
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
                {requiredList.map((ch: any) => {
                  const isChanActive = ch.enabled !== false;
                  const isAutoApprove =
                    typeof ch.autoApprove === 'boolean'
                      ? ch.autoApprove
                      : (botSettings.forceJoinMode !== 'request_only' && botSettings.autoApproveJoinRequests !== false);
                  const isAuto = ch.isAutoDetected !== false;
                  const channelType = ch.type || (String(ch.chatId).startsWith('-100') ? 'channel' : 'supergroup');
                  const allowedByWhitelist = isChanAllowed(ch);

                  return (
                    <div
                      key={ch.id}
                      className={`p-3 rounded-xl border transition-all text-xs flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 ${
                        isChanActive
                          ? 'bg-zinc-950/80 border-indigo-500/40 shadow-sm'
                          : 'bg-zinc-900/40 border-zinc-800/60 opacity-60'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white text-xs truncate">
                            {ch.name}
                          </span>

                          <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                            {channelType === 'supergroup' ? 'Supergroup' : channelType === 'group' ? 'Group' : 'Channel'}
                          </span>

                          {isAuto && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                              Synced
                            </span>
                          )}

                          <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            isChanActive
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                          }`}>
                            {isChanActive ? 'Active' : 'Off'}
                          </span>

                          <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            isAutoApprove
                              ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          }`}>
                            {isAutoApprove ? 'Auto Approval: ON' : 'Request Only'}
                          </span>

                          {chatWhitelistEnabled && (
                            allowedByWhitelist ? (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                Allowed
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={whitelistSaving}
                                onClick={() => handleAllowSubForceChannelChat({
                                  chatId: String(ch.chatId),
                                  name: ch.name,
                                  type: channelType,
                                  username: ch.username
                                }, false)}
                                className="text-[9px] font-bold px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 cursor-pointer whitespace-nowrap"
                              >
                                + Allow Chat
                              </button>
                            )
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-400 min-w-0">
                          <span className="font-mono text-indigo-400 bg-indigo-500/10 px-1.5 py-0.5 rounded border border-indigo-500/20 truncate max-w-full">
                            {ch.chatId}
                          </span>

                          {ch.inviteLink && (
                            <a
                              href={ch.inviteLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-zinc-400 hover:text-indigo-300 min-w-0 break-all inline-flex items-center gap-1 transition-colors"
                            >
                              <span className="truncate max-w-[200px] sm:max-w-none">{ch.inviteLink}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                        <label
                          className="inline-flex items-center gap-1.5 cursor-pointer select-none px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800"
                          title={isAutoApprove ? 'Auto Approval ON (Click for Request Only)' : 'Auto Approval OFF (Click to enable Auto Approval)'}
                        >
                          <span className="text-[9px] font-semibold text-zinc-300">Auto Approval</span>
                          <span className="relative inline-flex items-center">
                            <input
                              type="checkbox"
                              checked={isAutoApprove}
                              onChange={() => handleToggleChannelAutoApprove(ch.id, isAutoApprove)}
                              className="sr-only peer"
                            />
                            <div className="w-7 h-3.5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-2.5 after:w-2.5 after:transition-all peer-checked:bg-sky-500"></div>
                          </span>
                        </label>

                        <label className="relative inline-flex items-center cursor-pointer" title={isChanActive ? "Turn OFF" : "Turn ON"}>
                          <input
                            type="checkbox"
                            checked={isChanActive}
                            onChange={() => handleToggleChannel(ch.id, isChanActive)}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-500"></div>
                        </label>

                        <button
                          type="button"
                          onClick={() => handleRemoveForceSubChannel(ch.id)}
                          className="app-danger-icon-btn p-1.5 rounded-lg border border-transparent bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                          title="Remove channel"
                          aria-label="Remove channel"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Telegram Inline Button Preview */}
          {activeChannels.length > 0 && (
            <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-indigo-500/30 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 flex flex-wrap items-center justify-between gap-1.5">
                <span>Button Preview</span>
                <span className="text-zinc-400 font-normal tabular-nums">
                  {activeChannels.length} active
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-0.5">
                {activeChannels.map((c: any, idx: number) => (
                  <div
                    key={c.id}
                    className="w-full py-2 px-3 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm border border-blue-500/40 select-none"
                  >
                    <span className="truncate">Join {c.name || `Channel ${idx + 1}`}</span>
                  </div>
                ))}
                <div className="w-full py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm border border-emerald-500/40 select-none">
                  <span>Verify / Try Again</span>
                </div>
              </div>
            </div>
          )}

          {/* Save Sub Force Button */}
          <div className="pt-2 border-t border-indigo-500/20 flex items-center justify-end">
            <button
              type="button"
              disabled={savingSection === 'forceSub'}
              onClick={handleSaveForceSubChannels}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-sm disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savingSection === 'forceSub' ? 'Saving...' : 'Save Channels'}</span>
            </button>
          </div>
        </div>

        {renderTemplateEditModal()}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: GROUP MANAGEMENT (Dedicated Moderation Controls)
  // -------------------------------------------------------------
  if (subView === 'group_management') {
    const activeGroupModsCount = [
      Boolean(botSettings.linkDeleteEnabled),
      Boolean(botSettings.antiForwardEnabled),
      botSettings.banEnabled !== false,
      botSettings.muteEnabled !== false,
      Boolean(botSettings.cleanServiceEnabled),
      botSettings.welcomeMessageEnabled !== false
    ].filter(Boolean).length;

    const currentModerationPresets: ModerationDurationPreset[] = Array.isArray(botSettings.moderationDurations)
      ? botSettings.moderationDurations
      : [{ label: '1 Day', value: '1d' }, { label: '5 Days', value: '5d' }];

    const handleAddModerationPreset = async () => {
      const cleanVal = newDurationValue.trim().toLowerCase().replace(/\s+/g, '');
      const m = cleanVal.match(/^(\d+(?:\.\d+)?)(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks)$/);
      if (!m) {
        toast.error('Use format like 30m, 12h, 1d, 5d, or 1w');
        return;
      }
      const num = parseFloat(m[1]);
      if (!Number.isFinite(num) || num <= 0) {
        toast.error('Duration must be positive');
        return;
      }
      const u = m[2];
      const shortUnit = u.startsWith('w') ? 'w' : u.startsWith('d') ? 'd' : u.startsWith('h') ? 'h' : u.startsWith('s') ? 's' : 'm';
      const compactVal = `${num}${shortUnit}`;
      if (currentModerationPresets.some((p) => p.value === compactVal)) {
        toast.error('Preset already exists');
        return;
      }
      if (currentModerationPresets.length >= 12) {
        toast.error('Maximum 12 presets allowed');
        return;
      }
      const unitWord =
        shortUnit === 'w' ? (num === 1 ? 'Week' : 'Weeks') :
        shortUnit === 'd' ? (num === 1 ? 'Day' : 'Days') :
        shortUnit === 'h' ? (num === 1 ? 'Hour' : 'Hours') :
        shortUnit === 's' ? (num === 1 ? 'Second' : 'Seconds') :
        (num === 1 ? 'Minute' : 'Minutes');
      const finalLabel = newDurationLabel.trim().slice(0, 28) || `${num} ${unitWord}`;
      const prevPresets = currentModerationPresets;
      const nextPresets = [...currentModerationPresets, { label: finalLabel, value: compactVal }];
      setBotSettings((prev: any) => ({ ...prev, moderationDurations: nextPresets }));
      setNewDurationValue('');
      setNewDurationLabel('');
      await savePartialBotSetting(
        'moderationDurations',
        { moderationDurations: nextPresets },
        `Added preset: ${finalLabel}`,
        () => setBotSettings((prev: any) => ({ ...prev, moderationDurations: prevPresets }))
      );
    };

    const handleRemoveModerationPreset = async (valueToRemove: string) => {
      const prevPresets = currentModerationPresets;
      const nextPresets = currentModerationPresets.filter((p) => p.value !== valueToRemove);
      setBotSettings((prev: any) => ({ ...prev, moderationDurations: nextPresets }));
      await savePartialBotSetting(
        'moderationDurations',
        { moderationDurations: nextPresets },
        'Preset removed',
        () => setBotSettings((prev: any) => ({ ...prev, moderationDurations: prevPresets }))
      );
    };

    return (
      <div className="space-y-4 pb-28 md:pb-8 animate-tab-fade-in">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white flex items-center gap-1.5 truncate">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="truncate">Group Management</span>
            </h2>
          </div>

          <span className="text-[11px] px-2.5 py-1 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold font-mono tabular-nums whitespace-nowrap shrink-0">
            {activeGroupModsCount}/6 Active
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
        {/* 1. Link Delete */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-rose-950/25 via-zinc-900/80 to-zinc-950/90 border border-rose-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
                <Link2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Link Delete</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.linkDeleteEnabled
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.linkDeleteEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.linkDeleteEnabled)}
                disabled={savingSection === 'linkDelete'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = Boolean(botSettings.linkDeleteEnabled);
                  setBotSettings((prev: any) => ({ ...prev, linkDeleteEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'linkDelete',
                    { linkDeleteEnabled: nextEnabled },
                    nextEnabled ? 'Link Delete turned ON' : 'Link Delete turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, linkDeleteEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-rose-500"></div>
            </label>
          </div>
        </div>

        {/* 2. Forward Message Delete */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-violet-950/25 via-zinc-900/80 to-zinc-950/90 border border-violet-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-violet-400 shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Forward Message Delete</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.antiForwardEnabled
                      ? 'bg-violet-500/20 text-violet-300 border-violet-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.antiForwardEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.antiForwardEnabled)}
                disabled={savingSection === 'antiForward'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = Boolean(botSettings.antiForwardEnabled);
                  setBotSettings((prev: any) => ({ ...prev, antiForwardEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'antiForward',
                    { antiForwardEnabled: nextEnabled },
                    nextEnabled ? 'Forward Message Delete turned ON' : 'Forward Message Delete turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, antiForwardEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-500"></div>
            </label>
          </div>
        </div>

        {/* 3. Ban / Unban */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-amber-950/20 via-zinc-900/80 to-zinc-950/90 border border-amber-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <Ban className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Ban / Unban</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.banEnabled !== false
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.banEnabled !== false ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={botSettings.banEnabled !== false}
                disabled={savingSection === 'ban'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = botSettings.banEnabled !== false;
                  setBotSettings((prev: any) => ({ ...prev, banEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'ban',
                    { banEnabled: nextEnabled },
                    nextEnabled ? 'Ban / Unban turned ON' : 'Ban / Unban turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, banEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>
        </div>

        {/* 4. Mute / Unmute */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-sky-950/25 via-zinc-900/80 to-zinc-950/90 border border-sky-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                <VolumeX className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Mute / Unmute</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.muteEnabled !== false
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.muteEnabled !== false ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={botSettings.muteEnabled !== false}
                disabled={savingSection === 'mute'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = botSettings.muteEnabled !== false;
                  setBotSettings((prev: any) => ({ ...prev, muteEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'mute',
                    { muteEnabled: nextEnabled },
                    nextEnabled ? 'Mute / Unmute turned ON' : 'Mute / Unmute turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, muteEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-sky-500"></div>
            </label>
          </div>
        </div>

        {/* 5. Clean Service */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-emerald-950/20 via-zinc-900/80 to-zinc-950/90 border border-emerald-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Clean Service</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.cleanServiceEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.cleanServiceEnabled ? 'ON' : 'OFF'}
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400 mt-0.5">Delete join &amp; leave service messages</p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(botSettings.cleanServiceEnabled)}
                disabled={savingSection === 'cleanService'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = Boolean(botSettings.cleanServiceEnabled);
                  setBotSettings((prev: any) => ({ ...prev, cleanServiceEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'cleanService',
                    { cleanServiceEnabled: nextEnabled },
                    nextEnabled ? 'Clean Service turned ON' : 'Clean Service turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, cleanServiceEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
            </label>
          </div>
        </div>

        {/* 5b. Welcome Message & Auto-Delete */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-teal-950/20 via-zinc-900/80 to-zinc-950/90 border border-teal-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Welcome Message</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    botSettings.welcomeMessageEnabled !== false
                      ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}>
                    {botSettings.welcomeMessageEnabled !== false ? 'ON' : 'OFF'}
                  </span>
                </div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={botSettings.welcomeMessageEnabled !== false}
                disabled={savingSection === 'welcomeMessage'}
                onChange={async (e) => {
                  const nextEnabled = e.target.checked;
                  const prevEnabled = botSettings.welcomeMessageEnabled !== false;
                  setBotSettings((prev: any) => ({ ...prev, welcomeMessageEnabled: nextEnabled }));
                  await savePartialBotSetting(
                    'welcomeMessage',
                    { welcomeMessageEnabled: nextEnabled },
                    nextEnabled ? 'Welcome Message turned ON' : 'Welcome Message turned OFF',
                    () => setBotSettings((prev: any) => ({ ...prev, welcomeMessageEnabled: prevEnabled }))
                  );
                }}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-500"></div>
            </label>
          </div>

          <div className="pt-2.5 border-t border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <Clock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span className="text-xs font-semibold text-zinc-200">Auto-Delete</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                  botSettings.welcomeAutoDeleteEnabled
                    ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}>
                  {botSettings.welcomeAutoDeleteEnabled ? 'ON' : 'OFF'}
                </span>
                {botSettings.welcomeAutoDeleteEnabled && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded font-mono tabular-nums bg-zinc-900 border border-zinc-700 text-zinc-300">
                    {(() => {
                      const s = Math.max(1, Math.round(Number(botSettings.welcomeAutoDeleteSeconds) || 60));
                      return s >= 60 && s % 60 === 0 ? `${s / 60}m` : `${s}s`;
                    })()}
                  </span>
                )}
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={Boolean(botSettings.welcomeAutoDeleteEnabled)}
                  disabled={savingSection === 'welcomeAutoDelete'}
                  onChange={async (e) => {
                    const nextEnabled = e.target.checked;
                    const prevEnabled = Boolean(botSettings.welcomeAutoDeleteEnabled);
                    const prevSec = Math.max(1, Math.round(Number(botSettings.welcomeAutoDeleteSeconds) || 60));
                    if (nextEnabled) {
                      const rawNum = parseInt(welcomeDeleteInput.trim(), 10);
                      if (!welcomeDeleteInput.trim() || !Number.isFinite(rawNum) || rawNum <= 0) {
                        toast.error('Please enter a valid positive duration');
                        return;
                      }
                      const nextSeconds = Math.min(86400, welcomeDeleteUnit === 'minutes' ? rawNum * 60 : rawNum);
                      setBotSettings((prev: any) => ({
                        ...prev,
                        welcomeAutoDeleteEnabled: true,
                        welcomeAutoDeleteSeconds: nextSeconds
                      }));
                      await savePartialBotSetting(
                        'welcomeAutoDelete',
                        { welcomeAutoDeleteEnabled: true, welcomeAutoDeleteSeconds: nextSeconds },
                        `Welcome auto-delete ON (${rawNum} ${welcomeDeleteUnit})`,
                        () => setBotSettings((prev: any) => ({
                          ...prev,
                          welcomeAutoDeleteEnabled: prevEnabled,
                          welcomeAutoDeleteSeconds: prevSec
                        }))
                      );
                    } else {
                      setBotSettings((prev: any) => ({ ...prev, welcomeAutoDeleteEnabled: false }));
                      await savePartialBotSetting(
                        'welcomeAutoDelete',
                        { welcomeAutoDeleteEnabled: false },
                        'Welcome auto-delete OFF',
                        () => setBotSettings((prev: any) => ({ ...prev, welcomeAutoDeleteEnabled: prevEnabled }))
                      );
                    }
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-teal-500"></div>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={welcomeDeleteInput}
                onChange={(e) => {
                  const val = e.target.value;
                  if (/^\d*$/.test(val)) {
                    setWelcomeDeleteInput(val);
                  }
                }}
                placeholder="Duration"
                className="w-20 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-center text-white tabular-nums placeholder:text-zinc-600 focus:outline-none focus:border-teal-500"
              />

              <div className="inline-flex rounded-xl bg-zinc-950 border border-zinc-800 p-0.5">
                {(['seconds', 'minutes'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setWelcomeDeleteUnit(unit)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      welcomeDeleteUnit === unit
                        ? 'bg-teal-500/20 text-teal-300'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {unit === 'seconds' ? 'Sec' : 'Min'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={savingSection === 'welcomeAutoDelete'}
                onClick={async () => {
                  const rawNum = parseInt(welcomeDeleteInput.trim(), 10);
                  if (!welcomeDeleteInput.trim() || !Number.isFinite(rawNum) || rawNum <= 0) {
                    toast.error('Please enter a valid positive duration');
                    return;
                  }
                  const maxForUnit = welcomeDeleteUnit === 'minutes' ? 1440 : 86400;
                  const clampedUnitVal = Math.min(maxForUnit, rawNum);
                  const nextSeconds = welcomeDeleteUnit === 'minutes' ? clampedUnitVal * 60 : clampedUnitVal;
                  const prevSec = Math.max(1, Math.round(Number(botSettings.welcomeAutoDeleteSeconds) || 60));
                  setWelcomeDeleteInput(String(clampedUnitVal));
                  setBotSettings((prev: any) => ({ ...prev, welcomeAutoDeleteSeconds: nextSeconds }));
                  await savePartialBotSetting(
                    'welcomeAutoDelete',
                    { welcomeAutoDeleteSeconds: nextSeconds },
                    `Welcome auto-delete set to ${clampedUnitVal} ${welcomeDeleteUnit}`,
                    () => setBotSettings((prev: any) => ({ ...prev, welcomeAutoDeleteSeconds: prevSec }))
                  );
                }}
                className="ml-auto px-3.5 py-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingSection === 'welcomeAutoDelete' ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 6. Warning Limit */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-orange-950/20 via-zinc-900/80 to-zinc-950/90 border border-orange-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                  <span>Warning Limit</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold font-mono tabular-nums bg-orange-500/20 text-orange-300 border border-orange-500/40">
                    {botSettings.groupWarningLimit ?? 3} Warnings
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWarningLimitInput((v) => Math.max(1, (Number(v) || 3) - 1))}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                title="Decrease warning limit"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={1}
                max={100}
                value={warningLimitInput}
                onChange={(e) => setWarningLimitInput(Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 1)))}
                className="w-20 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-center text-white tabular-nums focus:outline-none focus:border-orange-500"
              />
              <button
                type="button"
                onClick={() => setWarningLimitInput((v) => Math.min(100, (Number(v) || 3) + 1))}
                className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 cursor-pointer"
                title="Increase warning limit"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              {[2, 3, 5, 10].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWarningLimitInput(preset)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold font-mono border tabular-nums cursor-pointer transition-colors ${
                    warningLimitInput === preset
                      ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={savingSection === 'warningLimit'}
              onClick={async () => {
                const nextLimit = Math.max(1, Math.min(100, Math.round(Number(warningLimitInput) || 3)));
                const prevLimit = botSettings.groupWarningLimit ?? 3;
                setWarningLimitInput(nextLimit);
                setBotSettings((prev: any) => ({ ...prev, groupWarningLimit: nextLimit }));
                await savePartialBotSetting(
                  'warningLimit',
                  { groupWarningLimit: nextLimit, groupWarningMode: botSettings.groupWarningMode || 'ban' },
                  `Warning limit set to ${nextLimit}`,
                  () => {
                    setBotSettings((prev: any) => ({ ...prev, groupWarningLimit: prevLimit }));
                    setWarningLimitInput(prevLimit);
                  }
                );
              }}
              className="ml-auto px-3.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savingSection === 'warningLimit' ? 'Saving...' : 'Save Limit'}</span>
            </button>
          </div>

          {/* Max Warning Action Mode (/warningmode) */}
          <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-zinc-300">Max Warnings Action (/warningmode):</span>
            <div className="flex items-center gap-1.5">
              {(['ban', 'mute', 'kick'] as const).map((modeOpt) => {
                const active = (botSettings.groupWarningMode || 'ban') === modeOpt;
                return (
                  <button
                    key={modeOpt}
                    type="button"
                    disabled={savingSection === 'warningLimit'}
                    onClick={async () => {
                      const prevMode = botSettings.groupWarningMode || 'ban';
                      setBotSettings((prev: any) => ({ ...prev, groupWarningMode: modeOpt }));
                      await savePartialBotSetting(
                        'warningLimit',
                        { groupWarningMode: modeOpt },
                        `Warning mode set to ${modeOpt.toUpperCase()}`,
                        () => setBotSettings((prev: any) => ({ ...prev, groupWarningMode: prevMode }))
                      );
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase border cursor-pointer transition-colors disabled:opacity-50 ${
                      active
                        ? 'bg-orange-500 text-zinc-950 border-orange-400'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {modeOpt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 7. Ban / Mute Duration Presets */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-indigo-950/20 via-zinc-900/80 to-zinc-950/90 border border-indigo-500/30 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-white truncate">Ban / Mute Duration Presets</span>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono tabular-nums shrink-0">
              {currentModerationPresets.length} Presets
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {currentModerationPresets.length === 0 ? (
              <span className="text-[11px] text-zinc-500">No preset buttons</span>
            ) : (
              currentModerationPresets.map((preset) => (
                <div
                  key={preset.value}
                  className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-xs text-indigo-200"
                >
                  <span className="font-semibold">{preset.label}</span>
                  <span className="text-[10px] font-mono text-indigo-300/80">({preset.value})</span>
                  <button
                    type="button"
                    disabled={savingSection === 'moderationDurations'}
                    onClick={() => handleRemoveModerationPreset(preset.value)}
                    className="app-close-btn w-4 h-4 rounded-md border border-transparent bg-indigo-950/60 hover:bg-rose-500/30 text-indigo-300 hover:text-rose-200 flex items-center justify-center cursor-pointer transition-colors"
                    title="Remove preset"
                    aria-label="Remove preset"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
            <input
              type="text"
              value={newDurationValue}
              onChange={(e) => setNewDurationValue(e.target.value)}
              placeholder="Duration (e.g. 12h, 3d)"
              className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <input
              type="text"
              value={newDurationLabel}
              onChange={(e) => setNewDurationLabel(e.target.value)}
              placeholder="Label (optional)"
              className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              disabled={savingSection === 'moderationDurations' || !newDurationValue.trim()}
              onClick={handleAddModerationPreset}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>

        {/* 8. Group Scope & Command Reference */}
        <div className="glass-panel rounded-2xl p-4 border border-zinc-800 space-y-2.5 text-[11px] text-zinc-400">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">Group Moderation Commands</span>
            <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono tabular-nums">
              {chatWhitelistEnabled ? `${allowedChats.length} Allowed Chat(s)` : 'All Connected Groups'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
            <div><code className="text-sky-300">/ban [user] [time] [reason]</code></div>
            <div><code className="text-sky-300">/unban &lt;id_or_@user&gt;</code></div>
            <div><code className="text-sky-300">/mute [user] [time] [reason]</code></div>
            <div><code className="text-sky-300">/unmute &lt;id_or_@user&gt;</code></div>
            <div><code className="text-sky-300">/cleanservice [on|off]</code></div>
            <div><code className="text-sky-300">/linkdelete [on|off]</code></div>
            <div><code className="text-sky-300">/setwelcome &lt;text&gt;</code></div>
            <div><code className="text-sky-300">/info</code></div>
          </div>
        </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: WEBHOOK SETUP (Standalone Section)
  // -------------------------------------------------------------
  if (subView === 'webhook') {
    return (
      <div className="space-y-4 pb-28 md:pb-8 md:max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Webhook Setup</h2>
          </div>
          <span className="text-xs text-zinc-400 shrink-0">Endpoint Config</span>
        </div>

        {webhookStatusMsg && (
          <div
            className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
              webhookStatusMsg.type === 'success'
                ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-300'
                : 'bg-rose-500/10 border border-rose-500/20 text-rose-300'
            }`}
          >
            {webhookStatusMsg.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0 space-y-1">
              <div className="font-semibold break-words">{webhookStatusMsg.text}</div>
              {webhookStatusMsg.details && (
                <div className="text-[11px] font-mono text-zinc-300 bg-zinc-950/70 p-2 rounded-lg border border-zinc-800 space-y-0.5">
                  <div className="break-words">Bot Name: {webhookStatusMsg.details.first_name}</div>
                  <div className="break-all">Username: @{webhookStatusMsg.details.username}</div>
                  <div>Bot ID: {webhookStatusMsg.details.id}</div>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="glass-panel rounded-2xl p-4 border border-zinc-800 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1">
              Application Webhook URL
            </label>
            <input
              type="text"
              value={webhookAppUrl}
              onChange={(e) => setWebhookAppUrl(e.target.value)}
              placeholder="e.g. https://your-app-domain.com"
              className="w-full bg-zinc-900 border border-zinc-700 rounded-xl py-2 px-3 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleCheckBotInfo}
              disabled={webhookLoading}
              className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {webhookLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Test Bot Token</span>
            </button>
            <button
              type="button"
              onClick={handleRegisterWebhook}
              disabled={webhookLoading}
              className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-blue-600/30 disabled:opacity-50 transition-colors"
            >
              {webhookLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span>Set Webhook</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: BROADCAST SYSTEM (Rich Media: Photo, Video, Audio, Voice, Text)
  // -------------------------------------------------------------
  if (subView === 'broadcast') {
    return (
      <div className="space-y-4 pb-28 md:pb-8 md:max-w-4xl">
        {/* Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Broadcast</h2>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-300 font-semibold shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{broadcastUsersCount} Reachable Users</span>
          </div>
        </div>

        {/* Broadcast Container */}
        <div className="glass-panel rounded-3xl p-4 sm:p-5 border border-zinc-800 space-y-4 shadow-xl">
          {/* Header */}
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-red-500/20 to-rose-600/30 text-red-400 border border-red-500/40 flex items-center justify-center shrink-0 shadow-md shadow-red-500/10">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-tight">Mass Broadcast Notification</h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 font-mono font-semibold">
                  All Media
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Dispatch rich notifications and announcements to all bot users in direct message. Strictly supports all rich media types.
              </p>
            </div>
          </div>

          {/* Audience Target Selector */}
          <div className="p-3.5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-red-400" />
                <span>Broadcast Audience</span>
              </span>
              <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setBroadcastTargetMode('all')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    broadcastTargetMode === 'all'
                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  All Users ({broadcastUsersCount})
                </button>
                <button
                  type="button"
                  onClick={() => setBroadcastTargetMode('specific')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                    broadcastTargetMode === 'specific'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Specific User(s)
                </button>
              </div>
            </div>

            {broadcastTargetMode === 'specific' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">
                    Enter Telegram User IDs or @usernames (comma, space, or newline separated)
                  </span>
                  {broadcastTargetInput.trim() && (
                    <button
                      type="button"
                      onClick={() => setBroadcastTargetInput('')}
                      className="text-[10px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={broadcastTargetInput}
                  onChange={(e) => setBroadcastTargetInput(e.target.value)}
                  placeholder="e.g. 123456789, 987654321, @username"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500 placeholder:text-zinc-600"
                />
                {broadcastUsersList.length > 0 && (() => {
                  const eligibleBroadcastUsers = broadcastUsersList.filter((u) => !u.isBanned);
                  const visiblePickUsers = eligibleBroadcastUsers.slice(0, broadcastUsersLimit);
                  const hasMorePickUsers = eligibleBroadcastUsers.length > visiblePickUsers.length;
                  return (
                    <div className="space-y-1.5">
                      <span className="text-[10px] text-zinc-500 font-semibold">Quick Pick Users ({eligibleBroadcastUsers.length}):</span>
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {visiblePickUsers.map((u) => {
                          const selected = parseBroadcastTargetTokens(broadcastTargetInput).includes(u.id);
                          const label = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.id;
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() => handleToggleQuickPickUser(u.id)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                  : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                              }`}
                            >
                              {label} ({u.id})
                            </button>
                          );
                        })}
                      </div>
                      {hasMorePickUsers && (
                        <button
                          type="button"
                          onClick={() => setBroadcastUsersLimit((prev) => prev + 30)}
                          className="text-[10px] font-semibold text-sky-300 hover:underline cursor-pointer"
                        >
                          Show more users ({eligibleBroadcastUsers.length - visiblePickUsers.length} remaining)
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* 1. Media Type Selector */}
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Select Notification Type *
            </label>
            <div className="grid grid-cols-5 gap-1 sm:gap-1.5 p-1 bg-zinc-900 border border-zinc-800 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setBroadcastMediaType('text');
                  setBroadcastFile(null);
                  setBroadcastMediaUrl('');
                }}
                className={`min-w-0 py-2 px-0.5 sm:px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  broadcastMediaType === 'text'
                    ? 'bg-red-500/20 text-sky-300 border border-red-500/40 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                <span className="text-[10px] sm:text-[11px] truncate max-w-full">Text</span>
              </button>

              <button
                type="button"
                onClick={() => setBroadcastMediaType('photo')}
                className={`min-w-0 py-2 px-0.5 sm:px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  broadcastMediaType === 'photo'
                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span className="text-[10px] sm:text-[11px] truncate max-w-full">Photo</span>
              </button>

              <button
                type="button"
                onClick={() => setBroadcastMediaType('video')}
                className={`min-w-0 py-2 px-0.5 sm:px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  broadcastMediaType === 'video'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <VideoIcon className="w-4 h-4" />
                <span className="text-[10px] sm:text-[11px] truncate max-w-full">Video</span>
              </button>

              <button
                type="button"
                onClick={() => setBroadcastMediaType('audio')}
                className={`min-w-0 py-2 px-0.5 sm:px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  broadcastMediaType === 'audio'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Music className="w-4 h-4" />
                <span className="text-[10px] sm:text-[11px] truncate max-w-full">Audio</span>
              </button>

              <button
                type="button"
                onClick={() => setBroadcastMediaType('voice')}
                className={`min-w-0 py-2 px-0.5 sm:px-1 rounded-xl text-xs font-semibold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                  broadcastMediaType === 'voice'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span className="text-[10px] sm:text-[11px] truncate max-w-full">Voice</span>
              </button>
            </div>
          </div>

          {/* 2. Media Source Selection & File Picker (When mediaType !== 'text') */}
          {broadcastMediaType !== 'text' && (
            <div className="p-3.5 rounded-2xl bg-gradient-to-b from-zinc-900 to-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  {broadcastMediaType === 'photo' && <ImageIcon className="w-4 h-4 text-rose-400" />}
                  {broadcastMediaType === 'video' && <VideoIcon className="w-4 h-4 text-purple-400" />}
                  {broadcastMediaType === 'audio' && <Music className="w-4 h-4 text-amber-400" />}
                  {broadcastMediaType === 'voice' && <Mic className="w-4 h-4 text-emerald-400" />}
                  <span className="capitalize">{broadcastMediaType} Media Source</span>
                </span>

                <div className="flex bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setBroadcastMediaSource('upload')}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                      broadcastMediaSource === 'upload'
                        ? 'bg-red-500/20 text-sky-300 border border-red-500/30'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setBroadcastMediaSource('url')}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-all cursor-pointer ${
                      broadcastMediaSource === 'url'
                        ? 'bg-red-500/20 text-sky-300 border border-red-500/30'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    URL / File ID
                  </button>
                </div>
              </div>

              {/* Upload from Gallery / Device */}
              {broadcastMediaSource === 'upload' && (
                <div className="space-y-2">
                  <label className="w-full py-4 px-4 rounded-xl border border-dashed border-zinc-700 hover:border-red-500/50 bg-zinc-900/60 hover:bg-zinc-900 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-all">
                    <Paperclip className="w-5 h-5 text-red-400" />
                    <span className="text-xs font-semibold text-white">
                      {broadcastFile ? broadcastFile.name : `Select ${broadcastMediaType.toUpperCase()} from Device`}
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {broadcastMediaType === 'photo' && 'Supports JPG, PNG, WEBP (gallery photos)'}
                      {broadcastMediaType === 'video' && 'Supports MP4, MOV, MKV, WebM video clips'}
                      {broadcastMediaType === 'audio' && 'Supports MP3, M4A, WAV audio files'}
                      {broadcastMediaType === 'voice' && 'Supports OGG, MP3, M4A voice notes'}
                    </span>
                    <input
                      type="file"
                      accept={
                        broadcastMediaType === 'photo' ? 'image/*' :
                        broadcastMediaType === 'video' ? 'video/*' :
                        broadcastMediaType === 'audio' ? 'audio/*' :
                        'audio/*,.ogg,.mp3,.m4a'
                      }
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setBroadcastFile(file);
                        }
                      }}
                    />
                  </label>

                  {broadcastFile && (
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
                      <div className="flex items-center gap-2 min-w-0 pr-2">
                        {broadcastMediaType === 'photo' && <ImageIcon className="w-4 h-4 text-rose-400 shrink-0" />}
                        {broadcastMediaType === 'video' && <VideoIcon className="w-4 h-4 text-purple-400 shrink-0" />}
                        {broadcastMediaType === 'audio' && <Music className="w-4 h-4 text-amber-400 shrink-0" />}
                        {broadcastMediaType === 'voice' && <Mic className="w-4 h-4 text-emerald-400 shrink-0" />}
                        <div className="truncate text-white font-medium">
                          {broadcastFile.name}
                        </div>
                        <span className="text-[10px] text-zinc-400 font-mono shrink-0">
                          ({(broadcastFile.size / (1024 * 1024)).toFixed(2)} MB)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBroadcastFile(null)}
                        className="text-rose-400 hover:text-rose-300 text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* URL or Telegram File ID input */}
              {broadcastMediaSource === 'url' && (
                <div>
                  <input
                    type="text"
                    value={broadcastMediaUrl}
                    onChange={(e) => setBroadcastMediaUrl(e.target.value)}
                    placeholder={`Enter ${broadcastMediaType} URL or Telegram file_id...`}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl py-2 px-3 text-xs text-white font-mono focus:outline-none focus:border-red-500 placeholder:text-zinc-600"
                  />
                  <p className="text-[10px] text-zinc-400 mt-1">
                    Direct public media URL or pre-existing Telegram file_id.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 3. Notification Message / Caption Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300">
                {broadcastMediaType === 'text' ? 'Announcement Message *' : 'Media Caption (Optional)'}
              </label>
              <span className="text-[11px] text-zinc-500 font-mono">
                {broadcastMessage.length} characters
              </span>
            </div>

            <textarea
              ref={broadcastTextareaRef}
              rows={4}
              value={broadcastMessage}
              onChange={(e) => {
                setBroadcastMessage(e.target.value);
                syncTextareaSelection(e.currentTarget, broadcastSelectionRef);
              }}
              onSelect={(e) => syncTextareaSelection(e.currentTarget, broadcastSelectionRef)}
              onKeyUp={(e) => syncTextareaSelection(e.currentTarget, broadcastSelectionRef)}
              onClick={(e) => syncTextareaSelection(e.currentTarget, broadcastSelectionRef)}
              onBlur={(e) => syncTextareaSelection(e.currentTarget, broadcastSelectionRef)}
              placeholder={
                broadcastMediaType === 'text'
                  ? 'Write your announcement message here... (HTML tags <b>, <i>, <code> supported)'
                  : 'Add an optional caption for this media...'
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-xl p-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500/30 transition-colors"
            />

            {/* Formatting & Placeholder Helpers */}
            <div className="flex flex-wrap items-center justify-between gap-1 pt-1">
              <div className="flex flex-wrap gap-1">
                {['user_name', 'user_id', 'bot_name'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      insertAtCursor(
                        broadcastTextareaRef.current,
                        broadcastMessage,
                        `{${v}}`,
                        setBroadcastMessage,
                        broadcastSelectionRef
                      )
                    }
                    className="bg-zinc-800 border border-zinc-700/80 px-1.5 py-0.5 rounded text-red-400 text-[10px] font-mono hover:bg-zinc-700 cursor-pointer"
                  >
                    +{`{${v}}`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 text-[10px] text-zinc-400">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    wrapSelectionWithTag(
                      broadcastTextareaRef.current,
                      broadcastMessage,
                      '<b>',
                      '</b>',
                      'bold text',
                      setBroadcastMessage,
                      broadcastSelectionRef
                    )
                  }
                  className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold cursor-pointer"
                >
                  B
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    wrapSelectionWithTag(
                      broadcastTextareaRef.current,
                      broadcastMessage,
                      '<i>',
                      '</i>',
                      'italic text',
                      setBroadcastMessage,
                      broadcastSelectionRef
                    )
                  }
                  className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 italic cursor-pointer"
                >
                  I
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    wrapSelectionWithTag(
                      broadcastTextareaRef.current,
                      broadcastMessage,
                      '<code>',
                      '</code>',
                      'code',
                      setBroadcastMessage,
                      broadcastSelectionRef
                    )
                  }
                  className="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-mono cursor-pointer"
                >
                  &lt;/&gt;
                </button>
              </div>
            </div>
          </div>

          {/* 4. Broadcast Options (Pin Message) */}
          <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-300">
                <Pin className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">Pin Message</div>
                <div className="text-[10px] text-zinc-400">Pin notification at the top of user chat</div>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={broadcastPin}
                onChange={(e) => setBroadcastPin(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-red-500"></div>
            </label>
          </div>

          {/* 5. Result Banner */}
          {broadcastResult && (
            <div
              className={`p-3.5 rounded-2xl text-xs space-y-1.5 animate-in fade-in duration-200 ${
                broadcastResult.type === 'success'
                  ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border border-rose-500/30 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {broadcastResult.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{broadcastResult.text}</span>
              </div>
              {broadcastResult.details && (
                <div className="text-[11px] text-zinc-300 font-mono pt-1.5 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>Total: <b>{broadcastResult.details.total}</b></span>
                  <span className="text-emerald-400">Successful: <b>{broadcastResult.details.sent}</b></span>
                  <span className={broadcastResult.details.failed > 0 ? 'text-rose-400' : 'text-zinc-400'}>
                    Failed: <b>{broadcastResult.details.failed}</b>
                  </span>
                  {broadcastResult.details.timedOut && (
                    <span className="text-amber-400">
                      Cancelled (60s timeout): <b>{broadcastResult.details.cancelled ?? 0}</b>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 6. Action Buttons */}
          <div className="pt-2 flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleTestBroadcast}
              disabled={broadcastSending || broadcastTesting}
              className="py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer border border-zinc-700 transition-colors disabled:opacity-50"
            >
              {broadcastTesting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Sending Test...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Test to Me</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSendBroadcast}
              disabled={broadcastSending || broadcastTesting}
              className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-red-600 via-rose-600 to-red-600 hover:from-red-500 hover:to-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-red-600/30 transition-all disabled:opacity-50 active:scale-95"
            >
              {broadcastSending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {broadcastTargetMode === 'specific'
                      ? `Sending to ${parseBroadcastTargetTokens(broadcastTargetInput).length} targeted user(s)...`
                      : `Broadcasting to ${broadcastUsersCount} users...`}
                  </span>
                </>
              ) : (
                <>
                  <Megaphone className="w-4 h-4" />
                  <span>
                    {broadcastTargetMode === 'specific'
                      ? `Send to ${parseBroadcastTargetTokens(broadcastTargetInput).length} Targeted User(s)`
                      : `Broadcast to All Users (${broadcastUsersCount})`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: USER REPORTS
  // -------------------------------------------------------------
  if (subView === 'reports') {
    const filteredReports = reportsList.filter((r) => {
      if (reportFilter === 'all') return true;
      return r.status === reportFilter;
    });

    const pendingCount = reportsList.filter((r) => r.status === 'pending').length;
    const resolvedCount = reportsList.filter((r) => r.status === 'resolved').length;
    const dismissedCount = reportsList.filter((r) => r.status === 'dismissed').length;

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">User Reports</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={loadReports}
              disabled={reportsLoading}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Header Summary */}
        <div className="p-4 rounded-2xl glass-panel border border-rose-500/30 bg-gradient-to-r from-rose-950/30 via-zinc-900 to-zinc-900 shadow-lg space-y-2">
          <div className="flex items-center gap-2 text-rose-400 text-xs font-bold uppercase tracking-wider">
            <Flag className="w-4 h-4" />
            <span>User Reports Management</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Review reports submitted by group members using the <code className="text-rose-300 font-mono">/report</code> command. Take instant action to ban violators or dismiss false flags.
          </p>

          <div className="grid grid-cols-2 min-[360px]:grid-cols-4 gap-2 pt-2">
            <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 text-center">
              <div className="text-lg font-bold text-white font-mono">{reportsList.length}</div>
              <div className="text-[10px] text-zinc-400">Total</div>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-center">
              <div className="text-lg font-bold text-rose-400 font-mono">{pendingCount}</div>
              <div className="text-[10px] text-rose-300">Pending</div>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center">
              <div className="text-lg font-bold text-emerald-400 font-mono">{resolvedCount}</div>
              <div className="text-[10px] text-emerald-300">Resolved</div>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-800/50 border border-zinc-700 text-center">
              <div className="text-lg font-bold text-zinc-400 font-mono">{dismissedCount}</div>
              <div className="text-[10px] text-zinc-400">Dismissed</div>
            </div>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="grid grid-cols-2 min-[360px]:grid-cols-4 gap-1.5 p-1 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-medium">
          {(['all', 'pending', 'resolved', 'dismissed'] as const).map((filter) => (
            <button
              key={filter}
              onClick={() => setReportFilter(filter)}
              className={`min-w-0 py-1.5 px-2 rounded-lg text-center capitalize transition-colors cursor-pointer truncate ${
                reportFilter === filter
                  ? 'bg-rose-500 text-white font-semibold shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>

        {/* Reports List */}
        {reportsLoading ? (
          <div className="p-8 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
            <span>Loading user reports...</span>
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="p-8 rounded-2xl glass-panel border border-zinc-800 text-center space-y-2">
            <CheckCircle className="w-8 h-8 text-emerald-400 mx-auto" />
            <div className="text-xs font-semibold text-white">No reports found</div>
            <p className="text-[11px] text-zinc-400">
              {reportFilter === 'all'
                ? 'No reports have been submitted yet. When users reply with /report, they will show up here.'
                : `No ${reportFilter} reports at this time.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            {filteredReports.slice(0, reportsLimit).map((report) => (
              <div
                key={report.id}
                className="p-4 rounded-2xl glass-panel border border-zinc-800 hover:border-zinc-700 transition-colors space-y-3"
              >
                {/* Header: Status and timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                      report.status === 'pending'
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        : report.status === 'resolved'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                    }`}
                  >
                    {report.status}
                  </span>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    {new Date(report.createdAt).toLocaleString()}
                  </span>
                </div>

                {/* Users info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
                    <span className="text-[10px] text-zinc-500 uppercase font-semibold">Reported User</span>
                    <div className="font-semibold text-white truncate">
                      {report.reportedUserName || 'User'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-mono">
                      {report.reportedUserUsername ? `@${report.reportedUserUsername}` : `ID: ${report.reportedUserId}`}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800 space-y-1">
                    <span className="text-[10px] text-zinc-500 uppercase font-semibold">Reported By</span>
                    <div className="font-semibold text-zinc-300 truncate">
                      {report.reporterName || 'Reporter'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-mono">
                      {report.reporterUsername ? `@${report.reporterUsername}` : `ID: ${report.reporterId}`}
                    </div>
                  </div>
                </div>

                {/* Reason & Chat */}
                <div className="space-y-1 text-xs">
                  <div className="text-zinc-400 flex items-center gap-1">
                    <span className="font-semibold text-zinc-300">Reason:</span>
                    <span className="text-rose-300 italic">{report.reason}</span>
                  </div>
                  {report.chatTitle && (
                    <div className="text-[11px] text-zinc-500">
                      Chat: <span className="text-zinc-300">{report.chatTitle}</span>
                    </div>
                  )}
                </div>

                {/* Content Quote */}
                {report.reportedContent && (
                  <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 text-[11px] font-mono text-zinc-300">
                    <span className="text-zinc-500 block text-[9px] uppercase font-sans mb-0.5">Reported Message:</span>
                    <div className="line-clamp-3 whitespace-pre-wrap">{report.reportedContent}</div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/60">
                  <div className="flex items-center gap-2 flex-wrap">
                    {report.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleResolveReport(report.id, true)}
                          disabled={reportActionLoading === report.id}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Ban User</span>
                        </button>
                        <button
                          onClick={() => handleResolveReport(report.id, false)}
                          disabled={reportActionLoading === report.id}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Resolve</span>
                        </button>
                        <button
                          onClick={() => handleDismissReport(report.id)}
                          disabled={reportActionLoading === report.id}
                          className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </>
                    )}
                    {report.status !== 'pending' && (
                      <span className="text-[11px] text-zinc-500 italic">
                        Marked as {report.status}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleDeleteReport(report.id)}
                    className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Delete Record"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {filteredReports.length > reportsLimit && (
              <div className="lg:col-span-2 flex items-center justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setReportsLimit((prev) => prev + 30)}
                  className="tap px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Load More Reports ({filteredReports.length - reportsLimit} left)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: FRAUD PROTECTION & WORD FILTER
  // -------------------------------------------------------------
  if (subView === 'fraud') {
    return (
      <div className="space-y-4 pb-28 md:pb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <h2 className="text-base font-bold text-white truncate">Fraud Filter</h2>
          </div>
          <button
            onClick={() => {
              if (showAddFraudRule) {
                resetFraudForm();
                setShowAddFraudRule(false);
              } else {
                resetFraudForm();
                setShowAddFraudRule(true);
              }
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddFraudRule ? 'Close Form' : 'Add Word Rule'}</span>
          </button>
        </div>

        {/* Header card */}
        <div className="p-4 rounded-2xl glass-panel border border-amber-500/30 bg-gradient-to-r from-amber-950/30 via-zinc-900 to-zinc-900 shadow-lg space-y-2">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4" />
            <span>Fraud Protection &amp; Anti-Scam Rules</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Automatically block and penalize malicious keywords, spam, or scam phrases in group chats. When triggered by a non-admin, the bot instantly deletes the message, warns the user, or issues a ban.
          </p>
        </div>

        {/* Add / Edit Rule Form */}
        {showAddFraudRule && (
          <form
            onSubmit={handleCreateFraudRule}
            className="p-4 rounded-2xl glass-panel border border-amber-500/40 bg-zinc-900/95 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                {editingFraudRule ? 'Edit Restricted Keyword Rule' : 'Add Restricted Keyword Rule'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  resetFraudForm();
                  setShowAddFraudRule(false);
                }}
                aria-label="Close Fraud Rule Form"
                className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-500 hover:text-zinc-300 shrink-0 cursor-pointer flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                Restricted Keyword or Phrase <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={newFraudKeyword}
                onChange={(e) => setNewFraudKeyword(e.target.value)}
                placeholder="e.g. scam, free crypto, dm me for bonus"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Match Type</label>
                <select
                  value={newFraudMatchType}
                  onChange={(e) => setNewFraudMatchType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="contains">Contains Word</option>
                  <option value="exact">Exact Match</option>
                  <option value="regex">Regular Expression</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Enforcement Action</label>
                <select
                  value={newFraudAction}
                  onChange={(e) => setNewFraudAction(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="delete_and_warn">Delete &amp; Warn User</option>
                  <option value="reply_only">Reply Only</option>
                  <option value="delete">Delete Message Only</option>
                  <option value="warn">Warn User Only</option>
                  <option value="mute">Mute User in Chat</option>
                  <option value="ban">Ban User from Chat &amp; Bot</option>
                </select>
              </div>
            </div>

            {(newFraudAction === 'mute' || newFraudAction === 'ban') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-zinc-950/80 border border-amber-500/25">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-amber-300">
                      Custom Penalty Duration *
                    </label>
                    <span className="text-[10px] text-zinc-400 font-mono">
                      Current: {newFraudDuration}
                    </span>
                  </div>

                  {/* Custom Number + Unit Input */}
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={9999}
                      value={newFraudDurationValue}
                      disabled={newFraudDurationUnit === 'permanent'}
                      onChange={(e) => {
                        const val = Math.max(1, parseInt(e.target.value) || 1);
                        setNewFraudDurationValue(val);
                        if (newFraudDurationUnit === 'minutes') setNewFraudDuration(`${val}m`);
                        else if (newFraudDurationUnit === 'hours') setNewFraudDuration(`${val}h`);
                        else if (newFraudDurationUnit === 'days') setNewFraudDuration(`${val}d`);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500 font-mono disabled:opacity-40"
                      placeholder="e.g. 30"
                    />
                    <select
                      value={newFraudDurationUnit}
                      onChange={(e) => {
                        const unit = e.target.value as any;
                        setNewFraudDurationUnit(unit);
                        if (unit === 'permanent') setNewFraudDuration('permanent');
                        else if (unit === 'minutes') setNewFraudDuration(`${newFraudDurationValue}m`);
                        else if (unit === 'hours') setNewFraudDuration(`${newFraudDurationValue}h`);
                        else if (unit === 'days') setNewFraudDuration(`${newFraudDurationValue}d`);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="minutes">Minutes (m)</option>
                      <option value="hours">Hours (h)</option>
                      <option value="days">Days (d)</option>
                      <option value="permanent">Permanent</option>
                    </select>
                  </div>

                  {/* Quick Select Preset Duration Chips */}
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    {['10m', '30m', '1h', '6h', '12h', '24h', 'permanent'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setNewFraudDuration(d);
                          if (d === 'permanent') {
                            setNewFraudDurationUnit('permanent');
                          } else if (d.endsWith('m')) {
                            setNewFraudDurationUnit('minutes');
                            setNewFraudDurationValue(parseInt(d));
                          } else if (d.endsWith('h')) {
                            setNewFraudDurationUnit('hours');
                            setNewFraudDurationValue(parseInt(d));
                          } else if (d.endsWith('d')) {
                            setNewFraudDurationUnit('days');
                            setNewFraudDurationValue(parseInt(d));
                          }
                        }}
                        className={`text-[10px] px-2 py-0.5 rounded-lg border font-mono transition-all cursor-pointer ${
                          newFraudDuration === d
                            ? 'bg-amber-500/25 border-amber-500 text-amber-300 font-bold'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                    Warning Limit Counter
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={newFraudMaxWarnings}
                    onChange={(e) => setNewFraudMaxWarnings(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                    placeholder="3"
                  />
                  <span className="text-[9px] text-zinc-500 mt-1 block">
                    Offenses before enforcing final {newFraudAction}
                  </span>
                </div>
              </div>
            )}

            <div>
              <label className="text-[11px] font-semibold text-zinc-300 block mb-1">
                {newFraudAction === 'reply_only' ? 'Reply / Caption Message' : 'Custom Warning Message'}{' '}
                <span className="text-zinc-500 font-normal">
                  (supports &#123;user_name&#125;, &#123;user_id&#125;, &#123;keyword&#125;, &#123;warning_count&#125;, &#123;max_warnings&#125;, &#123;action&#125;)
                </span>
              </label>
              <textarea
                value={newFraudWarningText}
                onChange={(e) => setNewFraudWarningText(e.target.value)}
                placeholder={
                  newFraudAction === 'reply_only'
                    ? 'Write your reply or video caption... (sent directly as a quote reply without deleting or warning)'
                    : '⚠️ Warning ({warning_count}/{max_warnings}): Prohibited keyword detected. User: {user_name} | Action: {action}'
                }
                rows={2}
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* Optional Media URL, Type & Direct Video Upload Option */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Optional Media URL</label>
                  <input
                    type="text"
                    value={newFraudMediaUrl}
                    onChange={(e) => {
                      setNewFraudMediaUrl(e.target.value);
                      if (e.target.value && newFraudVideoFile) {
                        setNewFraudVideoFile(null);
                        setNewFraudVideoName('');
                        if (fraudVideoInputRef.current) fraudVideoInputRef.current.value = '';
                      }
                    }}
                    placeholder="https://... or Telegram file ID"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-300 block mb-1">Media Type</label>
                  <select
                    value={newFraudMediaType}
                    onChange={(e) => setNewFraudMediaType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="text">None / Text Only</option>
                    <option value="video">Video</option>
                    <option value="photo">Photo / Image</option>
                    <option value="voice">Voice Note</option>
                    <option value="audio">Audio</option>
                  </select>
                </div>
              </div>

              {/* Direct Video File Upload Option from Device / Gallery */}
              <div className="p-3 rounded-xl bg-zinc-950/70 border border-dashed border-zinc-700/80 hover:border-amber-500/50 transition-colors">
                <input
                  type="file"
                  ref={fraudVideoInputRef}
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setNewFraudVideoFile(file);
                      setNewFraudVideoName(file.name);
                      setNewFraudMediaType('video');
                      setNewFraudMediaUrl('');
                    }
                  }}
                />

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                      <VideoIcon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-1.5">
                        <span>Upload Video File</span>
                        <span className="text-[10px] text-amber-400/90 font-normal">(Device / Gallery)</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 truncate">
                        {newFraudVideoName 
                          ? `Selected: ${newFraudVideoName} (${newFraudVideoFile ? (newFraudVideoFile.size / (1024 * 1024)).toFixed(1) + ' MB' : ''})` 
                          : 'Select video file directly from your device/gallery'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto">
                    {newFraudVideoName ? (
                      <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto">
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-medium border border-amber-500/40 truncate min-w-0 flex-1 sm:max-w-[200px]">
                          {newFraudVideoName}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setNewFraudVideoFile(null);
                            setNewFraudVideoName('');
                            if (fraudVideoInputRef.current) fraudVideoInputRef.current.value = '';
                          }}
                          className="app-close-btn p-1 rounded-lg border border-transparent bg-zinc-800 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer"
                          title="Remove video file"
                          aria-label="Remove video file"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fraudVideoInputRef.current?.click()}
                        className="w-full sm:w-auto px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-amber-500 hover:text-zinc-950 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Video File</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  resetFraudForm();
                  setShowAddFraudRule(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingFraudRule}
                className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingFraudRule && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingFraudRule ? 'Update Rule' : 'Save Keyword Rule'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Rules List */}
        {fraudRulesLoading ? (
          <div className="p-8 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            <span>Loading keyword rules...</span>
          </div>
        ) : fraudRulesList.length === 0 ? (
          <div className="p-8 rounded-2xl glass-panel border border-zinc-800 text-center space-y-2">
            <Shield className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="text-xs font-semibold text-white">No restricted words configured</div>
            <p className="text-[11px] text-zinc-400">
              Click &quot;Add Word Rule&quot; above to create custom triggers that auto-delete, mute, warn, or ban users upon detection.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            {fraudRulesList.map((rule) => (
              <div
                key={rule.id}
                className={`p-4 rounded-2xl glass-panel border transition-all space-y-2.5 ${
                  rule.enabled ? 'border-zinc-800 hover:border-zinc-700' : 'border-zinc-800/40 opacity-60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap min-w-0 flex-1">
                    <span className="text-sm font-bold text-white font-mono bg-zinc-950 px-2.5 py-0.5 rounded-lg border border-zinc-800 break-all max-w-full">
                      {rule.keyword}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300 font-mono">
                      {rule.matchType}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                        rule.action === 'ban'
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : rule.action === 'mute'
                          ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                          : rule.action === 'reply_only'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                          : rule.action === 'delete_and_warn'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {rule.action.replace(/_/g, ' ')}
                    </span>
                    {rule.mediaUrl && rule.mediaType && rule.mediaType !== 'text' && rule.mediaType !== 'none' && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {rule.mediaType === 'video' ? '🎥 Video Reply' : rule.mediaType === 'photo' ? '📸 Photo Reply' : `📎 ${rule.mediaType}`}
                      </span>
                    )}
                    {rule.duration && (rule.action === 'mute' || rule.action === 'ban') && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-zinc-800 text-amber-300 border border-amber-500/20">
                        ⏱️ {rule.duration}
                      </span>
                    )}
                    {rule.action !== 'reply_only' && rule.maxWarnings && rule.maxWarnings > 1 && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700">
                        Max: {rule.maxWarnings} warnings
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditFraudRule(rule)}
                      className="p-1.5 rounded-lg text-sky-300 bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 cursor-pointer transition-colors"
                      title="Edit Rule"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleToggleFraudRule(rule)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                        rule.enabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                          : 'bg-zinc-800 text-zinc-500 border border-zinc-700 hover:bg-zinc-700'
                      }`}
                    >
                      {rule.enabled ? 'Active' : 'Paused'}
                    </button>
                    <button
                      onClick={() => handleDeleteFraudRule(rule.id)}
                      className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Delete Rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {rule.warningText && (
                  <div className="p-2.5 rounded-xl bg-zinc-950/80 border border-zinc-800 text-xs text-zinc-300 italic break-words">
                    {rule.warningText}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: CHAT IGNORE / WHITELIST
  // -------------------------------------------------------------
  if (subView === 'whitelist') {
    const handleToggleStrictWhitelist = async () => {
      setWhitelistSaving(true);
      try {
        const res = await api.toggleChatWhitelist(!chatWhitelistEnabled);
        setChatWhitelistEnabled(Boolean(res.chatWhitelistEnabled));
        setAllowedChats(res.allowedChats || []);
        onRefreshSettings();
        toast.success(
          res.chatWhitelistEnabled
            ? 'Strict Chat Whitelist enabled: non-whitelisted groups/channels are now silently ignored.'
            : 'Strict Chat Whitelist disabled: bot responds in all active groups.'
        );
      } catch (err: any) {
        toast.error(err?.message || 'Failed to update whitelist setting');
      } finally {
        setWhitelistSaving(false);
      }
    };

    const handleAddWhitelistChat = async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmedId = newWhitelistChatId.trim();
      if (!/^-?\d+$/.test(trimmedId)) {
        toast.error('Please enter a valid numeric Chat ID (e.g. -1001234567890)');
        return;
      }
      setWhitelistSaving(true);
      try {
        const res = await api.addAllowedChat({
          chatId: trimmedId,
          title: newWhitelistTitle.trim() || undefined
        });
        setChatWhitelistEnabled(Boolean(res.chatWhitelistEnabled));
        setAllowedChats(res.allowedChats || []);
        setNewWhitelistChatId('');
        setNewWhitelistTitle('');
        onRefreshSettings();
        toast.success('Chat added to authorized whitelist');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to add chat ID');
      } finally {
        setWhitelistSaving(false);
      }
    };

    const handleQuickAllowChannel = async (ch: { chatId: string; name?: string; type?: 'channel' | 'supergroup' | 'group'; username?: string }) => {
      setWhitelistSaving(true);
      try {
        const res = await api.addAllowedChat({
          chatId: ch.chatId,
          title: ch.name,
          type: ch.type,
          username: ch.username
        });
        setChatWhitelistEnabled(Boolean(res.chatWhitelistEnabled));
        setAllowedChats(res.allowedChats || []);
        onRefreshSettings();
        toast.success(`Whitelisted ${ch.name || ch.chatId}`);
      } catch (err: any) {
        toast.error(err?.message || 'Failed to allow chat');
      } finally {
        setWhitelistSaving(false);
      }
    };

    const handleRemoveWhitelistChat = async (chatId: string) => {
      setWhitelistSaving(true);
      try {
        const res = await api.removeAllowedChat(chatId);
        setChatWhitelistEnabled(Boolean(res.chatWhitelistEnabled));
        setAllowedChats(res.allowedChats || []);
        onRefreshSettings();
        toast.success('Chat removed from whitelist');
      } catch (err: any) {
        toast.error(err?.message || 'Failed to remove chat');
      } finally {
        setWhitelistSaving(false);
      }
    };

    const connectedCandidates = (botSettings.requiredChannels || []).filter(
      (ch: any) => ch?.chatId && !allowedChats.some((a) => a.chatId === String(ch.chatId).trim())
    );

    return (
      <div className="space-y-4 pb-28 md:pb-8 animate-tab-fade-in">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-1.5 truncate">
                <VolumeX className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="truncate">Chat Ignore / Whitelist</span>
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Silently ignore all non-whitelisted groups, supergroups &amp; channels
              </p>
            </div>
          </div>
          <button
            onClick={loadChatWhitelist}
            disabled={whitelistLoading}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${whitelistLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 space-y-4">
        {/* Master Guard Card */}
        <div className="p-4 rounded-2xl glass-panel border border-zinc-800 space-y-3">
          <div className="flex flex-col min-[380px]:flex-row min-[380px]:items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                <span>Strict Chat Whitelist Guard</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${
                    chatWhitelistEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                  }`}
                >
                  {chatWhitelistEnabled ? 'ACTIVE' : 'OFF'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                When active, the bot drops every group/channel update outside the whitelist with zero replies, zero prompts, and zero auto-detection—even for admin commands. Private DMs still work.
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleStrictWhitelist}
              disabled={whitelistSaving}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                chatWhitelistEnabled
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
              }`}
            >
              {chatWhitelistEnabled ? 'Enabled' : 'Enable Guard'}
            </button>
          </div>
        </div>

        {/* Add Authorized Chat Form */}
        <form onSubmit={handleAddWhitelistChat} className="p-4 rounded-2xl glass-panel border border-cyan-500/25 space-y-3">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            <span>Authorize New Chat ID</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Telegram Chat ID
              </label>
              <input
                type="text"
                value={newWhitelistChatId}
                onChange={(e) => setNewWhitelistChatId(e.target.value)}
                placeholder="-1001234567890"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                Group / Channel Label (Optional)
              </label>
              <input
                type="text"
                value={newWhitelistTitle}
                onChange={(e) => setNewWhitelistTitle(e.target.value)}
                placeholder="e.g. Official Support Group"
                className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-zinc-400">
              Adding a chat automatically enables Strict Guard.
            </span>
            <button
              type="submit"
              disabled={whitelistSaving}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {whitelistSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <Plus className="w-3.5 h-3.5" />
              <span>Allow Chat</span>
            </button>
          </div>
        </form>
        </div>

        <div className="lg:col-span-7 space-y-4">
        {/* Quick Allow from Connected Channels */}
        {connectedCandidates.length > 0 && (
          <div className="p-4 rounded-2xl glass-panel border border-zinc-800 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Quick Add Connected Chats
            </div>
            <div className="space-y-2">
              {connectedCandidates.map((ch: any) => (
                <div
                  key={ch.chatId}
                  className="p-2.5 rounded-xl bg-zinc-950/80 border border-zinc-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">{ch.name}</div>
                    <div className="text-[10px] font-mono text-zinc-400 truncate">{ch.chatId}</div>
                  </div>
                  <button
                    type="button"
                    disabled={whitelistSaving}
                    onClick={() => handleQuickAllowChannel(ch)}
                    className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    + Allow
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Allowed Chats List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-white tabular-nums">
              Authorized Chats ({allowedChats.length})
            </span>
          </div>

          {whitelistLoading ? (
            <div className="p-6 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Loading authorized chats...</span>
            </div>
          ) : allowedChats.length === 0 ? (
            <div className="p-6 rounded-2xl glass-panel border border-zinc-800 text-center space-y-2">
              <Shield className="w-7 h-7 text-cyan-400 mx-auto" />
              <div className="text-xs font-semibold text-white">No whitelisted chats configured</div>
              <p className="text-[11px] text-zinc-400">
                Add a Telegram group/channel ID above or send <code className="text-cyan-300">/allowchat -100...</code> in bot DM.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {allowedChats.map((entry) => (
                <div
                  key={entry.chatId}
                  className="p-3.5 rounded-2xl glass-panel border border-zinc-800 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-bold text-white truncate">
                        {entry.title || `Chat ${entry.chatId}`}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-800 text-zinc-300 uppercase font-mono shrink-0">
                        {entry.type || 'group'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400 font-mono">
                      <span className="break-all">{entry.chatId}</span>
                      {entry.username && <span className="text-cyan-400 truncate">{entry.username}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(entry.chatId);
                        toast.success('Chat ID copied');
                      }}
                      className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white cursor-pointer"
                      title="Copy Chat ID"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={whitelistSaving}
                      onClick={() => handleRemoveWhitelistChat(entry.chatId)}
                      className="app-danger-icon-btn p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                      title="Remove from Whitelist"
                      aria-label="Remove from Whitelist"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bot Command Reference */}
        <div className="p-3.5 rounded-2xl glass-panel border border-zinc-800 space-y-1.5 text-[11px] text-zinc-400">
          <div className="text-xs font-bold text-white">Telegram Bot Commands</div>
          <div><code className="text-cyan-300">/allowchat &lt;chat_id&gt; [name]</code> — Whitelist chat &amp; activate guard</div>
          <div><code className="text-cyan-300">/ignorechat &lt;chat_id&gt;</code> — Remove chat so bot ignores it</div>
          <div><code className="text-cyan-300">/allowedchats</code> — View current whitelist status in DM</div>
        </div>
        </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: KEY GENERATOR
  // -------------------------------------------------------------
  if (subView === 'key_generator') {
    const parsedNewKeyLines = keyGenText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const CHAR_TYPE_LABELS: Record<KeyGeneratorCharType, string> = {
      numbers: 'Numbers Only (0-9)',
      letters_upper: 'English Letters (A-Z)',
      letters_mixed: 'English Letters (Mixed A-z)',
      alphanumeric: 'Random Alphanumeric (A-Z, 0-9)'
    };

    const buildSampleKeyPreview = (prefix: string, length: string | number, charType: KeyGeneratorCharType) => {
      const safeLen = Math.max(4, Math.min(64, Number(length) || 12));
      const pools: Record<KeyGeneratorCharType, string> = {
        numbers: '482910573649',
        letters_upper: 'XKQMRTWPLZVN',
        letters_mixed: 'XkQmRtWpLzVn',
        alphanumeric: 'A9F3K8Q2M7X4'
      };
      const pattern = pools[charType] || pools.alphanumeric;
      let body = '';
      for (let i = 0; i < safeLen; i++) {
        body += pattern[i % pattern.length];
      }
      return `${prefix.trim()}${body}`;
    };

    const formatRemainingTime = (expiresAt?: string | null) => {
      if (!expiresAt) return 'Unlimited (No Expiry)';
      const expMs = Date.parse(expiresAt);
      if (!Number.isFinite(expMs)) return 'Unlimited';
      const diffMs = expMs - Date.now();
      if (diffMs <= 0) return 'Expired (Auto-deleting...)';
      const totalMins = Math.ceil(diffMs / 60000);
      if (totalMins < 60) return `Expires in ${totalMins}m`;
      const hours = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      if (hours < 24) return mins > 0 ? `Expires in ${hours}h ${mins}m` : `Expires in ${hours}h`;
      const days = Math.floor(hours / 24);
      const remHours = hours % 24;
      return remHours > 0 ? `Expires in ${days}d ${remHours}h` : `Expires in ${days}d`;
    };

    const sortNewestFirst = (a: KeyPoolRecord, b: KeyPoolRecord) =>
      new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    const addKeyPools = keyPoolsList.filter((p) => (p.mode || 'pool') === 'pool').sort(sortNewestFirst);
    const generatorKeyPools = keyPoolsList.filter((p) => p.mode === 'generator').sort(sortNewestFirst);
    const sharedKeyPools = keyPoolsList.filter((p) => p.mode === 'shared').sort(sortNewestFirst);

    const handleCreateKeyPool = async (e: React.FormEvent) => {
      e.preventDefault();
      if (keyGenMode === 'pool' && parsedNewKeyLines.length === 0) {
        toast.error('Please enter at least one key (one key per line).');
        return;
      }
      if (keyGenMode === 'shared' && keyGenSharedText.trim().length === 0) {
        toast.error('Please enter text or a key.');
        return;
      }
      const parsedKeyGenLength = parseInt(keyGenLength, 10);
      if (keyGenMode === 'generator' && (!keyGenLength.trim() || !Number.isFinite(parsedKeyGenLength) || parsedKeyGenLength < 4 || parsedKeyGenLength > 64)) {
        toast.error('Please enter a valid key body length (4 – 64).');
        return;
      }
      const parsedKeyGenDuration = parseInt(keyGenDurationValue, 10);
      if (keyGenDurationUnit !== 'never' && (!keyGenDurationValue.trim() || !Number.isFinite(parsedKeyGenDuration) || parsedKeyGenDuration < 1)) {
        toast.error('Please enter a valid expiry time (minimum 1).');
        return;
      }
      setKeyGenCreating(true);
      try {
        const res = await api.createKeyPool(
          keyGenMode === 'generator'
            ? {
                mode: 'generator',
                title: keyGenTitle.trim() || undefined,
                generatorConfig: {
                  prefix: keyGenPrefix.trim(),
                  length: Math.max(4, Math.min(64, parsedKeyGenLength)),
                  charType: keyGenCharType
                },
                durationUnit: keyGenDurationUnit,
                durationValue: keyGenDurationUnit === 'never' ? undefined : parsedKeyGenDuration
              }
            : keyGenMode === 'shared'
            ? {
                mode: 'shared',
                title: keyGenTitle.trim() || undefined,
                sharedText: keyGenSharedText.trim(),
                durationUnit: keyGenDurationUnit,
                durationValue: keyGenDurationUnit === 'never' ? undefined : parsedKeyGenDuration
              }
            : {
                mode: 'pool',
                title: keyGenTitle.trim() || undefined,
                keysText: keyGenText,
                durationUnit: keyGenDurationUnit,
                durationValue: keyGenDurationUnit === 'never' ? undefined : parsedKeyGenDuration
              }
        );
        setKeyGenTitle('');
        if (keyGenMode === 'pool') setKeyGenText('');
        if (keyGenMode === 'shared') setKeyGenSharedText('');
        setKeyGenDurationUnit('never');
        if (res.pool) {
          setKeyPoolsList((prev) => [res.pool, ...prev.filter((p) => p.id !== res.pool.id)]);
        }
        await loadKeyPools(true);
        if (res.pool?.deepLink) {
          const okMsg =
            keyGenMode === 'generator'
              ? 'Generated dynamic key link & copied to clipboard!'
              : keyGenMode === 'shared'
              ? 'Text link generated & copied!'
              : `Generated key link (${res.pool.totalKeys} keys) & copied to clipboard!`;
          try {
            await navigator.clipboard?.writeText(res.pool.deepLink);
            toast.success(okMsg);
          } catch {
            toast.success(
              keyGenMode === 'generator'
                ? 'Dynamic key link created!'
                : keyGenMode === 'shared'
                ? 'Text link created!'
                : `Generated key link with ${res.pool.totalKeys} keys!`
            );
          }
        }
      } catch (err: any) {
        toast.error(err?.message || 'Failed to generate key link');
      } finally {
        setKeyGenCreating(false);
      }
    };

    const openEditKeyPoolModal = (pool: KeyPoolRecord) => {
      setEditingKeyPool(pool);
      setEditKeyTitle(pool.title || '');
      setEditKeyText((pool.keys || []).map((k) => k.value).join('\n'));
      setEditSharedText(pool.sharedText || '');
      setEditKeyPrefix(pool.generatorConfig?.prefix || '');
      setEditKeyLength(String(pool.generatorConfig?.length || 12));
      setEditKeyCharType(pool.generatorConfig?.charType || 'alphanumeric');
      setEditKeyStatus(pool.status === 'disabled' ? 'disabled' : 'active');
      setEditKeyExpiryMode('keep');
      setEditKeyDurationValue('24');
      setEditKeyResetClaims(false);
    };

    const handleSaveEditedKeyPool = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingKeyPool) return;
      const isGenPool = editingKeyPool.mode === 'generator';
      const isSharedPool = editingKeyPool.mode === 'shared';
      if (isSharedPool) {
        if (!editSharedText.trim()) {
          toast.error('Text cannot be empty.');
          return;
        }
      } else if (!isGenPool) {
        const lines = editKeyText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);
        if (lines.length === 0) {
          toast.error('At least one key line is required.');
          return;
        }
      }
      const parsedEditKeyLength = parseInt(editKeyLength, 10);
      if (isGenPool && (!editKeyLength.trim() || !Number.isFinite(parsedEditKeyLength) || parsedEditKeyLength < 4 || parsedEditKeyLength > 64)) {
        toast.error('Please enter a valid key length (4 – 64).');
        return;
      }
      const parsedEditDuration = parseInt(editKeyDurationValue, 10);
      if (editKeyExpiryMode !== 'keep' && editKeyExpiryMode !== 'never' && (!editKeyDurationValue.trim() || !Number.isFinite(parsedEditDuration) || parsedEditDuration < 1)) {
        toast.error('Please enter a valid expiry duration (minimum 1).');
        return;
      }
      setSavingKeyPool(true);
      try {
        const payload: any = {
          title: editKeyTitle.trim() || editingKeyPool.title,
          status: editKeyStatus,
          resetClaims: editKeyResetClaims
        };
        if (isGenPool) {
          payload.generatorConfig = {
            prefix: editKeyPrefix.trim(),
            length: Math.max(4, Math.min(64, parsedEditKeyLength)),
            charType: editKeyCharType
          };
        } else if (isSharedPool) {
          payload.sharedText = editSharedText.trim();
        } else {
          payload.keysText = editKeyText;
        }
        if (editKeyExpiryMode === 'never') {
          payload.durationUnit = 'never';
          payload.expiresAt = null;
        } else if (editKeyExpiryMode !== 'keep') {
          payload.durationUnit = editKeyExpiryMode;
          payload.durationValue = parsedEditDuration;
        }
        await api.updateKeyPool(editingKeyPool.id, payload);
        toast.success('Key link updated successfully!');
        setEditingKeyPool(null);
        await loadKeyPools();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to update key link');
      } finally {
        setSavingKeyPool(false);
      }
    };

    const handleToggleKeyPoolStatus = async (pool: KeyPoolRecord) => {
      try {
        const nextStatus = pool.status === 'disabled' ? 'active' : 'disabled';
        await api.updateKeyPool(pool.id, { status: nextStatus });
        toast.success(`Key link ${nextStatus === 'active' ? 'activated' : 'disabled'}`);
        await loadKeyPools();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to toggle key link status');
      }
    };

    const handleDeleteKeyPool = async (pool: KeyPoolRecord) => {
      const countNote =
        pool.mode === 'generator'
          ? `${pool.claimedKeys} generated claims`
          : pool.mode === 'shared'
          ? `${pool.totalClaims || 0} claims`
          : `${pool.totalKeys} keys`;
      if (!window.confirm(`Delete key link "${pool.title}" (${countNote})? This cannot be undone.`)) {
        return;
      }
      try {
        await api.deleteKeyPool(pool.id);
        toast.success('Key link deleted');
        if (expandedKeyPoolId === pool.id) setExpandedKeyPoolId(null);
        await loadKeyPools();
      } catch (err: any) {
        toast.error(err?.message || 'Failed to delete key link');
      }
    };

    return (
      <div className="space-y-4 pb-28 md:pb-8 animate-tab-fade-in">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-1.5 truncate">
                <Key className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="truncate">Key Generator</span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadKeyPools(false)}
            disabled={keyPoolsLoading}
            className="px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${keyPoolsLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Mode Switcher + Create Key Link Form */}
        <form onSubmit={handleCreateKeyPool} className="lg:col-span-5 lg:sticky lg:top-6 p-4 rounded-2xl glass-panel border border-emerald-500/25 space-y-3.5">
          {/* Three Distinct Modes Switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setKeyGenMode('pool');
                setExpandedKeyPoolId(null);
              }}
              className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer tabular-nums ${
                keyGenMode === 'pool'
                  ? 'bg-emerald-500 text-zinc-950 shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Key ({addKeyPools.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setKeyGenMode('generator');
                setExpandedKeyPoolId(null);
              }}
              className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer tabular-nums ${
                keyGenMode === 'generator'
                  ? 'bg-cyan-400 text-zinc-950 shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Generate ({generatorKeyPools.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setKeyGenMode('shared');
                setExpandedKeyPoolId(null);
              }}
              className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap transition-all cursor-pointer tabular-nums ${
                keyGenMode === 'shared'
                  ? 'bg-amber-400 text-zinc-950 shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Text ({sharedKeyPools.length})</span>
            </button>
          </div>

          {keyGenMode !== 'shared' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  {keyGenMode === 'pool' ? (
                    <>
                      <Key className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Add Key</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Key Generator</span>
                    </>
                  )}
                </div>
                {keyGenMode === 'pool' ? (
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-mono font-semibold tabular-nums">
                    {parsedNewKeyLines.length} {parsedNewKeyLines.length === 1 ? 'Key' : 'Keys'} Ready
                  </span>
                ) : (
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 font-mono font-semibold">
                    Dynamic
                  </span>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Link Title (Optional)
                </label>
                <input
                  type="text"
                  value={keyGenTitle}
                  onChange={(e) => setKeyGenTitle(e.target.value)}
                  placeholder={
                    keyGenMode === 'pool'
                      ? 'e.g. Premium Access Keys Wave #1'
                      : 'e.g. VIP Auto-Generated Access'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            </>
          )}

          {keyGenMode === 'pool' ? (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Keys List (1 Key Per Line)
                </label>
              </div>
              <textarea
                rows={5}
                value={keyGenText}
                onChange={(e) => setKeyGenText(e.target.value)}
                placeholder={'KEY-001\nKEY-002\nKEY-003'}
                className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500 resize-y"
                required
              />
            </div>
          ) : keyGenMode === 'shared' ? (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                Text
              </label>
              <textarea
                rows={4}
                value={keyGenSharedText}
                onChange={(e) => setKeyGenSharedText(e.target.value)}
                placeholder="Enter key or text..."
                className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400 resize-y"
                required
              />
            </div>
          ) : (
            <div className="space-y-3 p-3 rounded-xl bg-zinc-950/70 border border-cyan-500/20">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Key Prefix (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={keyGenPrefix}
                    onChange={(e) => setKeyGenPrefix(e.target.value)}
                    placeholder="e.g. DARK-, VIP-, or blank"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Key Body Length (4 – 64 chars)
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={64}
                    value={keyGenLength}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        setKeyGenLength(raw);
                      }
                    }}
                    placeholder="12"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Character / Format Type
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { value: 'numbers', label: 'Numbers Only (0-9)' },
                      { value: 'letters_upper', label: 'English Letters (A-Z)' },
                      { value: 'letters_mixed', label: 'English Letters (Mixed)' },
                      { value: 'alphanumeric', label: 'Random Alphanumeric' }
                    ] as { value: KeyGeneratorCharType; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setKeyGenCharType(opt.value)}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-semibold border text-left transition-colors cursor-pointer ${
                        keyGenCharType === opt.value
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-zinc-400">
                  Live Format Preview
                </span>
                <code className="text-xs font-mono text-cyan-300 break-all">
                  {buildSampleKeyPreview(keyGenPrefix, keyGenLength, keyGenCharType)}
                </code>
              </div>
            </div>
          )}

          {/* Link Timer / Expiry Duration */}
          <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Link Expiry Timer</span>
              </span>
              <span className="text-[10px] text-zinc-400">
                {keyGenDurationUnit === 'never'
                  ? 'Unlimited (No Expiry)'
                  : keyGenDurationValue.trim()
                  ? `Expires in ${keyGenDurationValue} ${keyGenDurationUnit}`
                  : `Enter ${keyGenDurationUnit}`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={keyGenDurationUnit}
                onChange={(e) => setKeyGenDurationUnit(e.target.value as any)}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="never">Unlimited (No Expiry)</option>
                <option value="minutes">Minutes</option>
                <option value="hours">Hours</option>
                <option value="days">Days</option>
              </select>

              {keyGenDurationUnit !== 'never' && (
                <input
                  type="number"
                  min={1}
                  max={9999}
                  required
                  placeholder="Time"
                  value={keyGenDurationValue}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '' || /^\d+$/.test(raw)) {
                      setKeyGenDurationValue(raw);
                    }
                  }}
                  className="w-24 px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                />
              )}

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { label: 'Unlimited', unit: 'never' as const, val: 24 },
                  { label: '30m', unit: 'minutes' as const, val: 30 },
                  { label: '1h', unit: 'hours' as const, val: 1 },
                  { label: '24h', unit: 'hours' as const, val: 24 },
                  { label: '7d', unit: 'days' as const, val: 7 }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setKeyGenDurationUnit(preset.unit);
                      setKeyGenDurationValue(String(preset.val));
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      keyGenDurationUnit === preset.unit && (preset.unit === 'never' || Number(keyGenDurationValue) === preset.val)
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10px] text-zinc-400">
              {keyGenMode !== 'shared' && (
                <span>
                  Bot: <code className="text-emerald-300">{keyGenMode === 'pool' ? '/addkey' : '/genkey'}</code>
                </span>
              )}
            </span>
            <button
              type="submit"
              disabled={
                keyGenCreating ||
                (keyGenMode === 'pool' && parsedNewKeyLines.length === 0) ||
                (keyGenMode === 'shared' && keyGenSharedText.trim().length === 0)
              }
              className={`px-4 py-2 rounded-xl text-zinc-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                keyGenMode === 'generator'
                  ? 'bg-cyan-400 hover:bg-cyan-300'
                  : keyGenMode === 'shared'
                  ? 'bg-amber-400 hover:bg-amber-300'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {keyGenCreating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>
                {keyGenMode === 'generator'
                  ? 'Generate Dynamic Link'
                  : keyGenMode === 'shared'
                  ? 'Generate Link'
                  : 'Generate Key Link'}
              </span>
            </button>
          </div>
        </form>

        {/* Strictly Isolated Created Links Section (Only Active Mode Shown, Serial Order) */}
        <div className="lg:col-span-7 min-w-0">
        {(() => {
          const activeList =
            keyGenMode === 'generator'
              ? generatorKeyPools
              : keyGenMode === 'shared'
              ? sharedKeyPools
              : addKeyPools;

          const renderKeyPoolCard = (pool: KeyPoolRecord, serialIndex: number) => {
            const isGenPool = pool.mode === 'generator';
            const isSharedPool = pool.mode === 'shared';
            const isExpanded = expandedKeyPoolId === pool.id;
            const statusBadge =
              pool.status === 'disabled'
                ? { label: 'Disabled', cls: 'bg-zinc-800 text-zinc-300 border-zinc-700' }
                : pool.isExpired
                ? { label: 'Expired', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30' }
                : !isGenPool && !isSharedPool && pool.isSoldOut
                ? { label: 'Sold Out', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/30' }
                : { label: 'Active', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };

            return (
              <div key={pool.id} className="p-3.5 rounded-2xl glass-panel border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold border tabular-nums ${
                          isGenPool
                            ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                            : isSharedPool
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        #{serialIndex + 1}
                      </span>
                      <span className="text-xs font-bold text-white truncate">{pool.title}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                      {isGenPool ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-cyan-200 font-mono tabular-nums">
                          {pool.claimedKeys} Generated
                        </span>
                      ) : isSharedPool ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-amber-200 font-mono tabular-nums">
                          {pool.totalClaims || 0} Claims
                        </span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/10 text-white/85 font-mono tabular-nums">
                          {pool.remainingKeys} / {pool.totalKeys} Left
                        </span>
                      )}
                    </div>

                    {isGenPool && pool.generatorConfig && (
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-mono text-cyan-200/85">
                        <span>Prefix: {pool.generatorConfig.prefix || 'None'}</span>
                        <span>·</span>
                        <span>Length: {pool.generatorConfig.length}</span>
                        <span>·</span>
                        <span>{CHAR_TYPE_LABELS[pool.generatorConfig.charType] || 'Alphanumeric'}</span>
                      </div>
                    )}

                    {isSharedPool && pool.sharedText && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-zinc-950/80 border border-amber-500/20 text-[11px] font-mono text-amber-200 whitespace-pre-wrap break-all line-clamp-3">
                        {pool.sharedText}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-zinc-400">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-amber-400" />
                        {formatRemainingTime(pool.expiresAt)}
                      </span>
                      <span className="tabular-nums">
                        {isSharedPool ? `Total Claims: ${pool.totalClaims || 0} (${pool.keys?.length || 0} users)` : `Claimed: ${pool.claimedKeys}`}
                      </span>
                      <span>Created {new Date(pool.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleKeyPoolStatus(pool)}
                      className={`px-2 py-1.5 rounded-xl text-[10px] font-bold border cursor-pointer ${
                        pool.status === 'disabled'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:text-white'
                      }`}
                      title={pool.status === 'disabled' ? 'Enable Link' : 'Disable Link'}
                    >
                      {pool.status === 'disabled' ? 'Enable' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditKeyPoolModal(pool)}
                      className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                      title="Edit Key Link"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteKeyPool(pool)}
                      className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      title="Delete Key Link"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Shareable Deep Link Row */}
                <div className="flex items-center gap-2 p-2 rounded-xl bg-zinc-950 border border-zinc-800">
                  <code
                    className={`text-[11px] font-mono truncate flex-1 select-all ${
                      isGenPool ? 'text-cyan-300' : isSharedPool ? 'text-amber-300' : 'text-emerald-300'
                    }`}
                  >
                    {pool.deepLink}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(pool.deepLink);
                      toast.success('Claim link copied!');
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${
                      isGenPool
                        ? 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/30'
                        : isSharedPool
                        ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                        : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                  {pool.deepLink.startsWith('http') && (
                    <a
                      href={pool.deepLink}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white shrink-0"
                      title="Open Link"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* Expand / Collapse Keys Inspection */}
                <div>
                  <button
                    type="button"
                    onClick={() => setExpandedKeyPoolId(isExpanded ? null : pool.id)}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                    <span>
                      {isExpanded
                        ? isSharedPool
                          ? 'Hide Claimers Log'
                          : 'Hide Keys Log'
                        : isGenPool
                        ? `Inspect ${pool.totalKeys} Generated Keys`
                        : isSharedPool
                        ? `Inspect ${pool.keys?.length || 0} Claimers`
                        : `Inspect ${pool.totalKeys} Keys & Claims`}
                    </span>
                  </button>

                  {isExpanded && (
                    <div className="mt-2 max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {(pool.keys || []).length === 0 ? (
                        <div className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 text-[11px] text-zinc-400 text-center">
                          {isSharedPool
                            ? 'No claims yet.'
                            : 'No keys generated yet.'}
                        </div>
                      ) : (
                        <>
                          {(pool.keys || []).slice(0, keyPoolKeysLimit).map((k, idx) => (
                            <div
                              key={k.id}
                              className="px-2.5 py-1.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <span className="text-zinc-500 font-mono shrink-0">#{idx + 1}</span>
                                <code className="font-mono text-white truncate">{k.value}</code>
                              </div>
                              {k.claimedBy ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-500/25 font-mono shrink-0">
                                  Claimed by {k.claimedByUsername ? `@${k.claimedByUsername}` : k.claimedBy}
                                </span>
                              ) : (
                                <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 font-semibold shrink-0">
                                  Available
                                </span>
                              )}
                            </div>
                          ))}
                          {(pool.keys || []).length > keyPoolKeysLimit && (
                            <div className="pt-1 flex justify-center">
                              <button
                                type="button"
                                onClick={() => setKeyPoolKeysLimit((prev) => prev + 30)}
                                className="px-3 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-200 hover:text-white cursor-pointer"
                              >
                                Show more ({(pool.keys || []).length - keyPoolKeysLimit} left)
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          };

          if (keyPoolsLoading && keyPoolsList.length === 0) {
            return (
              <div className="p-6 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Loading key links...</span>
              </div>
            );
          }

          return (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  {keyGenMode === 'generator' ? (
                    <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  ) : keyGenMode === 'shared' ? (
                    <Link2 className="w-3.5 h-3.5 text-amber-400" />
                  ) : (
                    <Key className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span className="text-xs font-bold text-white tabular-nums">
                    {keyGenMode === 'generator'
                      ? `Generate Key Links (${activeList.length})`
                      : keyGenMode === 'shared'
                      ? `Text Links (${activeList.length})`
                      : `Add Key Links (${activeList.length})`}
                  </span>
                </div>
                {keyGenMode !== 'shared' && (
                  <span className="text-[10px] text-zinc-400">
                    {keyGenMode === 'generator'
                      ? 'Newest First · Dynamic Rules'
                      : 'Newest First · One-by-One Pool'}
                  </span>
                )}
              </div>

              {activeList.length === 0 ? (
                <div className="p-5 rounded-2xl glass-panel border border-zinc-800/80 text-center space-y-1.5">
                  {keyGenMode === 'generator' ? (
                    <>
                      <Sparkles className="w-6 h-6 text-cyan-400/70 mx-auto" />
                      <div className="text-xs font-semibold text-white">No Generate Key links yet</div>
                    </>
                  ) : keyGenMode === 'shared' ? (
                    <>
                      <Link2 className="w-6 h-6 text-amber-400/70 mx-auto" />
                      <div className="text-xs font-semibold text-white">No Text links yet</div>
                    </>
                  ) : (
                    <>
                      <Key className="w-6 h-6 text-emerald-400/70 mx-auto" />
                      <div className="text-xs font-semibold text-white">No Add Key links yet</div>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeList.map((pool, idx) => renderKeyPoolCard(pool, idx))}
                </div>
              )}
            </div>
          );
        })()}
        </div>
        </div>

        {/* Edit Key Pool Modal */}
        {editingKeyPool && createPortal(
          <div
            className="app-theme-shell fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-[6px]"
            onClick={() => setEditingKeyPool(null)}
          >
            <form
              onSubmit={handleSaveEditedKeyPool}
              onClick={(e) => e.stopPropagation()}
              className="glass-panel w-full max-w-md md:max-w-xl max-h-[90dvh] overflow-y-auto rounded-[24px] p-4 sm:p-5 text-white space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                <div className="flex items-center gap-2 min-w-0">
                  <Edit2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-sm font-bold text-white truncate">
                    {editingKeyPool.mode === 'generator'
                      ? 'Edit Key Generator Link'
                      : editingKeyPool.mode === 'shared'
                      ? 'Edit Text Link'
                      : 'Edit Add Key Link'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingKeyPool(null)}
                  aria-label="Close modal"
                  className="app-close-btn p-1.5 rounded-lg border border-transparent bg-white/10 hover:bg-white/20 text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Link Title
                </label>
                <input
                  type="text"
                  value={editKeyTitle}
                  onChange={(e) => setEditKeyTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              {editingKeyPool.mode === 'generator' ? (
                <div className="space-y-3 p-3 rounded-xl bg-zinc-950/70 border border-cyan-500/20">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Key Prefix (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={editKeyPrefix}
                        onChange={(e) => setEditKeyPrefix(e.target.value)}
                        placeholder="e.g. DARK-"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Key Length (4 – 64)
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={64}
                        value={editKeyLength}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '' || /^\d+$/.test(raw)) {
                            setEditKeyLength(raw);
                          }
                        }}
                        placeholder="12"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-400"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                      Character / Format Type
                    </label>
                    <select
                      value={editKeyCharType}
                      onChange={(e) => setEditKeyCharType(e.target.value as KeyGeneratorCharType)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-cyan-400"
                    >
                      <option value="numbers">Numbers Only (0-9)</option>
                      <option value="letters_upper">English Letters Only (A-Z)</option>
                      <option value="letters_mixed">English Letters Only (Mixed A-z)</option>
                      <option value="alphanumeric">Random Alphanumeric (A-Z, 0-9)</option>
                    </select>
                  </div>
                  <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-zinc-400">Preview:</span>
                    <code className="text-[11px] font-mono text-cyan-300 truncate">
                      {buildSampleKeyPreview(editKeyPrefix, editKeyLength, editKeyCharType)}
                    </code>
                  </div>
                </div>
              ) : editingKeyPool.mode === 'shared' ? (
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Text
                  </label>
                  <textarea
                    rows={5}
                    value={editSharedText}
                    onChange={(e) => setEditSharedText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400 resize-y"
                    required
                  />
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Keys (1 Key Per Line)
                    </label>
                    <span className="text-[10px] text-zinc-400 font-mono">
                      {editKeyText.split(/\r?\n/).map(l => l.trim()).filter(Boolean).length} lines
                    </span>
                  </div>
                  <textarea
                    rows={6}
                    value={editKeyText}
                    onChange={(e) => setEditKeyText(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500 resize-y"
                    required
                  />
                  <p className="text-[10px] text-zinc-400 mt-1">
                    Already-claimed keys stay marked as claimed unless you reset claims below.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Status
                  </label>
                  <select
                    value={editKeyStatus}
                    onChange={(e) => setEditKeyStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="active">Active</option>
                    <option value="disabled">Disabled (Paused)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    Timer Update
                  </label>
                  <select
                    value={editKeyExpiryMode}
                    onChange={(e) => setEditKeyExpiryMode(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="keep">Keep Current Timer</option>
                    <option value="never">Unlimited (No Expiry)</option>
                    <option value="minutes">Reset: Minutes</option>
                    <option value="hours">Reset: Hours</option>
                    <option value="days">Reset: Days</option>
                  </select>
                </div>
              </div>

              {editKeyExpiryMode !== 'keep' && editKeyExpiryMode !== 'never' && (
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                    New Duration ({editKeyExpiryMode})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    required
                    placeholder="Time"
                    value={editKeyDurationValue}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || /^\d+$/.test(raw)) {
                        setEditKeyDurationValue(raw);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editKeyResetClaims}
                  onChange={(e) => setEditKeyResetClaims(e.target.checked)}
                  className="rounded border-zinc-700"
                />
                <span className="text-[11px] text-zinc-300">
                  {editingKeyPool.mode === 'generator'
                    ? 'Clear generated key history (allow users to claim again)'
                    : editingKeyPool.mode === 'shared'
                    ? 'Clear claimers history & reset total claims counter'
                    : 'Reset claim history (mark all keys unclaimed again)'}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingKeyPool(null)}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingKeyPool}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingKeyPool && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: MORE GUEST ACCOUNT
  // -------------------------------------------------------------
  if (subView === 'guest_accounts') {
    const activeCount = guestAccounts.filter((a) => a.enabled !== false).length;

    return (
      <div className="space-y-4 pb-28 md:pb-8 animate-tab-fade-in">
        <input
          ref={guestFileInputRef}
          type="file"
          accept=".dat,.json,application/octet-stream,application/json,text/plain,*/*"
          onChange={handleUploadGuestFile}
          className="hidden"
        />

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-1.5 truncate">
                <UserPlus className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="truncate">More Guest Account</span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={refreshingGuestAccounts || uploadingGuestFile || savingGuestAccount}
              onClick={handleRefreshGuestAccounts}
              aria-label="Refresh guest accounts"
              title="Refresh names & ban status"
              className="p-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingGuestAccounts ? 'animate-spin text-amber-400' : ''}`} />
            </button>

            <button
              type="button"
              disabled={uploadingGuestFile || savingGuestAccount}
              onClick={() => guestFileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {uploadingGuestFile ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{uploadingGuestFile ? 'Resolving...' : 'Upload File'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setGuestActionError(null);
                setShowAddGuestForm((prev) => !prev);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showAddGuestForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{showAddGuestForm ? 'Close' : 'Add'}</span>
            </button>
          </div>
        </div>

        {(savingGuestAccount || uploadingGuestFile || refreshingGuestAccounts) && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs font-semibold text-amber-200">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
            <span>
              {refreshingGuestAccounts
                ? 'Syncing account names & ban status...'
                : 'Verifying account & resolving profile name...'}
            </span>
          </div>
        )}

        {guestActionError && (
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-between gap-2 text-xs font-semibold text-rose-200">
            <span>{guestActionError}</span>
            <button
              type="button"
              onClick={() => setGuestActionError(null)}
              className="app-close-btn p-1 rounded-lg border border-transparent hover:bg-rose-500/20 text-rose-300 cursor-pointer shrink-0 flex items-center justify-center"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Master On / Off Card */}
        <div className="glass-panel rounded-2xl p-4 bg-gradient-to-br from-amber-950/20 via-zinc-900/80 to-zinc-950/90 border border-amber-500/30">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <UserPlus className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white">Guest Account System</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                    guestLikesEnabled
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}
                >
                  {guestLikesEnabled ? 'ON' : 'OFF'}
                </span>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={guestLikesEnabled}
                disabled={togglingGuestSystem}
                onChange={(e) => handleToggleGuestSystem(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
            </label>
          </div>
        </div>

        {/* + Add Form */}
        {showAddGuestForm && (
          <form onSubmit={handleSaveGuestAccount} className="p-4 rounded-2xl glass-panel border border-amber-500/25 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Guest UID
                </label>
                <input
                  type="text"
                  value={guestUidInput}
                  onChange={(e) => setGuestUidInput(e.target.value)}
                  placeholder="Guest UID"
                  disabled={savingGuestAccount || uploadingGuestFile}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                  Guest Password
                </label>
                <input
                  type="password"
                  value={guestPasswordInput}
                  onChange={(e) => setGuestPasswordInput(e.target.value)}
                  placeholder="Guest Password"
                  disabled={savingGuestAccount || uploadingGuestFile}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400 disabled:opacity-60"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={uploadingGuestFile || savingGuestAccount}
                onClick={() => guestFileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {uploadingGuestFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>Upload File</span>
              </button>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setShowAddGuestForm(false)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGuestAccount}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {savingGuestAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{savingGuestAccount ? 'Resolving...' : 'Save'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Added Guest Accounts Counter & List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-white tabular-nums">
              Added Guest Accounts: {guestAccounts.length}
            </span>
            <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
              Active: {activeCount}/{guestAccounts.length}
            </span>
          </div>

          {guestAccountsLoading ? (
            <div className="p-6 text-center text-xs text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            </div>
          ) : guestAccounts.length === 0 ? (
            <div className="p-6 rounded-2xl glass-panel border border-zinc-800 text-center space-y-2">
              <UserPlus className="w-7 h-7 text-amber-400 mx-auto" />
              <div className="text-xs font-semibold text-white">No guest accounts added</div>
            </div>
          ) : (
            <div className="space-y-2">
              {guestAccounts.map((acc) => {
                const isAccountOn = acc.enabled !== false;
                const isEditing = editingGuestId === acc.id;
                const banLabel = acc.isBanned
                  ? acc.banType === 'Permanent'
                    ? 'Permanent Ban'
                    : acc.banType
                    ? `${acc.banType} Ban`
                    : 'Banned'
                  : null;
                return (
                  <div
                    key={acc.id}
                    className={`p-3.5 rounded-2xl glass-panel border space-y-2.5 ${
                      acc.isBanned ? 'border-rose-500/40 bg-rose-950/10' : 'border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {acc.accountName || 'Guest Account'}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                              isAccountOn
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {isAccountOn ? 'ON' : 'OFF'}
                          </span>
                          {banLabel && (
                            <span
                              title={acc.banReason || 'Account Banned'}
                              className="text-[10px] px-1.5 py-0.5 rounded font-semibold border bg-rose-500/20 text-rose-300 border-rose-500/40 flex items-center gap-1"
                            >
                              <Ban className="w-2.5 h-2.5" />
                              <span>{banLabel}</span>
                            </span>
                          )}
                          {acc.lastStatus && !acc.isBanned && (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold uppercase ${
                                acc.lastStatus === 'ok'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {acc.lastStatus === 'ok' ? 'OK' : 'Error'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400">
                          {acc.maskedPassword}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isAccountOn}
                            disabled={togglingGuestId === acc.id}
                            onChange={() => handleToggleIndividualGuestAccount(acc)}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4.5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-3.5 peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500"></div>
                        </label>

                        <button
                          type="button"
                          onClick={() =>
                            isEditing
                              ? setEditingGuestId(null)
                              : handleStartEditGuestAccount(acc)
                          }
                          aria-label={`Edit ${acc.accountName || 'guest account'}`}
                          className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteGuestAccount(acc.id)}
                          disabled={deletingGuestId === acc.id}
                          aria-label={`Delete ${acc.accountName || 'guest account'}`}
                          className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                        >
                          {deletingGuestId === acc.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <form
                        onSubmit={(e) => handleSaveEditGuestAccount(e, acc.id)}
                        className="p-3 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                              Guest UID
                            </label>
                            <input
                              type="text"
                              value={editGuestUidInput}
                              onChange={(e) => setEditGuestUidInput(e.target.value)}
                              required
                              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                              New Guest Password
                            </label>
                            <input
                              type="password"
                              value={editGuestPasswordInput}
                              onChange={(e) => setEditGuestPasswordInput(e.target.value)}
                              placeholder="Leave blank to keep"
                              className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-amber-400"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingGuestId(null)}
                            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={savingEditGuest}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {savingEditGuest && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Save</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: AI MANAGEMENT (All AI Management + AI Instruction / Prompt)
  // -------------------------------------------------------------
  if (subView === 'ai_management') {
    const isProviderOnline = (p: AIProviderClientConfig) =>
      Boolean(p.isOnline && p.enabled !== false && p.confirmed && !p.lastError && (p.hasKey || p.apiKeyMasked));
    const isProviderReady = (p: AIProviderClientConfig) =>
      Boolean(p.enabled !== false && p.confirmed && (p.hasKey || p.apiKeyMasked));

    const sortedProviders = [...(aiConfigState.providers || [])].sort((a, b) => {
      const aOnline = isProviderOnline(a);
      const bOnline = isProviderOnline(b);
      if (aOnline !== bOnline) return aOnline ? -1 : 1;

      const aReady = isProviderReady(a);
      const bReady = isProviderReady(b);
      if (aReady !== bReady) return aReady ? -1 : 1;

      if (aReady && bReady) {
        const aErr = Boolean(a.lastError);
        const bErr = Boolean(b.lastError);
        if (aErr !== bErr) return aErr ? 1 : -1;
      }

      return (a.priority || 1) - (b.priority || 1);
    });
    const hasExplicitOnline = sortedProviders.some(isProviderOnline);
    const activeReadyCount = sortedProviders.filter(isProviderReady).length;

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-2 truncate">
                <Sparkles className="w-4 h-4 text-violet-400 shrink-0" />
                <span>AI Management</span>
              </h2>
              <p className="hidden text-[11px] text-zinc-400">
                Multi-provider failover, /ai session timeout &amp; custom AI instructions
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              loadAIConfig();
              loadAIMemory();
            }}
            disabled={aiConfigLoading || aiMemoryLoading}
            className="glass tap px-3 py-1.5 rounded-xl text-xs font-semibold text-white/80 hover:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${aiConfigLoading || aiMemoryLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Sub-Tabs + Master Switch */}
        <div className="glass rounded-2xl p-3 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-950/80 border border-white/10 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setAiSubTab('providers')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                aiSubTab === 'providers'
                  ? 'bg-violet-500 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>AI Config</span>
            </button>
            <button
              type="button"
              onClick={() => setAiSubTab('prompt')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                aiSubTab === 'prompt'
                  ? 'bg-violet-500 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>AI Prompt</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAiSubTab('memory');
                loadAIMemory();
              }}
              className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                aiSubTab === 'memory'
                  ? 'bg-violet-500 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>AI Memory</span>
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 pt-1 sm:pt-0 border-t border-white/10 sm:border-t-0">
            <div className="text-left sm:text-right">
              <div className="text-xs font-bold text-white">AI Agent (/ai)</div>
              <div className="text-[11px] text-zinc-400 tabular-nums">
                {activeReadyCount > 0
                  ? `${activeReadyCount} confirmed ${activeReadyCount === 1 ? 'key' : 'keys'} ready`
                  : aiConfigState.inheritedFromMain?.count
                  ? `${aiConfigState.inheritedFromMain.count} inherited from Main Bot`
                  : '0 confirmed keys ready'}
              </div>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={aiConfigState.enabled !== false}
                disabled={aiSaving}
                onChange={() =>
                  saveAIConfigPayload(
                    { enabled: aiConfigState.enabled === false },
                    aiConfigState.enabled === false ? 'AI Agent enabled' : 'AI Agent disabled'
                  )
                }
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-zinc-800 rounded-full peer peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-violet-500"></div>
            </label>
          </div>
        </div>

        {aiActionFeedback && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center justify-between gap-2 ${
              aiActionFeedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span>{aiActionFeedback.text}</span>
            <button
              type="button"
              onClick={() => setAiActionFeedback(null)}
              aria-label="Dismiss feedback"
              className="app-close-btn p-1 rounded-lg border border-transparent text-current/70 hover:text-current cursor-pointer shrink-0 flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {aiSubTab === 'providers' ? (
          <div className="space-y-4">
            {/* Clone Bot Inherited Main AI Providers Banner */}
            {aiConfigState.inheritedFromMain &&
              aiConfigState.inheritedFromMain.count > 0 &&
              activeReadyCount === 0 && (
                <div className="glass rounded-2xl p-3.5 border border-sky-400/30 bg-sky-500/[0.06] flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-400/25 shrink-0">
                    <Bot className="w-4 h-4 text-sky-300" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-bold text-white">
                      Using {aiConfigState.inheritedFromMain.count} Inherited Main Bot AI{' '}
                      {aiConfigState.inheritedFromMain.count === 1 ? 'Provider' : 'Providers'}
                    </div>
                    <div className="text-[11px] text-zinc-400 leading-relaxed">
                      This Clone Bot has no local keys yet and safely falls back to the Main Bot&apos;s confirmed pool:{' '}
                      <span className="font-mono text-sky-300">
                        {aiConfigState.inheritedFromMain.providers
                          .map((p) => `${p.name} (${p.provider}/${p.model})`)
                          .join(', ')}
                      </span>
                    </div>
                  </div>
                </div>
              )}

            {/* Single-Row 5-Icon Quick Settings Bar (Idle Timeout, Memory Time, Memory Retention, Voice Bridge, Add AI API) */}
            <div className="space-y-3">
              <div className="glass rounded-2xl px-3 sm:px-4 py-2.5 border border-white/10 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAIProviderForm(false);
                    setEditingAIProviderId(null);
                    setActiveAiOptionPanel((prev) => (prev === 'idle' ? null : 'idle'));
                  }}
                  title="Idle Auto-Off Timeout"
                  aria-label="Idle Auto-Off Timeout"
                  aria-expanded={activeAiOptionPanel === 'idle'}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    activeAiOptionPanel === 'idle'
                      ? 'bg-amber-500/20 border-amber-400/45 text-amber-300 shadow-sm'
                      : 'bg-zinc-900/80 border-zinc-800 text-amber-300/80 hover:text-amber-300 hover:border-amber-400/30'
                  }`}
                >
                  <Clock className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAIProviderForm(false);
                    setEditingAIProviderId(null);
                    setActiveAiOptionPanel((prev) => (prev === 'memory' ? null : 'memory'));
                  }}
                  title="AI Memory Time"
                  aria-label="AI Memory Time"
                  aria-expanded={activeAiOptionPanel === 'memory'}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    activeAiOptionPanel === 'memory'
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-sm'
                      : 'bg-zinc-900/80 border-zinc-800 text-emerald-300/80 hover:text-emerald-300 hover:border-emerald-400/30'
                  }`}
                >
                  <Database className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAIProviderForm(false);
                    setEditingAIProviderId(null);
                    setActiveAiOptionPanel((prev) => {
                      const next = prev === 'retention' ? null : 'retention';
                      if (next === 'retention') {
                        void loadAIMemory();
                      }
                      return next;
                    });
                  }}
                  title="AI Memory Time Retention"
                  aria-label="AI Memory Time Retention"
                  aria-expanded={activeAiOptionPanel === 'retention'}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    activeAiOptionPanel === 'retention'
                      ? 'bg-teal-500/20 border-teal-400/45 text-teal-300 shadow-sm'
                      : 'bg-zinc-900/80 border-zinc-800 text-teal-300/80 hover:text-teal-300 hover:border-teal-400/30'
                  }`}
                >
                  <History className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAIProviderForm(false);
                    setEditingAIProviderId(null);
                    setActiveAiOptionPanel((prev) => (prev === 'voice' ? null : 'voice'));
                  }}
                  title="Voice & Audio Transcription Bridge"
                  aria-label="Voice & Audio Transcription Bridge"
                  aria-expanded={activeAiOptionPanel === 'voice'}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    activeAiOptionPanel === 'voice'
                      ? 'bg-sky-500/20 border-sky-400/45 text-sky-300 shadow-sm'
                      : 'bg-zinc-900/80 border-zinc-800 text-sky-300/80 hover:text-sky-300 hover:border-sky-400/30'
                  }`}
                >
                  <Mic className="w-4.5 h-4.5" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleAddAIProviderIcon}
                  title="Add AI API / Key"
                  aria-label="Add AI API / Key"
                  aria-expanded={showAIProviderForm}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                    showAIProviderForm
                      ? 'bg-violet-500/20 border-violet-400/45 text-violet-300 shadow-sm'
                      : 'bg-zinc-900/80 border-zinc-800 text-violet-300/80 hover:text-violet-300 hover:border-violet-400/30'
                  }`}
                >
                  <Key className="w-4.5 h-4.5" />
                </button>
              </div>

              {activeAiOptionPanel === 'idle' && (
                <div className="glass rounded-2xl p-4 border border-amber-400/25 flex flex-col justify-between gap-3 animate-tab-fade-in">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/25 shrink-0">
                        <Clock className="w-4 h-4 text-amber-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">Idle Auto-Off Timeout</div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                          Auto-closes inactive /ai sessions. Users send /ai again to resume.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveAiOptionPanel(null)}
                      aria-label="Close Idle Auto-Off Timeout"
                      className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-white/10">
                    <div className="flex items-center gap-1 flex-wrap">
                      {[1, 2, 3, 5, 10].map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => setAiIdleMinutesInput(mins)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border whitespace-nowrap cursor-pointer ${
                            aiIdleMinutesInput === mins
                              ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={aiIdleMinutesInput}
                        onChange={(e) =>
                          setAiIdleMinutesInput(Math.max(1, Math.min(120, Number(e.target.value) || 1)))
                        }
                        className="w-14 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-violet-400"
                      />
                      <button
                        type="button"
                        disabled={aiSaving}
                        onClick={() =>
                          saveAIConfigPayload(
                            { idleTimeoutMinutes: aiIdleMinutesInput },
                            `Idle auto-off set to ${aiIdleMinutesInput} min`
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeAiOptionPanel === 'memory' && (
                <div className="glass rounded-2xl p-4 border border-emerald-400/25 flex flex-col justify-between gap-3 animate-tab-fade-in">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/25 shrink-0">
                        <Database className="w-4 h-4 text-emerald-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">AI Memory Time</div>
                        <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                          {aiMemoryTotalRetained} retained · {aiConfigState.memoryRetentionDays || 7}d active
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAiSubTab('memory');
                          loadAIMemory();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        View Logs
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAiOptionPanel(null)}
                        aria-label="Close AI Memory Time"
                        className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-white/10">
                    <div className="flex items-center gap-1 flex-wrap">
                      {[1, 3, 7, 14, 30, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setAiMemoryDaysInput(d)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border whitespace-nowrap cursor-pointer ${
                            aiMemoryDaysInput === d
                              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label="Decrease AI Memory Time"
                        onClick={() => setAiMemoryDaysInput((prev) => Math.max(1, prev - 1))}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={aiMemoryDaysInput}
                        onChange={(e) =>
                          setAiMemoryDaysInput(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))
                        }
                        className="w-14 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-violet-400"
                      />
                      <button
                        type="button"
                        aria-label="Increase AI Memory Time"
                        onClick={() => setAiMemoryDaysInput((prev) => Math.min(3650, prev + 1))}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={aiSaving}
                        onClick={() =>
                          saveAIConfigPayload(
                            { memoryRetentionDays: aiMemoryDaysInput },
                            `AI Memory Time saved (${aiMemoryDaysInput} day${aiMemoryDaysInput === 1 ? '' : 's'})`
                          )
                        }
                        className="px-3 py-1 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeAiOptionPanel === 'voice' && (
                <div className="glass rounded-2xl p-4 border border-sky-400/25 space-y-3 animate-tab-fade-in">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-400/25 shrink-0">
                        <Mic className="w-4 h-4 text-sky-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white flex items-center gap-2 flex-wrap">
                          <span>Voice &amp; Audio Transcription Bridge</span>
                          {aiConfigState.hasSttKey && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-mono text-emerald-300">
                              Key: {aiConfigState.sttApiKeyMasked || '••••'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          Automatically transcribes /ai voice/audio messages via configured Whisper/STT endpoint, Groq, OpenAI, or Gemini keys.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveAiOptionPanel(null)}
                      aria-label="Close Voice Transcription Bridge"
                      className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="url"
                      value={aiSttEndpointDraft}
                      onChange={(e) => setAiSttEndpointDraft(e.target.value)}
                      placeholder="Optional HTTPS STT URL (e.g. .../v1/audio/transcriptions)"
                      className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-sky-400"
                    />
                    <input
                      type="password"
                      value={aiSttKeyDraft}
                      onChange={(e) => setAiSttKeyDraft(e.target.value)}
                      placeholder={aiConfigState.hasSttKey ? 'Leave blank to keep STT key' : 'Optional STT API Key'}
                      className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-sky-400"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={aiSttModelDraft}
                        onChange={(e) => setAiSttModelDraft(e.target.value)}
                        placeholder="whisper-1"
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        disabled={aiSaving}
                        onClick={() =>
                          saveAIConfigPayload(
                            {
                              sttEndpoint: aiSttEndpointDraft.trim(),
                              sttModel: aiSttModelDraft.trim() || 'whisper-1',
                              ...(aiSttKeyDraft.trim() ? { sttApiKey: aiSttKeyDraft.trim() } : {})
                            },
                            'Voice transcription settings saved'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeAiOptionPanel === 'retention' && (
                <div className="glass rounded-2xl p-4 border border-teal-400/25 space-y-3 animate-tab-fade-in">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-teal-500/15 border border-teal-400/25 shrink-0">
                        <History className="w-4 h-4 text-teal-300" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white">AI Memory Time Retention</div>
                        <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                          Configure how many days persistent memory keeps user joins, file requests/deliveries, AI chats, admin logins, and management actions in DATA_DIR.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveAiOptionPanel(null)}
                      aria-label="Close AI Memory Time Retention"
                      className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-white/10">
                    <button
                      type="button"
                      aria-label="Decrease AI Memory Time Retention"
                      onClick={() => setAiMemoryDaysInput((d) => Math.max(1, d - 1))}
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={aiMemoryDaysInput}
                      onChange={(e) => setAiMemoryDaysInput(Math.max(1, Math.min(3650, Number(e.target.value) || 1)))}
                      className="w-16 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-teal-400"
                    />
                    <span className="text-[11px] text-zinc-400 mr-1">days</span>
                    <button
                      type="button"
                      aria-label="Increase AI Memory Time Retention"
                      onClick={() => setAiMemoryDaysInput((d) => Math.min(3650, d + 1))}
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={aiSaving}
                      onClick={() =>
                        saveAIConfigPayload(
                          { memoryRetentionDays: aiMemoryDaysInput },
                          `AI Memory Time saved (${aiMemoryDaysInput} day${aiMemoryDaysInput === 1 ? '' : 's'})`
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[1, 3, 7, 14, 30, 90].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setAiMemoryDaysInput(d)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums font-bold border cursor-pointer ${
                            aiMemoryDaysInput === d
                              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={aiMemoryLoading}
                        onClick={async () => {
                          try {
                            const r = await api.purgeExpiredAIMemory();
                            toast.success(`Purged ${r.removed} expired entry(s); ${r.remaining} retained`);
                            await loadAIMemory();
                          } catch (err: any) {
                            toast.error(err?.message || 'Failed to purge expired entries');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Purge Expired
                      </button>
                      <button
                        type="button"
                        disabled={aiMemoryLoading || aiMemoryTotalRetained === 0}
                        onClick={async () => {
                          try {
                            const r = await api.clearAIMemory();
                            toast.success(`Cleared ${r.cleared} memory entry(s)`);
                            await loadAIMemory();
                          } catch (err: any) {
                            toast.error(err?.message || 'Failed to clear AI Memory');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear All</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Add / Edit Provider Form */}
              {showAIProviderForm && (
                <form
                  onSubmit={handleSaveAIProviderForm}
                  className="glass rounded-2xl p-4 border border-violet-400/30 space-y-3 animate-tab-fade-in"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <Key className="w-3.5 h-3.5 text-violet-300" />
                      <span>{editingAIProviderId ? 'Edit AI Provider' : 'Add AI Provider Key'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAIProviderForm(false);
                        setEditingAIProviderId(null);
                      }}
                      aria-label="Close Add AI Provider Form"
                      className="app-close-btn p-1 rounded-lg border border-transparent text-zinc-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Label / Name
                      </label>
                      <input
                        type="text"
                        value={aiFormName}
                        onChange={(e) => setAiFormName(e.target.value)}
                        placeholder="e.g. Primary Gemini Key"
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Provider
                      </label>
                      <select
                        value={aiFormProvider}
                        onChange={(e) => {
                          const nextP = e.target.value as AIProviderType;
                          setAiFormProvider(nextP);
                          setAiFormModel(AI_MODEL_DEFAULTS[nextP]);
                          if (nextP === 'xkiro') {
                            setAiFormFallbackModels(DEFAULT_XKIRO_FALLBACK_PRESET.join(', '));
                          } else if (aiFormProvider === 'xkiro') {
                            setAiFormFallbackModels('');
                          }
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400"
                      >
                        <option value="xkiro">Xkiro AI (xkiro.com)</option>
                        <option value="gemini">Google Gemini</option>
                        <option value="openai">OpenAI</option>
                        <option value="openrouter">OpenRouter</option>
                        <option value="groq">Groq</option>
                        <option value="deepseek">DeepSeek</option>
                        <option value="custom">Custom OpenAI-Compatible</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Primary Model ID
                      </label>
                      <input
                        type="text"
                        value={aiFormModel}
                        onChange={(e) => setAiFormModel(e.target.value)}
                        placeholder={AI_MODEL_DEFAULTS[aiFormProvider]}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Priority Order (1 = First)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={aiFormPriority}
                        onChange={(e) => setAiFormPriority(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    <div className={aiFormProvider === 'custom' ? '' : 'sm:col-span-2'}>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        API Key
                      </label>
                      <input
                        type="password"
                        value={aiFormApiKey}
                        onChange={(e) => setAiFormApiKey(e.target.value)}
                        placeholder={
                          editingAIProviderId
                            ? 'Leave blank to keep existing API key'
                            : aiFormProvider === 'xkiro'
                            ? 'Paste your Xkiro AI API key'
                            : 'Paste provider API key'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>

                    {aiFormProvider === 'custom' && (
                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                          HTTPS Endpoint URL
                        </label>
                        <input
                          type="url"
                          value={aiFormBaseUrl}
                          onChange={(e) => setAiFormBaseUrl(e.target.value)}
                          placeholder="https://api.example.com/v1/chat/completions"
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                        />
                      </div>
                    )}

                    {aiFormProvider === 'xkiro' && (
                      <div className="sm:col-span-2 rounded-xl bg-zinc-950/70 border border-violet-400/20 p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-[11px] font-bold text-violet-200">
                            Xkiro Free Models (:free) — Click Primary or Toggle Fallback
                          </div>
                          <button
                            type="button"
                            onClick={handleFetchXkiroModels}
                            disabled={xkiroFetchingModels}
                            className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/30 text-[10px] font-bold text-violet-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${xkiroFetchingModels ? 'animate-spin' : ''}`} />
                            <span>Sync Xkiro Free Models</span>
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                          {xkiroFreeModels.slice(0, 20).map((mId) => {
                            const isPrimary = aiFormModel.trim() === mId;
                            const isFallback = aiFormFallbackModels
                              .split(/[\n,]+/)
                              .map((s) => s.trim())
                              .includes(mId);
                            return (
                              <div
                                key={mId}
                                className={`inline-flex items-center rounded-lg border text-[10px] font-mono overflow-hidden ${
                                  isPrimary
                                    ? 'bg-violet-500/25 border-violet-400 text-white'
                                    : isFallback
                                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setAiFormModel(mId)}
                                  title="Set as Primary Model"
                                  className="px-2 py-1 hover:bg-white/10 cursor-pointer"
                                >
                                  {isPrimary ? `★ ${mId}` : mId}
                                </button>
                                {!isPrimary && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFallbackModelChip(mId)}
                                    title={isFallback ? 'Remove from Fallback Models' : 'Add to Fallback Models'}
                                    className="px-1.5 py-1 border-l border-white/10 hover:bg-white/10 font-bold cursor-pointer"
                                  >
                                    {isFallback ? '✓' : '+'}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                        Fallback Models (comma or newline separated — auto failover before next key)
                      </label>
                      <input
                        type="text"
                        value={aiFormFallbackModels}
                        onChange={(e) => setAiFormFallbackModels(e.target.value)}
                        placeholder={
                          aiFormProvider === 'xkiro'
                            ? 'qwen/qwen3.8-max:free, qwen/qwen3.8-max-preview:free'
                            : 'Optional backup model IDs for this key'
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={aiFormConfirmImmediately}
                      onChange={(e) => setAiFormConfirmImmediately(e.target.checked)}
                      className="rounded border-zinc-700 bg-zinc-950 text-violet-500"
                    />
                    <span>Confirm and activate this key immediately for /ai responses</span>
                  </label>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAIProviderForm(false);
                        setEditingAIProviderId(null);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={aiSaving}
                      className="px-4 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {aiSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      <span>{editingAIProviderId ? 'Save Changes' : 'Save & Confirm'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Providers Toolbar */}
            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <div>
                <h3 className="text-xs font-bold text-white">
                  AI Providers &amp; Failover Order ({sortedProviders.length})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Confirmed &amp; enabled keys run in priority order with automatic failover.
                </p>
              </div>
              {(activeReadyCount > 0 || (aiConfigState.inheritedFromMain?.count || 0) > 0) && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleTestAIProvider()}
                    disabled={aiTestingId !== null}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {aiTestingId === 'all' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    <span>Test Failover</span>
                  </button>
                </div>
              )}
            </div>

            {/* Providers List */}
            {sortedProviders.length === 0 ? (
              <div className="glass rounded-2xl p-8 border border-white/10 text-center space-y-2">
                <Sparkles className="w-6 h-6 text-violet-300 mx-auto opacity-80" />
                <div className="text-xs font-bold text-white">No AI Keys Configured Yet</div>
                <div className="hidden text-[11px] text-zinc-400">
                  Add one or more AI keys and confirm them to enable /ai mode with automatic failover.
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedProviders.map((provider, idx) => {
                  const online =
                    isProviderOnline(provider) ||
                    (!hasExplicitOnline && idx === 0 && isProviderReady(provider) && !provider.lastError);
                  const hasErr = Boolean(provider.lastError);
                  const isPaused = provider.enabled === false;
                  return (
                  <div
                    key={provider.id}
                    className={`glass rounded-2xl p-3.5 border space-y-2.5 ${
                      online
                        ? 'border-emerald-400/40 bg-emerald-500/[0.04]'
                        : hasErr
                        ? 'border-rose-500/25'
                        : 'border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-white/80 text-[10px] font-mono font-bold">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-bold text-white truncate">{provider.name}</span>
                          {online ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              <span>Online</span>
                            </span>
                          ) : hasErr ? (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300 border border-rose-400/30 text-[10px] font-bold flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                              <span>Offline</span>
                            </span>
                          ) : isPaused ? (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-400 border border-zinc-700 text-[10px] font-bold">
                              Paused
                            </span>
                          ) : provider.confirmed ? (
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-300 border border-sky-400/25 text-[10px] font-bold">
                              Standby
                            </span>
                          ) : null}
                          <span className="px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-200 border border-violet-400/25 text-[10px] font-mono uppercase">
                            {provider.provider}
                          </span>
                          {provider.confirmed ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 text-[10px] font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Confirmed</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/25 text-[10px] font-bold">
                              Unconfirmed
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400 font-mono flex items-center gap-3 flex-wrap">
                          <span>Model: {provider.model}</span>
                          {Array.isArray(provider.fallbackModels) && provider.fallbackModels.length > 0 && (
                            <span className="text-emerald-300/90">
                              Fallbacks: {provider.fallbackModels.length}
                            </span>
                          )}
                          <span>Key: {provider.apiKeyMasked || (provider.hasKey ? '••••' : 'None')}</span>
                        </div>
                        {provider.lastError && (
                          <div className="text-[10px] text-rose-300 font-mono truncate">
                            Last error: {provider.lastError}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => handleMoveAIProvider(idx, -1)}
                          disabled={idx === 0 || aiSaving}
                          aria-label="Move priority up"
                          className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveAIProvider(idx, 1)}
                          disabled={idx === sortedProviders.length - 1 || aiSaving}
                          aria-label="Move priority down"
                          className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleTestAIProvider(provider.id)}
                          disabled={aiTestingId !== null || !provider.hasKey}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-400/25 text-sky-200 text-[11px] font-bold hover:bg-sky-500/25 cursor-pointer disabled:opacity-40 flex items-center gap-1"
                        >
                          {aiTestingId === provider.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>Test</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleConfirmToggleAIProvider(provider)}
                          disabled={aiSaving}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
                            provider.confirmed
                              ? 'bg-emerald-500/20 border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/30'
                              : 'bg-amber-500/20 border-amber-400/30 text-amber-200 hover:bg-amber-500/30'
                          }`}
                        >
                          {provider.confirmed ? 'Activated' : 'Confirm'}
                        </button>

                        <label className="relative inline-flex items-center cursor-pointer mx-1">
                          <input
                            type="checkbox"
                            checked={provider.enabled !== false}
                            disabled={aiSaving}
                            onChange={() => handleEnableToggleAIProvider(provider)}
                            className="sr-only peer"
                          />
                          <div className="w-8 h-4.5 bg-zinc-800 rounded-full peer peer-checked:after:translate-x-3.5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-emerald-500"></div>
                        </label>

                        <button
                          type="button"
                          onClick={() => handleStartEditAIProvider(provider)}
                          aria-label={`Edit ${provider.name}`}
                          className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteAIProvider(provider.id)}
                          disabled={aiSaving}
                          aria-label={`Delete ${provider.name}`}
                          className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : aiSubTab === 'prompt' ? (
          /* AI Instruction / AI Prompt Tab */
          <div className="space-y-4">
            {/* Multi-Rule Instructions / Extraction Manager */}
            <div className="glass rounded-2xl p-4 border border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-white">AI Instructions &amp; Extraction Rules ({aiInstructions.length})</h3>
                  <p className="text-[11px] text-zinc-400">
                    Add, edit, toggle, or delete multiple instructions prioritized strictly across /ai responses.
                  </p>
                </div>
              </div>

              {/* Add New Instruction Form */}
              <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-violet-300">Add New Instruction / Extraction</span>
                  <span className="text-[10px] font-mono text-zinc-500">{newRuleContent.length}/4000</span>
                </div>
                <input
                  type="text"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value.slice(0, 80))}
                  placeholder="Title (e.g. Filename-only link, Bengali replies, Tone)"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400"
                />
                <textarea
                  rows={3}
                  value={newRuleContent}
                  onChange={(e) => setNewRuleContent(e.target.value.slice(0, 4000))}
                  placeholder="Write exact instruction or extraction rule..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400 resize-y"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={aiSaving || !newRuleContent.trim()}
                    onClick={async () => {
                      const cleanContent = newRuleContent.trim();
                      if (!cleanContent) return;
                      const cleanTitle = newRuleTitle.trim() || `Instruction #${aiInstructions.length + 1}`;
                      const now = new Date().toISOString();
                      const newRule: AIInstructionRule = {
                        id: `rule_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                        title: cleanTitle,
                        content: cleanContent,
                        enabled: true,
                        createdAt: now,
                        updatedAt: now
                      };
                      const nextList = [...aiInstructions, newRule];
                      const saved = await saveAIConfigPayload({ instructions: nextList }, 'AI instruction added');
                      if (saved) {
                        setNewRuleTitle('');
                        setNewRuleContent('');
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {aiSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>Add Instruction</span>
                  </button>
                </div>
              </div>

              {/* Saved Instruction List */}
              {aiInstructions.length === 0 ? (
                <div className="p-4 rounded-xl bg-zinc-950/40 border border-dashed border-zinc-800 text-center text-xs text-zinc-500">
                  No custom instruction rules added yet. Add one above or use the general prompt below.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {aiInstructions.map((rule, index) => {
                    const isEditingThis = editingRuleId === rule.id;
                    return (
                      <div
                        key={rule.id}
                        className={`p-3 rounded-xl border transition-colors ${
                          rule.enabled !== false
                            ? 'bg-zinc-950/70 border-zinc-800'
                            : 'bg-zinc-950/30 border-zinc-800/50 opacity-70'
                        }`}
                      >
                        {isEditingThis ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editRuleTitle}
                              onChange={(e) => setEditRuleTitle(e.target.value.slice(0, 80))}
                              placeholder="Instruction Title"
                              className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-violet-400"
                            />
                            <textarea
                              rows={3}
                              value={editRuleContent}
                              onChange={(e) => setEditRuleContent(e.target.value.slice(0, 4000))}
                              className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-violet-400 resize-y"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingRuleId(null)}
                                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={aiSaving || !editRuleContent.trim()}
                                onClick={async () => {
                                  const nextList = aiInstructions.map((r) =>
                                    r.id === rule.id
                                      ? {
                                          ...r,
                                          title: editRuleTitle.trim() || r.title,
                                          content: editRuleContent.trim(),
                                          updatedAt: new Date().toISOString()
                                        }
                                      : r
                                  );
                                  const saved = await saveAIConfigPayload({ instructions: nextList }, 'Instruction updated');
                                  if (saved) {
                                    setEditingRuleId(null);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                              >
                                Save Changes
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono text-zinc-500">#{index + 1}</span>
                                  <span className="text-xs font-bold text-white truncate">{rule.title}</span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                      rule.enabled !== false
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-zinc-800 text-zinc-400'
                                    }`}
                                  >
                                    {rule.enabled !== false ? 'Active' : 'Off'}
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={aiSaving}
                                  onClick={() => {
                                    const nextList = aiInstructions.map((r) =>
                                      r.id === rule.id ? { ...r, enabled: r.enabled === false, updatedAt: new Date().toISOString() } : r
                                    );
                                    saveAIConfigPayload({ instructions: nextList });
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer border ${
                                    rule.enabled !== false
                                      ? 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white'
                                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                  }`}
                                >
                                  {rule.enabled !== false ? 'Disable' : 'Enable'}
                                </button>
                                <button
                                  type="button"
                                  disabled={aiSaving}
                                  aria-label={`Edit ${rule.title}`}
                                  onClick={() => {
                                    setEditingRuleId(rule.id);
                                    setEditRuleTitle(rule.title);
                                    setEditRuleContent(rule.content);
                                  }}
                                  className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={aiSaving}
                                  aria-label={`Delete ${rule.title}`}
                                  onClick={() => {
                                    const nextList = aiInstructions.filter((r) => r.id !== rule.id);
                                    if (editingRuleId === rule.id) setEditingRuleId(null);
                                    saveAIConfigPayload({ instructions: nextList }, 'Instruction removed');
                                  }}
                                  className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-xs text-zinc-300 whitespace-pre-wrap break-words leading-relaxed">
                              {rule.content}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* General System Prompt Card (also clearable/removable) */}
            <div className="glass rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold text-white">Base System Prompt (Optional)</h3>
                  <p className="text-[11px] text-zinc-400">
                    Additional base prompt combined with the active instructions above.
                  </p>
                </div>
                <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                  {aiPromptDraft.length}/8000
                </span>
              </div>

              <textarea
                rows={5}
                value={aiPromptDraft}
                onChange={(e) => setAiPromptDraft(e.target.value.slice(0, 8000))}
                placeholder="Write custom base instructions or notes for your AI assistant..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400 resize-y"
              />

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-zinc-400">
                  Supports multilingual conversations &amp; strict custom instruction priority.
                </span>
                <div className="flex items-center gap-2">
                  {aiPromptDraft.trim() && (
                    <button
                      type="button"
                      disabled={aiSaving}
                      onClick={() => {
                        setAiPromptDraft('');
                        saveAIConfigPayload({ systemPrompt: '' }, 'Base system prompt cleared');
                      }}
                      className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={aiSaving}
                    onClick={() =>
                      saveAIConfigPayload(
                        { systemPrompt: aiPromptDraft },
                        'Base system prompt saved'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {aiSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    <span>Save Prompt</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* AI Memory Tab */
          <div className="space-y-4">
            {/* Retained Activity Log Feed */}
            <div className="glass rounded-2xl p-4 border border-white/10 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-white">
                  Persistent Activity Log ({aiMemoryEntries.length} shown / {aiMemoryTotalRetained} retained)
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={aiMemorySearch}
                    onChange={(e) => setAiMemorySearch(e.target.value)}
                    placeholder="Search user, file, action..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-violet-400"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'All Events' },
                    { id: 'user_join', label: 'Joins & Starts' },
                    { id: 'file_activity', label: 'Files & Links' },
                    { id: 'ai_chat', label: 'AI Chats' },
                    { id: 'admin_login', label: 'Admin Logins' },
                    { id: 'admin_action', label: 'Admin Actions' }
                  ] as Array<{ id: AIMemoryCategory | 'all'; label: string }>
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setAiMemoryCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                      aiMemoryCategory === cat.id
                        ? 'bg-violet-500 text-white border-violet-400'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {aiMemoryLoading ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading persistent AI memory...</span>
                </div>
              ) : aiMemoryEntries.length === 0 ? (
                <div className="p-6 rounded-xl bg-zinc-950/40 border border-dashed border-zinc-800 text-center text-xs text-zinc-500">
                  No retained activity entries match this filter inside the last {aiConfigState.memoryRetentionDays || 7} day(s).
                </div>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                  {aiMemoryEntries.slice(0, aiMemoryVisibleCount).map((entry) => {
                    const badgeStyle =
                      entry.category === 'user_join'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25'
                        : entry.category === 'file_activity'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/25'
                        : entry.category === 'ai_chat'
                        ? 'bg-violet-500/15 text-violet-300 border-violet-500/25'
                        : entry.category === 'admin_login'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/25'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/25';
                    const catLabel =
                      entry.category === 'user_join'
                        ? 'Join/Start'
                        : entry.category === 'file_activity'
                        ? 'File/Link'
                        : entry.category === 'ai_chat'
                        ? 'AI Chat'
                        : entry.category === 'admin_login'
                        ? 'Admin Login'
                        : 'Admin Action';

                    return (
                      <div
                        key={entry.id}
                        className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800/80 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${badgeStyle}`}>
                              {catLabel}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-400">{entry.action}</span>
                          </div>
                          <span className="text-[10px] font-mono text-zinc-500">
                            {new Date(entry.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-200 break-words leading-relaxed">
                          {entry.summary}
                        </p>
                        {(entry.details || entry.itemName) && (
                          <div className="text-[10px] text-zinc-400 flex items-center gap-3 flex-wrap">
                            {entry.itemName && <span>Item: {entry.itemName}</span>}
                            {entry.details && <span>{entry.details}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {aiMemoryEntries.length > aiMemoryVisibleCount && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setAiMemoryVisibleCount((prev) => prev + 30)}
                        className="tap px-4 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white cursor-pointer"
                      >
                        Load More Events ({aiMemoryEntries.length - aiMemoryVisibleCount} left)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // SUB-VIEW: BOT SYSTEM DOCUMENTATION (/docs & /doc)
  // -------------------------------------------------------------
  if (subView === 'bot_docs') {
    const activeBotId = getActiveBotId();
    const botSuffix = activeBotId && activeBotId !== 'main' ? `?bot_id=${encodeURIComponent(activeBotId)}` : '';
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const docsPath = `/docs${botSuffix}`;
    const docPath = `/doc${botSuffix}`;
    const docsFullUrl = `${origin}${docsPath}`;
    const docFullUrl = `${origin}${docPath}`;
    const canEditDocs = currentUser.role === 'owner' || Boolean(currentUser.permissions?.settings_edit);

    const copyDocUrl = async (url: string, label: string) => {
      try {
        await navigator.clipboard.writeText(url);
        toast.success(`Copied ${label} link`);
      } catch {
        toast.error(`Unable to copy ${label} link`);
      }
    };

    return (
      <div className="space-y-4 pb-28 md:pb-8">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {renderSubViewBackButton('menu', 'Back to More')}
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white flex items-center gap-2 truncate">
                <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
                <span>System Docs (/docs &amp; /doc)</span>
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Live bot reference served in browsers &amp; synced into the AI Agent
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadBotDocs}
            disabled={botDocsLoading}
            className="glass tap px-3 py-1.5 rounded-xl text-xs font-semibold text-white/80 hover:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${botDocsLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Public Browser Routes Card */}
        <div className="glass rounded-2xl p-4 border border-white/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <h3 className="text-xs font-bold text-white">Public Documentation Routes</h3>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Open directly on your domain at <span className="font-mono text-sky-300">/docs</span> or{' '}
                <span className="font-mono text-sky-300">/doc</span>. Reads live settings, commands, broadcast rules, and custom notes for this bot only.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <a
                href={docsPath}
                target="_blank"
                rel="noopener noreferrer"
                className="tap px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open /docs</span>
              </a>
              <button
                type="button"
                onClick={() => copyDocUrl(docsFullUrl, '/docs')}
                className="tap px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy /docs</span>
              </button>
              <button
                type="button"
                onClick={() => copyDocUrl(docFullUrl, '/doc')}
                className="tap px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy /doc</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-white/10 truncate text-zinc-300">
              {docsFullUrl}
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-white/10 truncate text-zinc-300">
              {docFullUrl}
            </div>
          </div>
        </div>

        {/* Editable Custom Bot Rules & Notes */}
        <div className="glass rounded-2xl p-4 border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-xs font-bold text-white">Custom Bot Rules &amp; Documentation Notes</h3>
              <p className="text-[11px] text-zinc-400">
                Persisted in DATA_DIR for this bot. Automatically injected into the AI Agent&apos;s knowledge base and displayed on /docs &amp; /doc.
              </p>
            </div>
            {botDocsSnapshot?.customNotesUpdatedAt && (
              <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                Updated {new Date(botDocsSnapshot.customNotesUpdatedAt).toLocaleString()}
              </span>
            )}
          </div>

          <textarea
            value={botDocsDraft}
            onChange={(e) => setBotDocsDraft(e.target.value)}
            rows={5}
            disabled={!canEditDocs || botDocsSaving}
            placeholder="Write custom bot policies, panel download instructions, VIP rules, or support notes here (separate paragraphs with a blank line)..."
            className="w-full p-3 rounded-xl bg-zinc-950/80 border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400/60 leading-relaxed"
          />

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
              {botDocsDraft.length} / 12000 chars
            </span>
            <div className="flex items-center gap-2">
              {botDocsDraft.trim() && canEditDocs && (
                <button
                  type="button"
                  onClick={() => handleSaveBotDocs('')}
                  disabled={botDocsSaving}
                  className="tap px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Clear Notes
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSaveBotDocs()}
                disabled={!canEditDocs || botDocsSaving}
                className="tap px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {botDocsSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{botDocsSaving ? 'Saving...' : 'Save Notes to DATA_DIR'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Auto-Synced Documentation Preview */}
        {botDocsLoading && !botDocsSnapshot ? (
          <div className="glass rounded-2xl p-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading system documentation...</span>
          </div>
        ) : botDocsSnapshot ? (
          <div className="space-y-3">
            {botDocsSnapshot.sections.map((section) => (
              <div key={section.id} className="glass rounded-2xl p-4 border border-white/10 space-y-2.5">
                <div>
                  <h4 className="text-xs font-bold text-white">{section.title}</h4>
                  <p className="text-[11px] text-zinc-400">{section.summary}</p>
                </div>
                {section.commands && section.commands.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {section.commands.map((cmd) => (
                      <div
                        key={cmd.command}
                        className="p-2.5 rounded-xl bg-zinc-950/70 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sky-300">{cmd.command}</span>
                          <span className="text-zinc-500">{cmd.audience}</span>
                        </div>
                        <span className="text-zinc-300">{cmd.summary}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-1.5">
                  {section.rules.map((rule) => (
                    <div
                      key={rule.title}
                      className="p-2.5 rounded-xl bg-zinc-950/60 border border-white/10 space-y-0.5"
                    >
                      <div className="text-[11px] font-semibold text-white">{rule.title}</div>
                      <p className="text-[11px] text-zinc-300 leading-relaxed whitespace-pre-wrap">{rule.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return null;
};
