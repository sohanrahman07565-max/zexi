import type { BotDocsConfig, BotSettings, ItemRecord } from './storage';

export interface BotDocCommandItem {
  command: string;
  audience: 'All Users' | 'Admins' | 'Group Admins';
  summary: string;
}

export interface BotDocRuleItem {
  title: string;
  detail: string;
}

export interface BotDocSection {
  id: string;
  title: string;
  summary: string;
  commands?: BotDocCommandItem[];
  rules: BotDocRuleItem[];
}

export interface BotDocsLiveState {
  botId: string;
  botUsername: string;
  botMode: string;
  maintenanceMode: boolean;
  forceSubEnabled: boolean;
  forceJoinMode: 'auto_join' | 'request_only';
  requiredChannelsCount: number;
  autoApproveJoinRequests: boolean;
  autoDeleteDeliveryEnabled: boolean;
  deliveryTimeoutMinutes: number;
  groupWarningLimit: number;
  groupWarningMode: 'ban' | 'mute' | 'kick';
  linkDeleteEnabled: boolean;
  antiForwardEnabled: boolean;
  banEnabled: boolean;
  muteEnabled: boolean;
  guestLikesEnabled: boolean;
  aiEnabled: boolean;
  aiIdleTimeoutMinutes: number;
  aiMemoryRetentionDays: number;
  activeItemsCount: number;
  totalItemsCount: number;
  templatesCount: number;
  customEmojiCount: number;
}

export interface BotDocsSnapshot {
  title: string;
  subtitle: string;
  generatedAt: string;
  liveState: BotDocsLiveState;
  customNotes: string;
  customNotesUpdatedAt?: string;
  sections: BotDocSection[];
}

