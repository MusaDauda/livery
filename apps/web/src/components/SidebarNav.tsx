'use client';

import {
  Activity,
  BookOpen,
  LayoutDashboard,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';

export type ObservatoryView =
  | 'overview'
  | 'trading'
  | 'counting'
  | 'roster'
  | 'strongroom';

export const NAV_ITEMS: ReadonlyArray<{
  id: ObservatoryView;
  label: string;
  shortcut: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', shortcut: '1', icon: LayoutDashboard },
  { id: 'trading', label: 'Trading Floor', shortcut: '2', icon: Activity },
  { id: 'counting', label: 'Counting House', shortcut: '3', icon: BookOpen },
  { id: 'roster', label: 'Livery Roll', shortcut: '4', icon: Users },
  { id: 'strongroom', label: 'Strongroom', shortcut: '5', icon: ShieldCheck },
];

interface SidebarNavProps {
  activeView: ObservatoryView;
  onSelectView: (view: ObservatoryView) => void;
  parentDomain: string | null;
  sepoliaBlock: string | null;
  sseConnected: boolean;
  apiOnline: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: (next: 'dark' | 'light') => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function LiveryCrestSvg() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5L4 5.8v5.9c0 4.9 3.4 8.9 8 10.3 4.6-1.4 8-5.4 8-10.3V5.8L12 2.5z" />
      <path d="M9 12.2l2.1 2.1L15.4 10" />
    </svg>
  );
}

function SidebarBody(props: Omit<SidebarNavProps, 'mobileOpen' | 'onCloseMobile'> & { isDrawer?: boolean; onCloseMobile?: () => void }) {
  const {
    activeView,
    onSelectView,
    parentDomain,
    sepoliaBlock,
    sseConnected,
    apiOnline,
    theme,
    onToggleTheme,
    isDrawer,
    onCloseMobile,
  } = props;

  return (
    <>
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between px-2 pt-0.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg shrink-0"
              style={{
                backgroundColor: 'var(--accent-brass-soft)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--accent-brass)',
              }}
            >
              <LiveryCrestSvg />
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-[15.5px] font-semibold tracking-tight leading-tight">
                Livery
              </span>
              <span
                className="mono text-[11.5px] truncate"
                style={{ color: 'var(--text-secondary)' }}
                title={parentDomain ?? 'Resolving domain from Sepolia ENSv2'}
              >
                {parentDomain ?? 'resolving...'}
              </span>
            </div>
          </div>
          {isDrawer && onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1.5 rounded-md cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav aria-label="Primary observatory views">
          <ul className="flex flex-col gap-1 list-none p-0 m-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectView(item.id);
                      onCloseMobile?.();
                    }}
                    className="w-full h-9 px-2.5 rounded-lg flex items-center justify-between text-[13.5px] font-medium cursor-pointer border"
                    style={{
                      backgroundColor: isActive ? 'var(--bg-raised)' : 'transparent',
                      borderColor: isActive ? 'var(--border-subtle)' : 'transparent',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        size={15}
                        style={{
                          color: isActive ? 'var(--accent-brass)' : 'var(--text-muted)',
                        }}
                      />
                      <span>{item.label}</span>
                    </span>
                    <kbd
                      className="mono text-[11px] px-1.5 py-0.5 rounded"
                      style={{
                        color: 'var(--text-muted)',
                        backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                        border: isActive ? '1px solid var(--border-subtle)' : '1px solid transparent',
                      }}
                    >
                      {item.shortcut}
                    </kbd>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      <div
        className="flex flex-col gap-3 pt-3"
        style={{ borderTop: '1px solid var(--border-subtle)' }}
      >
        <div className="px-2 flex flex-col gap-1.5 text-[12px]">
          <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
            Live networks
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span
                className="status-dot"
                style={{ backgroundColor: apiOnline ? 'var(--positive)' : 'var(--warning)' }}
              />
              Hedera 296
            </span>
            <span className="mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {sseConnected ? 'SSE live' : apiOnline ? 'REST' : 'offline'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span
                className="status-dot"
                style={{ backgroundColor: sepoliaBlock ? 'var(--positive)' : 'var(--warning)' }}
              />
              Sepolia ENSv2
            </span>
            <span className="mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {sepoliaBlock ? `#${sepoliaBlock.slice(-7)}` : 'syncing'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span
                className="status-dot"
                style={{ backgroundColor: 'var(--positive)' }}
              />
              Base 84532
            </span>
            <span className="mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Bloxchain
            </span>
          </div>
        </div>

        <div
          className="grid grid-cols-2 p-0.5 rounded-lg"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            border: '1px solid var(--border-subtle)',
          }}
          role="group"
          aria-label="Color theme"
        >
          <button
            type="button"
            onClick={() => onToggleTheme('dark')}
            className="h-7 rounded-md flex items-center justify-center gap-1.5 text-[12px] font-medium cursor-pointer"
            style={{
              backgroundColor: theme === 'dark' ? 'var(--bg-raised)' : 'transparent',
              color: theme === 'dark' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
            aria-pressed={theme === 'dark'}
          >
            <Moon size={12} />
            Obsidian
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('light')}
            className="h-7 rounded-md flex items-center justify-center gap-1.5 text-[12px] font-medium cursor-pointer"
            style={{
              backgroundColor: theme === 'light' ? 'var(--bg-surface)' : 'transparent',
              color: theme === 'light' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
            aria-pressed={theme === 'light'}
          >
            <Sun size={12} />
            Vellum
          </button>
        </div>
      </div>
    </>
  );
}

export function SidebarNav(props: SidebarNavProps) {
  return (
    <>
      <aside className="livery-sidebar" aria-label="Guild navigation sidebar">
        <SidebarBody
          activeView={props.activeView}
          onSelectView={props.onSelectView}
          parentDomain={props.parentDomain}
          sepoliaBlock={props.sepoliaBlock}
          sseConnected={props.sseConnected}
          apiOnline={props.apiOnline}
          theme={props.theme}
          onToggleTheme={props.onToggleTheme}
        />
      </aside>

      {props.mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex"
          style={{ backgroundColor: 'var(--bg-overlay)' }}
          onClick={props.onCloseMobile}
        >
          <aside
            className="w-[248px] h-full flex flex-col justify-between p-4"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderRight: '1px solid var(--border-subtle)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <SidebarBody
              activeView={props.activeView}
              onSelectView={props.onSelectView}
              parentDomain={props.parentDomain}
              sepoliaBlock={props.sepoliaBlock}
              sseConnected={props.sseConnected}
              apiOnline={props.apiOnline}
              theme={props.theme}
              onToggleTheme={props.onToggleTheme}
              isDrawer
              onCloseMobile={props.onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
