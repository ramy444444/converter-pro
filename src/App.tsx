import { useCallback, useEffect, useRef, useState } from 'react';
import { ActiveTab, Language, ThemeMode } from './types';
import { translations } from './i18n/translations';
import { TopBar } from './components/TopBar';
import { ImagesToPdfView } from './components/ImagesToPdfView';
import { PdfToImagesView } from './components/PdfToImagesView';
import { EditorView } from './components/EditorView';
import { EnhanceView } from './components/EnhanceView';
import { TranslateView } from './components/TranslateView';
import { SettingsView } from './components/SettingsView';

const LANG_STORAGE_KEY = 'converter_pro_lang';
const THEME_STORAGE_KEY = 'converter_pro_theme';
const QUALITY_STORAGE_KEY = 'converter_pro_quality';

type HandoffTab = 'images-to-pdf' | 'pdf-to-images' | 'editor' | 'enhance' | 'translate';

function isHandoffTab(tab: ActiveTab): tab is HandoffTab {
  return (
    tab === 'images-to-pdf' ||
    tab === 'pdf-to-images' ||
    tab === 'editor' ||
    tab === 'enhance' ||
    tab === 'translate'
  );
}

function getInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

function getInitialThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'system') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

function getInitialQuality(): number {
  try {
    const saved = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved) {
      const parsed = parseFloat(saved);
      if (!Number.isNaN(parsed) && parsed >= 0.6 && parsed <= 1) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return 0.92;
}

export default function App() {
  const [lang, setLang] = useState<Language>(getInitialLanguage);
  const [themeMode, setThemeMode] = useState<ThemeMode>(getInitialThemeMode);
  const [activeTab, setActiveTab] = useState<ActiveTab>('images-to-pdf');
  const [jpgQuality, setJpgQuality] = useState<number>(getInitialQuality);
  const [apiKeyNonce, setApiKeyNonce] = useState<number>(0);

  const [hasFileMap, setHasFileMap] = useState<Record<HandoffTab, boolean>>({
    'images-to-pdf': false,
    'pdf-to-images': false,
    editor: false,
    enhance: false,
    translate: false,
  });

  const [incomingFiles, setIncomingFiles] = useState<
    Partial<Record<HandoffTab, { file: File; nonce: number }>>
  >({});

  const exportersRef = useRef<
    Partial<Record<'editor' | 'enhance', (() => Promise<File | null>) | null>>
  >({});
  const undoHandlersRef = useRef<Partial<Record<ActiveTab, (() => boolean) | null>>>({});
  const nonceCounterRef = useRef(1);
  const switchingRef = useRef(false);

  const t = translations[lang];

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appTitle;
  }, [lang, t.appTitle]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // ignore
    }

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const resolvedDark =
        themeMode === 'dark' || (themeMode === 'system' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', resolvedDark);
      document.documentElement.style.colorScheme = resolvedDark ? 'dark' : 'light';
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [themeMode]);

  useEffect(() => {
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, String(jpgQuality));
    } catch {
      // ignore
    }
  }, [jpgQuality]);

  const setImagesToPdfHasFiles = useCallback((has: boolean) => {
    setHasFileMap((prev) => (prev['images-to-pdf'] === has ? prev : { ...prev, 'images-to-pdf': has }));
  }, []);

  const setPdfToImagesHasFile = useCallback((has: boolean) => {
    setHasFileMap((prev) => (prev['pdf-to-images'] === has ? prev : { ...prev, 'pdf-to-images': has }));
  }, []);

  const setEditorHasImage = useCallback((has: boolean) => {
    setHasFileMap((prev) => (prev.editor === has ? prev : { ...prev, editor: has }));
  }, []);

  const setEnhanceHasImage = useCallback((has: boolean) => {
    setHasFileMap((prev) => (prev.enhance === has ? prev : { ...prev, enhance: has }));
  }, []);

  const setTranslateHasFile = useCallback((has: boolean) => {
    setHasFileMap((prev) => (prev.translate === has ? prev : { ...prev, translate: has }));
  }, []);

  const registerEditorExporter = useCallback(
    (fn: (() => Promise<File | null>) | null) => {
      exportersRef.current.editor = fn;
    },
    []
  );

  const registerEnhanceExporter = useCallback(
    (fn: (() => Promise<File | null>) | null) => {
      exportersRef.current.enhance = fn;
    },
    []
  );

  const registerImagesToPdfUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current['images-to-pdf'] = fn;
  }, []);
  const registerPdfToImagesUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current['pdf-to-images'] = fn;
  }, []);
  const registerEditorUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current.editor = fn;
  }, []);
  const registerEnhanceUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current.enhance = fn;
  }, []);
  const registerTranslateUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current.translate = fn;
  }, []);
  const registerSettingsUndo = useCallback((fn: (() => boolean) | null) => {
    undoHandlersRef.current.settings = fn;
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey ||
        e.altKey ||
        (e.code !== 'KeyZ' && e.key.toLowerCase() !== 'z')
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (target.isContentEditable || tag === 'TEXTAREA') {
          return;
        }
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          const nonTextTypes = ['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color'];
          if (!nonTextTypes.includes(inputType)) {
            return;
          }
        }
      }

      const handler = undoHandlersRef.current[activeTab];
      if (handler) {
        const didUndo = handler();
        if (didUndo) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);

  const pushFileToTab = useCallback((targetTab: HandoffTab, file: File) => {
    const nonce = ++nonceCounterRef.current;
    setIncomingFiles((prev) => ({
      ...prev,
      [targetTab]: { file, nonce },
    }));
  }, []);

  const handleSendToTab = useCallback(
    (targetTab: HandoffTab, file: File) => {
      pushFileToTab(targetTab, file);
      setActiveTab(targetTab);
    },
    [pushFileToTab]
  );

  const handleSelectTab = useCallback(
    async (nextTab: ActiveTab) => {
      if (nextTab === activeTab || switchingRef.current) return;

      if (
        (activeTab === 'editor' || activeTab === 'enhance') &&
        isHandoffTab(nextTab) &&
        !hasFileMap[nextTab] &&
        hasFileMap[activeTab]
      ) {
        const exporter = exportersRef.current[activeTab];
        if (exporter) {
          switchingRef.current = true;
          try {
            const exportedFile = await exporter();
            if (exportedFile) {
              const isPdfExport =
                exportedFile.type === 'application/pdf' || /\.pdf$/i.test(exportedFile.name);
              const targetAcceptsFile = isPdfExport
                ? nextTab === 'pdf-to-images' || nextTab === 'translate'
                : nextTab !== 'pdf-to-images';
              if (targetAcceptsFile) {
                pushFileToTab(nextTab, exportedFile);
              }
            }
          } catch {
            // proceed to switch tab even if auto-export fails
          } finally {
            switchingRef.current = false;
          }
        }
      }

      setActiveTab(nextTab);
    },
    [activeTab, hasFileMap, pushFileToTab]
  );

  const handleResetDefaults = () => {
    setJpgQuality(0.92);
    setThemeMode('dark');
  };

  const handleOpenSettings = useCallback(() => {
    setActiveTab('settings');
  }, []);

  const handleApiKeyChange = useCallback(() => {
    setApiKeyNonce((n) => n + 1);
  }, []);

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`min-h-screen bg-[#F3F4F8] dark:bg-[#1C1C21] text-[#141418] dark:text-[#F2F2F5] flex flex-col transition-colors duration-150 ${
        lang === 'ar' ? 'font-cairo' : 'font-inter'
      }`}
    >
      <TopBar activeTab={activeTab} onSelectTab={handleSelectTab} t={t} />

      <main className="flex-1 w-full px-3 sm:px-4 py-3 sm:py-4 flex flex-col">
        <div className={activeTab === 'images-to-pdf' ? 'flex-1 flex flex-col' : 'hidden'}>
          <ImagesToPdfView
            t={t}
            lang={lang}
            incomingFile={incomingFiles['images-to-pdf'] ?? null}
            onHasFilesChange={setImagesToPdfHasFiles}
            onRegisterUndo={registerImagesToPdfUndo}
          />
        </div>
        <div className={activeTab === 'pdf-to-images' ? 'flex-1 flex flex-col' : 'hidden'}>
          <PdfToImagesView
            t={t}
            jpgQuality={jpgQuality}
            incomingFile={incomingFiles['pdf-to-images'] ?? null}
            onHasFileChange={setPdfToImagesHasFile}
            onRegisterUndo={registerPdfToImagesUndo}
          />
        </div>
        <div className={activeTab === 'editor' ? 'flex-1 flex flex-col' : 'hidden'}>
          <EditorView
            t={t}
            lang={lang}
            jpgQuality={jpgQuality}
            incomingFile={incomingFiles.editor ?? null}
            onHasImageChange={setEditorHasImage}
            onRegisterExporter={registerEditorExporter}
            onSendToTab={handleSendToTab}
            onRegisterUndo={registerEditorUndo}
          />
        </div>
        <div className={activeTab === 'enhance' ? 'flex-1 flex flex-col' : 'hidden'}>
          <EnhanceView
            t={t}
            lang={lang}
            jpgQuality={jpgQuality}
            apiKeyNonce={apiKeyNonce}
            incomingFile={incomingFiles.enhance ?? null}
            onHasImageChange={setEnhanceHasImage}
            onRegisterExporter={registerEnhanceExporter}
            onSendToTab={handleSendToTab}
            onOpenSettings={handleOpenSettings}
            onRegisterUndo={registerEnhanceUndo}
          />
        </div>
        <div className={activeTab === 'translate' ? 'flex-1 flex flex-col' : 'hidden'}>
          <TranslateView
            t={t}
            lang={lang}
            apiKeyNonce={apiKeyNonce}
            incomingFile={incomingFiles.translate ?? null}
            onHasFileChange={setTranslateHasFile}
            onOpenSettings={handleOpenSettings}
            onRegisterUndo={registerTranslateUndo}
          />
        </div>
        <div className={activeTab === 'settings' ? 'flex-1 flex flex-col' : 'hidden'}>
          <SettingsView
            t={t}
            lang={lang}
            onChangeLang={setLang}
            themeMode={themeMode}
            onChangeThemeMode={setThemeMode}
            jpgQuality={jpgQuality}
            onChangeJpgQuality={setJpgQuality}
            onResetDefaults={handleResetDefaults}
            onApiKeyChange={handleApiKeyChange}
            onRegisterUndo={registerSettingsUndo}
          />
        </div>
      </main>
    </div>
  );
}
