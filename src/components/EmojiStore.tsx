import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search, Check, Sparkles, X, ChevronRight, Loader2,
  Trash2, Plus, Pencil, Code2
} from 'lucide-react';
import { api, CustomEmojiRule, CustomEmojiSlotDef } from '../lib/api';
import { toast } from '../lib/toast';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

interface EmojiStoreProps {
  onBack: () => void;
}

function stripVs(emoji: string): string {
  return String(emoji || '').replace(/\uFE0F/g, '').trim();
}

function isValidTargetEmojiClient(value: string): boolean {
  const trimmed = String(value || '').trim();
  if (!trimmed || trimmed.length > 32) return false;
  if (/[<>{}\r\n\s]/.test(trimmed)) return false;
  if (/^[\x00-\x7F]+$/.test(trimmed)) return false;
  return true;
}

function parseTgEmojiSnippet(raw: string): { emoji?: string; customEmojiId?: string } | null {
  const match = String(raw || '').trim().match(/^<tg-emoji\b[^>]*emoji-id=["'](\d{5,30})["'][^>]*>([\s\S]*?)<\/tg-emoji>$/i);
  if (!match) return null;
  return {
    customEmojiId: match[1],
    emoji: match[2].trim() || undefined
  };
}

const RULE_PAGE_SIZE = 30;

export const EmojiStore: React.FC<EmojiStoreProps> = ({ onBack }) => {
  // Dynamic Custom Emoji Rules state
  const [customSlots, setCustomSlots] = useState<CustomEmojiSlotDef[]>([]);
  const [rules, setRules] = useState<CustomEmojiRule[]>([]);
  const [loadingCustomEmojis, setLoadingCustomEmojis] = useState<boolean>(false);
  const [savingCustomEmojis, setSavingCustomEmojis] = useState<boolean>(false);

  // Add / Replace mapping form
  const [newEmoji, setNewEmoji] = useState<string>('');
  const [newCustomEmojiId, setNewCustomEmojiId] = useState<string>('');
  const [newLabel, setNewLabel] = useState<string>('');

  // List search & status filter
  const [ruleSearch, setRuleSearch] = useState<string>('');
  const debouncedRuleSearch = useDebouncedValue(ruleSearch, 150);
  const [ruleFilter, setRuleFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [ruleVisibleCount, setRuleVisibleCount] = useState<number>(RULE_PAGE_SIZE);

  // Inline edit state
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editEmoji, setEditEmoji] = useState<string>('');
  const [editCustomEmojiId, setEditCustomEmojiId] = useState<string>('');
  const [editLabel, setEditLabel] = useState<string>('');
  const [copiedRuleId, setCopiedRuleId] = useState<string | null>(null);

  const mapperTopRef = useRef<HTMLDivElement | null>(null);
  const emojiInputRef = useRef<HTMLInputElement | null>(null);
  const idInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRuleVisibleCount(RULE_PAGE_SIZE);
  }, [ruleFilter, debouncedRuleSearch]);

  useEffect(() => {
    let active = true;
    const loadCustom = async () => {
      setLoadingCustomEmojis(true);
      try {
        const res = await api.getCustomEmojis();
        if (!active) return;
        setCustomSlots(Array.isArray(res.slots) ? res.slots : []);
        setRules(Array.isArray(res.rules) ? res.rules : []);
      } catch (err: any) {
        if (active) {
          toast.error(err?.message || 'Failed to load custom emoji rules');
        }
      } finally {
        if (active) setLoadingCustomEmojis(false);
      }
    };
    loadCustom();
    return () => {
      active = false;
    };
  }, []);

  const persistRules = async (nextRules: CustomEmojiRule[], successMessage?: string): Promise<boolean> => {
    setSavingCustomEmojis(true);
    try {
      const res = await api.saveCustomEmojis(nextRules);
      setRules(Array.isArray(res.rules) ? res.rules : nextRules);
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save emoji mappings');
      return false;
    } finally {
      setSavingCustomEmojis(false);
    }
  };

  const existingMatchForNewEmoji = useMemo(() => {
    const norm = stripVs(newEmoji);
    if (!norm) return undefined;
    return rules.find((r) => stripVs(r.emoji) === norm);
  }, [newEmoji, rules]);

  const unmappedSuggestions = useMemo(() => {
    const mappedNorms = new Set(rules.map((r) => stripVs(r.emoji)));
    return customSlots.filter((slot) => !mappedNorms.has(stripVs(slot.fallback)));
  }, [customSlots, rules]);

  const activeCount = useMemo(() => rules.filter((r) => r.enabled).length, [rules]);
  const pausedCount = rules.length - activeCount;

  const filteredRules = useMemo(() => {
    const q = debouncedRuleSearch.trim().toLowerCase();
    return rules.filter((rule) => {
      if (ruleFilter === 'active' && !rule.enabled) return false;
      if (ruleFilter === 'paused' && rule.enabled) return false;
      if (!q) return true;
      return (
        rule.emoji.includes(q) ||
        rule.customEmojiId.toLowerCase().includes(q) ||
        (rule.label || '').toLowerCase().includes(q) ||
        (rule.slotKey || '').toLowerCase().includes(q)
      );
    });
  }, [rules, debouncedRuleSearch, ruleFilter]);

  const visibleRules = useMemo(() => filteredRules.slice(0, ruleVisibleCount), [filteredRules, ruleVisibleCount]);
  const remainingRules = Math.max(0, filteredRules.length - visibleRules.length);

  const handleEmojiFieldChange = (raw: string) => {
    const parsed = parseTgEmojiSnippet(raw);
    if (parsed) {
      if (parsed.emoji) setNewEmoji(parsed.emoji);
      if (parsed.customEmojiId) setNewCustomEmojiId(parsed.customEmojiId);
      return;
    }
    setNewEmoji(raw);
  };

  const handleCustomIdFieldChange = (raw: string) => {
    const parsed = parseTgEmojiSnippet(raw);
    if (parsed) {
      if (parsed.emoji && !newEmoji.trim()) setNewEmoji(parsed.emoji);
      if (parsed.customEmojiId) setNewCustomEmojiId(parsed.customEmojiId);
      return;
    }
    setNewCustomEmojiId(raw.replace(/[^\d]/g, ''));
  };

  const handleAddOrReplaceRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmoji = newEmoji.trim();
    const customId = newCustomEmojiId.trim();
    const label = newLabel.trim();

    if (!isValidTargetEmojiClient(targetEmoji)) {
      toast.error('Enter a valid target emoji (e.g. ⚡, 🔥, 🛡️)');
      emojiInputRef.current?.focus();
      return;
    }
    if (!/^\d{5,30}$/.test(customId)) {
      toast.error('Custom Emoji ID must be 5–30 digits');
      idInputRef.current?.focus();
      return;
    }

    const norm = stripVs(targetEmoji);
    const matchedSlot = customSlots.find((s) => stripVs(s.fallback) === norm);
    const now = new Date().toISOString();
    const existingIdx = rules.findIndex((r) => stripVs(r.emoji) === norm);

    let nextRules: CustomEmojiRule[];
    if (existingIdx >= 0) {
      nextRules = rules.map((r, idx) =>
        idx === existingIdx
          ? {
              ...r,
              emoji: targetEmoji,
              customEmojiId: customId,
              enabled: true,
              label: label || r.label || matchedSlot?.label,
              updatedAt: now
            }
          : r
      );
    } else {
      const created: CustomEmojiRule = {
        id: `em_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        emoji: targetEmoji,
        customEmojiId: customId,
        enabled: true,
        ...(label || matchedSlot?.label ? { label: label || matchedSlot?.label } : {}),
        ...(matchedSlot?.key ? { slotKey: matchedSlot.key } : {}),
        updatedAt: now
      };
      nextRules = [created, ...rules];
    }

    const ok = await persistRules(
      nextRules,
      existingIdx >= 0 ? `Updated mapping for ${targetEmoji}` : `Mapped ${targetEmoji} → Custom Emoji`
    );
    if (ok) {
      setNewEmoji('');
      setNewCustomEmojiId('');
      setNewLabel('');
    }
  };

  const handleToggleRule = async (ruleId: string) => {
    const nextRules = rules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled, updatedAt: new Date().toISOString() } : r
    );
    const target = nextRules.find((r) => r.id === ruleId);
    await persistRules(nextRules, target?.enabled ? `Enabled ${target.emoji}` : `Paused ${target?.emoji || ''}`);
  };

  const handleDeleteRule = async (rule: CustomEmojiRule) => {
    const nextRules = rules.filter((r) => r.id !== rule.id);
    if (editingRuleId === rule.id) setEditingRuleId(null);
    await persistRules(nextRules, `Removed mapping for ${rule.emoji}`);
  };

  const startEditRule = (rule: CustomEmojiRule) => {
    setEditingRuleId(rule.id);
    setEditEmoji(rule.emoji);
    setEditCustomEmojiId(rule.customEmojiId);
    setEditLabel(rule.label || '');
  };

  const handleSaveEditRule = async (ruleId: string) => {
    const targetEmoji = editEmoji.trim();
    const customId = editCustomEmojiId.trim();
    const label = editLabel.trim();

    if (!isValidTargetEmojiClient(targetEmoji)) {
      toast.error('Enter a valid target emoji');
      return;
    }
    if (!/^\d{5,30}$/.test(customId)) {
      toast.error('Custom Emoji ID must be 5–30 digits');
      return;
    }

    const norm = stripVs(targetEmoji);
    const matchedSlot = customSlots.find((s) => stripVs(s.fallback) === norm);
    const now = new Date().toISOString();

    const withoutCollision = rules.filter((r) => r.id === ruleId || stripVs(r.emoji) !== norm);
    const nextRules = withoutCollision.map((r) =>
      r.id === ruleId
        ? {
            id: r.id,
            emoji: targetEmoji,
            customEmojiId: customId,
            enabled: r.enabled,
            ...(label || matchedSlot?.label ? { label: label || matchedSlot?.label } : {}),
            ...(matchedSlot?.key ? { slotKey: matchedSlot.key } : {}),
            updatedAt: now
          }
        : r
    );

    const ok = await persistRules(nextRules, `Saved mapping for ${targetEmoji}`);
    if (ok) {
      setEditingRuleId(null);
    }
  };

  const handleCopySnippet = (rule: CustomEmojiRule) => {
    const snippet = `<tg-emoji emoji-id="${rule.customEmojiId}">${rule.emoji}</tg-emoji>`;
    navigator.clipboard.writeText(snippet);
    setCopiedRuleId(rule.id);
    setTimeout(() => {
      setCopiedRuleId((curr) => (curr === rule.id ? null : curr));
    }, 1800);
  };

  const prefillMapper = (emoji: string, suggestedLabel?: string) => {
    setNewEmoji(emoji);
    const existing = rules.find((r) => stripVs(r.emoji) === stripVs(emoji));
    if (existing) {
      setNewCustomEmojiId(existing.customEmojiId);
      setNewLabel(existing.label || suggestedLabel || '');
    } else {
      const slot = customSlots.find((s) => stripVs(s.fallback) === stripVs(emoji));
      setNewLabel(suggestedLabel || slot?.label || '');
    }
    mapperTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => idInputRef.current?.focus(), 180);
  };

  return (
    <div className="space-y-4 pb-28 md:pb-8">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-800">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to More"
            className="glass tap p-2 rounded-xl text-white/80 hover:text-white shrink-0"
          >
            <ChevronRight className="w-4 h-4 rotate-180" />
          </button>
          <span className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
            <Sparkles className="w-4 h-4 text-pink-400 shrink-0" />
            <span className="truncate">Emoji Store</span>
          </span>
        </div>
        <span className="text-xs font-mono tabular-nums text-zinc-400 shrink-0">
          {rules.length} mapped
        </span>
      </div>

      {/* Emoji Mapping (Dynamic Custom Emoji Replacements) */}
      <div ref={mapperTopRef} className="glass-panel rounded-2xl border border-indigo-500/25 overflow-hidden">
        <div className="w-full px-4 py-3.5 flex items-center justify-between gap-3 bg-zinc-900/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                Emoji Mapping (&lt;tg-emoji&gt;)
              </div>
              <div className="text-[11px] text-zinc-400 truncate font-mono tabular-nums">
                {activeCount} active · {pausedCount} paused · Auto-applied to bot HTML messages &amp; buttons
              </div>
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-zinc-800 space-y-4 bg-zinc-950/60">
          {/* Add / Replace Mapping Form */}
          <form onSubmit={handleAddOrReplaceRule} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-[88px_1fr_1fr_auto] gap-2">
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">Target Emoji</label>
                <input
                  ref={emojiInputRef}
                  type="text"
                  value={newEmoji}
                  onChange={(e) => handleEmojiFieldChange(e.target.value)}
                  placeholder="⚡"
                  className="w-full h-9 px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-center text-base text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">Custom Emoji ID</label>
                <input
                  ref={idInputRef}
                  type="text"
                  inputMode="numeric"
                  value={newCustomEmojiId}
                  onChange={(e) => handleCustomIdFieldChange(e.target.value)}
                  placeholder="5368324170671202286"
                  className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono tabular-nums text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-zinc-400 mb-1">Label (Optional)</label>
                <input
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. API Bolt"
                  maxLength={64}
                  className="w-full h-9 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-indigo-400"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingCustomEmojis}
                  className="w-full sm:w-auto h-9 px-4 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {savingCustomEmojis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>{existingMatchForNewEmoji ? 'Replace Mapping' : 'Add Mapping'}</span>
                </button>
              </div>
            </div>

            {/* Quick Suggestions */}
            {unmappedSuggestions.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                <span className="text-[10px] text-zinc-500 mr-0.5">Quick pick:</span>
                {unmappedSuggestions.slice(0, 14).map((slot) => (
                  <button
                    key={slot.key}
                    type="button"
                    onClick={() => prefillMapper(slot.fallback, slot.label)}
                    title={`Fill ${slot.fallback} (${slot.label})`}
                    className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-indigo-500/60 hover:bg-zinc-800/80 text-xs text-zinc-300 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>{slot.fallback}</span>
                    <span className="text-[10px] text-zinc-400 hidden sm:inline">{slot.label.split('/')[0].trim()}</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Saved Mappings Toolbar & List */}
          {loadingCustomEmojis ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
              <span>Loading emoji mappings...</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {rules.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={ruleSearch}
                      onChange={(e) => setRuleSearch(e.target.value)}
                      placeholder="Filter mappings by emoji, label, or ID..."
                      className="w-full h-8 bg-zinc-900 border border-zinc-800 rounded-xl pl-8 pr-8 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-400"
                    />
                    {ruleSearch && (
                      <button
                        type="button"
                        onClick={() => setRuleSearch('')}
                        aria-label="Clear filter"
                        className="app-close-btn absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md border border-transparent text-zinc-400 hover:text-white cursor-pointer flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-xl p-0.5 text-[11px]">
                    {(['all', 'active', 'paused'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setRuleFilter(tab)}
                        className={`px-2.5 py-1 rounded-lg capitalize font-medium cursor-pointer transition-colors ${
                          ruleFilter === tab
                            ? 'bg-indigo-500 text-white font-semibold'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {rules.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-4 py-6 text-center space-y-1">
                  <div className="text-xs font-semibold text-zinc-200">No emoji mappings configured yet</div>
                  <div className="text-[11px] text-zinc-400">
                    Add any emoji and its Telegram custom_emoji_id above (use /emojiid in Telegram to grab IDs).
                  </div>
                </div>
              ) : filteredRules.length === 0 ? (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 px-4 py-5 text-center text-xs text-zinc-400">
                  No mappings match the current filter.
                </div>
              ) : (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 divide-y divide-zinc-800/80 max-h-96 overflow-y-auto">
                  {visibleRules.map((rule) => {
                    const isEditing = editingRuleId === rule.id;
                    if (isEditing) {
                      return (
                        <div key={rule.id} className="p-3 bg-zinc-900/95 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-[72px_1fr_1fr] gap-2">
                            <input
                              type="text"
                              value={editEmoji}
                              onChange={(e) => setEditEmoji(e.target.value)}
                              placeholder="⚡"
                              className="h-8 px-2 rounded-lg bg-zinc-950 border border-zinc-700 text-center text-base text-white focus:outline-none focus:border-indigo-400"
                            />
                            <input
                              type="text"
                              inputMode="numeric"
                              value={editCustomEmojiId}
                              onChange={(e) => setEditCustomEmojiId(e.target.value.replace(/[^\d]/g, ''))}
                              placeholder="Custom Emoji ID"
                              className="h-8 px-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-indigo-400"
                            />
                            <input
                              type="text"
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              placeholder="Label (optional)"
                              maxLength={64}
                              className="h-8 px-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-indigo-400"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingRuleId(null)}
                              className="px-3 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingCustomEmojis}
                              onClick={() => handleSaveEditRule(rule.id)}
                              className="px-3 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={rule.id}
                        className={`px-3 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 ${
                          rule.enabled ? '' : 'opacity-65'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="text-xl w-8 text-center shrink-0">{rule.emoji}</span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs text-white font-medium truncate">
                              <span className="truncate">{rule.label || `Emoji ${rule.emoji}`}</span>
                              <span className={`text-[11px] font-normal shrink-0 ${rule.enabled ? 'text-emerald-400' : 'text-zinc-500'}`}>
                                · {rule.enabled ? 'Active' : 'Paused'}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-zinc-400 truncate">
                              ID {rule.customEmojiId}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={rule.enabled}
                            aria-label={rule.enabled ? `Pause ${rule.emoji}` : `Enable ${rule.emoji}`}
                            disabled={savingCustomEmojis}
                            onClick={() => handleToggleRule(rule.id)}
                            className={`w-9 h-5 rounded-full transition-colors p-0.5 cursor-pointer disabled:opacity-50 ${
                              rule.enabled ? 'bg-emerald-500' : 'bg-zinc-700'
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                                rule.enabled ? 'translate-x-4' : 'translate-x-0'
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCopySnippet(rule)}
                            title="Copy <tg-emoji> HTML tag"
                            aria-label="Copy <tg-emoji> HTML tag"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                          >
                            {copiedRuleId === rule.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Code2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => startEditRule(rule)}
                            title="Edit mapping"
                            aria-label="Edit mapping"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={savingCustomEmojis}
                            onClick={() => handleDeleteRule(rule)}
                            title="Delete mapping"
                            aria-label="Delete mapping"
                            className="app-danger-icon-btn p-1.5 rounded-lg border border-transparent text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {remainingRules > 0 && (
                    <div className="p-2.5 flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => setRuleVisibleCount((prev) => prev + RULE_PAGE_SIZE)}
                        className="tap px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Load More Mappings ({remainingRules} left)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
