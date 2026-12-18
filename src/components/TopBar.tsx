import React from 'react';
import { Settings } from 'lucide-react';
import { ActiveTab } from '../types';
import { TranslationDict } from '../i18n/translations';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  t: TranslationDict;
}

export const TopBar: React.FC<TopBarProps> = ({ activeTab, onSelectTab, t }) => {
  const navItems: { id: ActiveTab; label: string }[] = [
    { id: 'images-to-pdf', label: t.nav.imagesToPdf },
    { id: 'pdf-to-images', label: t.nav.pdfToImages },
    { id: 'editor', label: t.nav.editor },
    { id: 'enhance', label: t.nav.enhance },
    { id: 'translate', label: t.nav.translate },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#222228]/95 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.07]">
      <div className="w-full px-4 sm:px-5 h-14 flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('images-to-pdf')}
          className="text-lg sm:text-xl font-bold tracking-tight text-[#141418] dark:text-white whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] rounded-lg px-1"
        >
          {t.appTitle}
        </button>

        <nav aria-label="Primary tools" className="hidden md:flex items-center gap-1.5">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const isYellowTab = item.id === 'enhance' || item.id === 'translate';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`px-4 py-2 text-sm rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 ${
                  isYellowTab
                    ? 'focus-visible:ring-[#FACC15]'
                    : 'focus-visible:ring-[#60CDFF]'
                } ${
                  isActive
                    ? isYellowTab
                      ? 'bg-[#FACC15] text-[#141418] font-semibold'
                      : 'bg-[#60CDFF] text-[#141418] font-semibold'
                    : 'text-[#525260] dark:text-[#B8B8C4] hover:text-[#141418] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] font-medium'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-label={t.nav.settings}
            title={t.nav.settings}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60CDFF] ${
              activeTab === 'settings'
                ? 'bg-[#60CDFF] text-[#141418]'
                : 'bg-[#ECEEF4] dark:bg-[#2E2E36] text-[#3A3A46] dark:text-[#D4D4DE] hover:bg-[#E0E3EC] dark:hover:bg-[#3A3A44] hover:text-[#141418] dark:hover:text-white'
            }`}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile tools"
        className="flex md:hidden items-center gap-1.5 px-4 pb-2.5 overflow-x-auto"
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          const isYellowTab = item.id === 'enhance' || item.id === 'translate';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`px-3.5 py-1.5 text-xs rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? isYellowTab
                    ? 'bg-[#FACC15] text-[#141418] font-semibold'
                    : 'bg-[#60CDFF] text-[#141418] font-semibold'
                  : 'bg-[#ECEEF4] dark:bg-[#2A2A32] text-[#525260] dark:text-[#B8B8C4] hover:text-[#141418] dark:hover:text-white font-medium'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