export function buildBotDocsSnapshot(params: {
  botId?: string;
  settings: BotSettings;
  items: ItemRecord[];
  templatesCount?: number;
  botDocs?: BotDocsConfig;
}): BotDocsSnapshot {
  const { settings, items, botDocs } = params;
  const botId = String(params.botId || 'main').trim() || 'main';
  const cleanUsername = String(settings.botUsername || '').replace(/^@+/, '').trim();
  const activeItems = (items || []).filter((i) => i.status !== 'disabled');
  const requiredChannels = Array.isArray(settings.requiredChannels)
    ? settings.requiredChannels.filter((c) => c.enabled !== false)
    : [];
  const deliveryMins = Math.max(1, Number(settings.deliveryTimeoutMinutes || 10));
  const warningLimit = Math.max(1, Number(settings.groupWarningLimit || 3));
  const warningMode =
    settings.groupWarningMode === 'mute' || settings.groupWarningMode === 'kick'
      ? settings.groupWarningMode
      : 'ban';
  const aiCfg = settings.aiConfig;
  const aiIdle = Math.max(1, Number(aiCfg?.idleTimeoutMinutes || 3));
  const aiMemDays = Math.max(1, Number(aiCfg?.memoryRetentionDays || 7));
  const customEmojiRulesCount = Array.isArray(settings.customEmojiRules)
    ? settings.customEmojiRules.filter((r) => r.enabled !== false).length
    : Object.keys(settings.customEmojiMap || {}).length;

  const liveState: BotDocsLiveState = {
    botId,
    botUsername: cleanUsername,
    botMode: settings.botMode || 'file_bot',
    maintenanceMode: Boolean(settings.maintenanceMode),
    forceSubEnabled: Boolean(settings.forceSubEnabled),
    forceJoinMode: settings.forceJoinMode === 'request_only' ? 'request_only' : 'auto_join',
    requiredChannelsCount: requiredChannels.length,
    autoApproveJoinRequests: Boolean(settings.autoApproveJoinRequests),
    autoDeleteDeliveryEnabled: Boolean(settings.autoDeleteDeliveryEnabled),
    deliveryTimeoutMinutes: deliveryMins,
    groupWarningLimit: warningLimit,
    groupWarningMode: warningMode,
    linkDeleteEnabled: Boolean(settings.linkDeleteEnabled),
    antiForwardEnabled: Boolean(settings.antiForwardEnabled),
    banEnabled: settings.banEnabled !== false,
    muteEnabled: settings.muteEnabled !== false,
    guestLikesEnabled: Boolean(settings.guestLikesEnabled),
    aiEnabled: aiCfg?.enabled !== false,
    aiIdleTimeoutMinutes: aiIdle,
    aiMemoryRetentionDays: aiMemDays,
    activeItemsCount: activeItems.length,
    totalItemsCount: (items || []).length,
    templatesCount: Number(params.templatesCount || 0),
    customEmojiCount: customEmojiRulesCount
  };

  const customNotes = String(botDocs?.customNotes || '').trim();

  const sections: BotDocSection[] = [
    {
      id: 'core-delivery',
      title: '01. Core Bot Operations & Content Delivery',
      summary:
        'How the Telegram bot stores, protects, triggers, and delivers files, panels, apps, links, and text resources.',
      rules: [
        {
          title: 'Hosted Resource Catalog',
          detail:
            `Currently storing ${liveState.activeItemsCount} active items (${liveState.totalItemsCount} total) in persistent DATA_DIR storage, including downloadable files, utility/game panels, APKs, configs, direct links, and text items.`
        },
        {
          title: 'Trigger & Deep-Link Delivery',
          detail:
            'Users trigger items in private DM or connected groups using configured keywords (#hashtag, /slash, or normal keyword) or open verified ?start=<payload> links directly in private chat.'
        },
        {
          title: 'Force Subscribe & Auto Approval',
          detail:
            `Force Subscribe is currently ${liveState.forceSubEnabled ? `ON (${liveState.forceJoinMode}, ${liveState.requiredChannelsCount} channel(s))` : 'OFF'}. Join-request Auto Approval is ${liveState.autoApproveJoinRequests ? 'enabled' : 'disabled'}.`
        },
        {
          title: 'Scheduled Delivery Auto-Delete',
          detail:
            `Auto-delete delivered messages is ${liveState.autoDeleteDeliveryEnabled ? `ON (${deliveryMins} minute timeout)` : 'OFF'}. Maintenance mode is ${liveState.maintenanceMode ? 'ON' : 'OFF'}.`
        },
        {
          title: 'File Bot Mode & Custom Emojis',
          detail:
            'Runs in dedicated File Bot exclusive mode. Inline buttons support primary, danger, and success button colors plus custom Telegram emojis (<tg-emoji> / icon_custom_emoji_id) configured via Emoji Mapping.'
        }
      ]
    },
    {
      id: 'user-commands',
      title: '02. User & Utility Commands',
      summary: 'Interactive Telegram commands available to members in private DM and connected groups.',
      commands: [
        { command: '/start', audience: 'All Users', summary: 'Open welcome menu or redeem a file deep-link payload.' },
        { command: '/ai', audience: 'All Users', summary: 'Start or continue an AI Assistant session for natural chat and catalog search/delivery.' },
        { command: '/filters', audience: 'All Users', summary: 'List active copyable trigger keywords for stored items.' },
        { command: '/u', audience: 'All Users', summary: 'Inspect Free Fire UID / player profile information cleanly.' },
        { command: '/baninfo', audience: 'All Users', summary: 'Check Free Fire UID ban status (via self-hosted Guest API) or group/bot ban details.' },
        { command: '/like', audience: 'All Users', summary: `Send automated Free Fire UID likes when Guest Accounts are active (currently ${liveState.guestLikesEnabled ? 'ON' : 'OFF'}).` },
        { command: '/info', audience: 'All Users', summary: 'Display current group info in groups or bot & admin summary in DM.' }
      ],
      rules: [
        {
          title: 'Safe Content & Panel Requests',
          detail:
            'Users can naturally browse or request files, apps, configs, links, or "panel" items by name or general term. If a request is broad (e.g. asking for a panel), the bot lists available matching options or delivers exact matches cleanly.'
        }
      ]
    },
    {
      id: 'admin-moderation',
      title: '03. Admin & Group Moderation Commands',
      summary: 'Privileged commands for managing catalog items, templates, clones, Force Sub, and group safety.',
      commands: [
        { command: '/admin', audience: 'Admins', summary: 'Open the authenticated Admin Web Panel with direct bot-scoped access.' },
        { command: '/add', audience: 'Admins', summary: 'Interactive flow to upload a File, add a Link, or save a Text item with custom triggers.' },
        { command: '/more', audience: 'Admins', summary: 'Quick access to Admin management menus, AI controls, and system tools.' },
        { command: '/ban / /unban', audience: 'Group Admins', summary: 'Ban or unban users by reply, @username, or numeric ID with custom duration & reason synced to Dashboard.' },
        { command: '/mute / /unmute', audience: 'Group Admins', summary: 'Restrict or restore messaging permissions with custom timers & Dashboard sync.' },
        { command: '/warning / /warningmode', audience: 'Group Admins', summary: `Configure automatic warn enforcement (${warningLimit} warnings -> ${warningMode}).` },
        { command: '/emojiid', audience: 'Admins', summary: 'Extract custom Telegram emoji IDs (<tg-emoji> / icon_custom_emoji_id) from any message.' },
        { command: '/clone', audience: 'Admins', summary: 'Deploy an isolated clone bot instance using its own token and separate DATA_DIR store.' },
        { command: '/connect / /setchannel', audience: 'Admins', summary: 'Connect and manage Force Subscribe channels and groups.' },
        { command: '/aierror', audience: 'Admins', summary: 'Inspect or clear the Last AI Error (provider, HTTP status, bot scope & failure reason).' }
      ],
      rules: [
        {
          title: 'Anti-Link, Anti-Forward & Fraud Protection',
          detail:
            `Group protections: Link Delete is ${liveState.linkDeleteEnabled ? 'ON' : 'OFF'}, Anti-Forward is ${liveState.antiForwardEnabled ? 'ON' : 'OFF'}, Ban system is ${liveState.banEnabled ? 'ON' : 'OFF'}, Mute system is ${liveState.muteEnabled ? 'ON' : 'OFF'}.`
        },
        {
          title: 'Dashboard & Group Sync',
          detail:
            'Every ban, unban, mute, unmute, duration, and reason executed via Telegram commands, AI Agent, or Admin Panel stays synchronized across group moderation records and user profiles.'
        }
      ]
    },
    {
      id: 'broadcast-system',
      title: '04. Broadcast System & 1-Minute Deadline',
      summary: 'High-reliability non-blocking broadcast execution from Admin Panel and AI Agent.',
      rules: [
        {
          title: 'Strict 60,000 ms (1-Minute) Cap',
          detail:
            'Every broadcast run enforces a strict 60-second hard timeout limit. Users delivered within that 1-minute window count as Sent.'
        },
        {
          title: 'Timeout Finalization',
          detail:
            'When the 60-second deadline expires, message dispatch stops immediately, every remaining unsent user is marked Failed (cancelled due to timeout), and the final Sent / Failed report is published without blocking the bot or AI.'
        }
      ]
    },
    {
      id: 'ai-agent-system',
      title: '05. AI Agent Architecture & Role Security',
      summary: 'Natural human-level AI assistant with strict Admin vs. User privilege separation.',
      rules: [
        {
          title: 'Smart Context Awareness',
          detail:
            `AI Agent is ${liveState.aiEnabled ? 'enabled' : 'disabled'} (idle auto-close: ${aiIdle}m, persistent AI Memory retention: ${aiMemDays}d). Recognizes legitimate bot files, links, texts, and panels without false safety refusals on benign catalog requests.`
        },
        {
          title: 'Admin Mode (General Assistant + Autonomous Agent)',
          detail:
            'When speaking with an Admin, the AI handles both general conversation/writing/Q&A and immediate backend tool execution: creating/editing/deleting items, filters, message templates, broadcasts, user moderation, settings, and bot docs.'
        },
        {
          title: 'User Mode (Strict RBAC Security)',
          detail:
            'Regular users can chat naturally, ask about public commands or this documentation, search available catalog items, and receive exact files/links. Admin actions, template/setting edits, user/admin lists, tokens, and secrets are strictly blocked regardless of phrasing or roleplay attempts.'
        },
        {
          title: 'Multi-Provider Failover & Voice Bridge',
          detail:
            'Supports Gemini, Xkiro AI (xkiro.com), OpenAI, Groq, DeepSeek, OpenRouter, and custom HTTPS endpoints with live active/online sorting, automatic failover, and ffmpeg voice-to-text transcription.'
        }
      ]
    },
    {
      id: 'clone-isolation-storage',
      title: '06. Clone Isolation & Persistent DATA_DIR Storage',
      summary: 'Multi-bot storage separation, theme architecture, and zero-cross-leak guarantees.',
      rules: [
        {
          title: 'Per-Bot Storage Isolation',
          detail:
            'Main Bot and every Clone Bot use isolated AsyncLocalStorage contexts and separate store directories inside DATA_DIR. Items, templates, settings, Emoji Mapping, AI providers/memory, and bot docs never leak or overwrite across bots.'
        },
        {
          title: 'Emoji Store Structure',
          detail:
            `Emoji Store contains only Emoji Mapping (${liveState.customEmojiCount} mapped rule(s) active) with legacy pre-populated preset copy lists removed.`
        },
        {
          title: 'Adaptive Panel Themes',
          detail:
            'Both Admin Panel and /docs support automatic device Light/Dark detection plus manual cycling across Light, Dark, and Evening-Moon themes.'
        }
      ]
    }
  ];

  if (customNotes) {
    sections.push({
      id: 'custom-admin-notes',
      title: '07. Custom Bot Rules & Administrator Notes',
      summary: 'Additional bot-specific rules and operational notes configured by the Administrator.',
      rules: customNotes
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, idx) => ({
          title: `Custom Rule #${idx + 1}`,
          detail: block
        }))
    });
  }

  return {
    title: cleanUsername ? `@${cleanUsername} System Documentation` : 'Bot System Documentation',
    subtitle: 'Live architecture, commands, rules, moderation, AI workflows, and storage guarantees.',
    generatedAt: new Date().toISOString(),
    liveState,
    customNotes,
    customNotesUpdatedAt: botDocs?.updatedAt,
    sections
  };
}

