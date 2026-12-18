import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Monitor, Moon, RotateCcw, Save, Sun, Trash2 } from 'lucide-react';
import { Language, ThemeMode } from '../types';
import { TranslationDict } from '../i18n/translations';
import {
  getStoredGeminiApiKey,
  removeStoredGeminiApiKey,
  setStoredGeminiApiKey,
} from '../utils/geminiClient';
import { PageUndoButton } from './PageUndoButton';

interface SettingsViewProps {
  t: TranslationDict;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  jpgQuality: number;
  onChangeJpgQuality: (q: number) => void;
  onResetDefaults: () => void;
  onApiKeyChange?: () => void;
  onRegisterUndo?: (fn: (() => boolean) | null) => void;
}

interface SettingsSnapshot {
  lang: Language;
  themeMode: ThemeMode;
  jpgQuality: number;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  t,
  lang,
  onChangeLang,
  themeMode,
  onChangeThemeMode,
  jpgQuality,
  onChangeJpgQuality,
  onResetDefaults,
  onApiKeyChange,
  onRegisterUndo,
}) => {
  const qualityPct = Math.round(jpgQuality * 100);
  const [apiKeyInput, setApiKeyInput] = useState<string>(() => getStoredGeminiApiKey());
  const [hasSavedKey, setHasSavedKey] = useState<boolean>(() => getStoredGeminiApiKey().length > 0);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [undoStack, setUndoStack] = useState<SettingsSnapshot[]>([]);
  const lastQualityHistoryTimeRef = useRef<number>(0);

  const pushHistory = useCallback(
    (debounce = false) => {
      const now = Date.now();
      if (debounce && now - lastQualityHistoryTimeRef.current < 400) {
        return;
      }
      lastQualityHistoryTimeRef.current = now;
      setUndoStack((prev) => [
        ...prev.slice(-29),
        { lang, themeMode, jpgQuality },
      ]);
    },
    [lang, themeMode, jpgQuality]
  );

  const handleUndo = useCallback((): boolean => {
    if (undoStack.length === 0) return false;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    onChangeLang(prevSnapshot.lang);
    onChangeThemeMode(prevSnapshot.themeMode);
    onChangeJpgQuality(prevSnapshot.jpgQuality);
    return true;
  }, [undoStack, onChangeLang, onChangeThemeMode, onChangeJpgQuality]);

  const undoRef = useRef<() => boolean>(handleUndo);
  undoRef.current = handleUndo;

  useEffect(() => {
    onRegisterUndo?.(() => undoRef.current());
    return () => onRegisterUndo?.(null);
  }, [onRegisterUndo]);

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setStoredGeminiApiKey(trimmed);
    setApiKeyInput(trimmed);
    setHasSavedKey(true);
    onApiKeyChange?.();
  };

  const handleRemoveApiKey = () => {
    removeStoredGeminiApiKey();
    setApiKeyInput('');
    setHasSavedKey(false);
    setShowKey(false);
    onApiKeyChange?.();
  };

  const themeOptions: { value: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { value: 'dark', label: t.settings.themeDark, icon: <Moon className="w-4 h-4" /> },
    { value: 'light', label: t.settings.themeLight, icon: <Sun className="w-4 h-4" /> },
    { value: 'system', label: t.settings.themeSystem, icon: <Monitor className="w-4 h-4" /> },
  ];

  return (
    <div className="w-full flex-1 flex flex-col space-y-4">
      <div className="bg-white dark:bg-[#25252B] rounded-2xl border border-black/[0.08] dark:border-white/[0.06] p-4 sm:p-5 flex-1 flex flex-col space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <PageUndoButton
              canUndo={undoStack.length > 0}
              onUndo={handleUndo}
              label={t.common.undo}
            />
            <h1 className="text-xl sm:text-2xl font-bold text-[#141418] dark:text-white">
              {t.settings.title}
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 flex-1 content-start">
          {/* Language Selection Card */}
          <section className="bg-[#F7F8FB] dark:bg-[#1E1E24] rounded-2xl border border-black/[0.06] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#141418] dark:text-white">
          {t.settings.languageLabel}
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Arabic Option */}
          <button
            type="button"
            onClick={() => {
              if (lang !== 'ar') {
                pushHistory();
                onChangeLang('ar');
              }
            }}
            className={`flex items-center justify-between gap-4 p-4 sm:p-5 rounded-xl text-start transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] ${
              lang === 'ar'
                ? 'border-2 border-[#60CDFF] bg-[#60CDFF]/[0.10] dark:bg-[#60CDFF]/[0.06]'
                : 'border border-black/[0.10] dark:border-white/[0.10] bg-[#F7F8FB] dark:bg-[#212127] hover:border-black/[0.22] dark:hover:border-white/[0.22]'
            }`}
          >
            <div>
              <p className="text-base font-bold text-[#141418] dark:text-white font-cairo">
                {t.settings.arabicTitle}
              </p>
              <p className="text-xs text-[#5A5A68] dark:text-[#A6A6B4] mt-1 font-cairo">
                {t.settings.arabicDesc}
              </p>
            </div>
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border-2 ${
                lang === 'ar'
                  ? 'border-[#60CDFF]'
                  : 'border-[#B4B8C4] dark:border-white/70 bg-white'
              }`}
            >
              {lang === 'ar' && (
                <span className="w-2.5 h-2.5 rounded-full bg-[#60CDFF]" />
              )}
            </span>
          </button>

          {/* English Option */}
          <button
            type="button"
            onClick={() => {
              if (lang !== 'en') {
                pushHistory();
                onChangeLang('en');
              }
            }}
            className={`flex items-center justify-between gap-4 p-4 sm:p-5 rounded-xl text-start transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] ${
              lang === 'en'
                ? 'border-2 border-[#60CDFF] bg-[#60CDFF]/[0.10] dark:bg-[#60CDFF]/[0.06]'
                : 'border border-black/[0.10] dark:border-white/[0.10] bg-[#F7F8FB] dark:bg-[#212127] hover:border-black/[0.22] dark:hover:border-white/[0.22]'
            }`}
          >
            <div>
              <p className="text-base font-bold text-[#141418] dark:text-white font-inter">
                {t.settings.englishTitle}
              </p>
              <p className="text-xs text-[#5A5A68] dark:text-[#A6A6B4] mt-1 font-inter">
                {t.settings.englishDesc}
              </p>
            </div>
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border-2 ${
                lang === 'en'
                  ? 'border-[#60CDFF]'
                  : 'border-[#B4B8C4] dark:border-white/70 bg-white'
              }`}
            >
              {lang === 'en' && (
                <span className="w-2.5 h-2.5 rounded-full bg-[#60CDFF]" />
              )}
            </span>
          </button>
        </div>
      </section>

          {/* Appearance Card: Dark / Light / System */}
          <section className="bg-[#F7F8FB] dark:bg-[#1E1E24] rounded-2xl border border-black/[0.06] dark:border-white/[0.06] p-5 sm:p-6 space-y-4 flex flex-col justify-between">
            <h2 className="text-base font-bold text-[#141418] dark:text-white">
              {t.settings.appearanceLabel}
            </h2>

            <div className="grid grid-cols-3 gap-3 my-auto">
              {themeOptions.map((opt) => {
                const active = themeMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      if (themeMode !== opt.value) {
                        pushHistory();
                        onChangeThemeMode(opt.value);
                      }
                    }}
                    className={`py-4 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#FACC15] text-[#141418]'
                        : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#353542] dark:text-[#D4D4DE] hover:bg-[#E0E4EE] dark:hover:bg-[#383842]'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Gemini API Key Card */}
          <section className="lg:col-span-2 bg-[#F7F8FB] dark:bg-[#1E1E24] rounded-2xl border border-black/[0.06] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#FACC15]/20 text-[#B45309] dark:text-[#FACC15] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-[#141418] dark:text-white">
                    {t.settings.geminiKeyTitle}
                  </h2>
                  <p className="text-xs text-[#5A5A68] dark:text-[#A6A6B4] mt-0.5">
                    {t.settings.geminiKeyDesc}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold ${
                  hasSavedKey
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                    : 'bg-black/[0.05] dark:bg-white/[0.07] text-[#5A5A68] dark:text-[#A6A6B4] border border-black/[0.08] dark:border-white/[0.08]'
                }`}
              >
                {hasSavedKey && <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>
                  {hasSavedKey ? t.settings.keySavedStatus : t.settings.noKeyStatus}
                </span>
              </span>
            </div>

            <form onSubmit={handleSaveApiKey} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={t.settings.geminiKeyPlaceholder}
                  className="w-full rounded-xl bg-white dark:bg-[#2E2E36] border border-black/[0.10] dark:border-white/[0.08] focus:border-[#FACC15] focus:outline-none ps-3.5 pe-11 py-2.5 text-sm font-mono text-[#141418] dark:text-white placeholder:text-[#848494] placeholder:font-sans"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? t.settings.hideKey : t.settings.showKey}
                  title={showKey ? t.settings.hideKey : t.settings.showKey}
                  className="absolute inset-y-0 end-1.5 my-auto w-8 h-8 rounded-lg flex items-center justify-center text-[#5A5A68] dark:text-[#A6A6B4] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={!apiKeyInput.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#141418] font-bold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>{t.settings.saveKey}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRemoveApiKey}
                  disabled={!hasSavedKey && !apiKeyInput}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#ECEEF4] dark:bg-[#2E2E36] hover:bg-red-500/15 hover:text-red-700 dark:hover:text-red-300 text-[#353542] dark:text-[#D4D4DE] font-semibold text-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{t.settings.removeKey}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Export Defaults Card */}
          <section className="lg:col-span-2 bg-[#F7F8FB] dark:bg-[#1E1E24] rounded-2xl border border-black/[0.06] dark:border-white/[0.06] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#141418] dark:text-white">
                {t.settings.exportDefaultsTitle}
              </h2>
              <button
                type="button"
                onClick={() => {
                  pushHistory();
                  onResetDefaults();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FACC15]/20 hover:bg-[#FACC15]/35 text-xs font-semibold text-[#92400E] dark:text-[#FDE047] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.settings.resetDefaults}</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#353542] dark:text-[#D4D4DE]">
                  {t.settings.jpegQuality}
                </span>
                <span className="font-mono tabular-nums font-semibold text-[#0284C7] dark:text-[#60CDFF]">
                  {qualityPct}%
                </span>
              </div>
              <input
                type="range"
                min={60}
                max={100}
                step={2}
                value={qualityPct}
                onChange={(e) => {
                  pushHistory(true);
                  onChangeJpgQuality(Number(e.target.value) / 100);
                }}
                className="cp-slider"
              />
              <p className="text-xs text-[#646474] dark:text-[#9A9AA8]">
                {t.settings.jpegQualityHint}
              </p>
            </div>

            <p className="text-xs text-[#6E6E7E] dark:text-[#8E8E9E] pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
              {t.settings.savedNote}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
};