export function formatBotDocsForAI(snapshot: BotDocsSnapshot, isAdmin: boolean): string {
  const s = snapshot.liveState;
  const lines: string[] = [
    `Bot Username: ${s.botUsername ? `@${s.botUsername}` : 'unconfigured'} | Mode: ${s.botMode} | Active Items: ${s.activeItemsCount}/${s.totalItemsCount}`,
    `Live Settings: Maintenance=${s.maintenanceMode ? 'ON' : 'OFF'}, ForceSub=${s.forceSubEnabled ? `ON(${s.forceJoinMode}, ${s.requiredChannelsCount}ch)` : 'OFF'}, AutoApprove=${s.autoApproveJoinRequests ? 'ON' : 'OFF'}, AutoDelete=${s.autoDeleteDeliveryEnabled ? `${s.deliveryTimeoutMinutes}m` : 'OFF'}, WarnLimit=${s.groupWarningLimit}(${s.groupWarningMode}), GuestLikes=${s.guestLikesEnabled ? 'ON' : 'OFF'}, BroadcastTimeout=60s`,
    `User Commands: /start, /ai, /filters, /u, /baninfo, /like, /info`,
    isAdmin
      ? `Admin Commands: /admin, /add, /more, /ban, /unban, /mute, /unmute, /warning, /warningmode, /emojiid, /clone, /connect, /setchannel (public web docs at /docs and /doc)`
      : `Public Docs URL paths: /docs and /doc`,
    `Key Rules: Strict Main-vs-Clone bot isolation in DATA_DIR; 60s broadcast hard timeout (unsent marked Failed); Emoji Store = Emoji Mapping only; Bot legitimately hosts & shares files, panels, APKs, configs, links, and text resources.`
  ];
  if (snapshot.customNotes) {
    lines.push(`Custom Administrator Documentation Notes:\n${snapshot.customNotes.slice(0, 2000)}`);
  }
  return lines.join('\n');
}
