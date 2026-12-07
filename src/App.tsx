import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  ClipboardList,
  FileSpreadsheet,
  FolderCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Recycle,
  Shield,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { AddWasteModal } from './components/AddWasteModal.tsx';
import { ImportExcelModal } from './components/ImportExcelModal.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { ProvidersContractsPage } from './pages/ProvidersContractsPage.tsx';
import { StorageDestinationsPage } from './pages/StorageDestinationsPage.tsx';
import { TreatmentDocumentationPage } from './pages/TreatmentDocumentationPage.tsx';
import { WasteTrackingPage } from './pages/WasteTrackingPage.tsx';
import {
  AppUser,
  NavPage,
  WasteRecord,
  WorkspaceData,
  WorkspaceMode,
} from './types/wastetrack.ts';

const NAV_ITEMS: Array<{ id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'waste-tracking', label: 'Waste Tracking', icon: ClipboardList },
  { id: 'storage-destinations', label: 'Storage & Destinations', icon: Warehouse },
  { id: 'treatment-documentation', label: 'Treatment & Documentation', icon: FolderCheck },
  { id: 'providers-contracts', label: 'Providers & Contracts', icon: Building2 },
];

const AVATAR_SRC = '/src/assets/images/avatar_sustainability_director_1796650566235.jpg';

export default function App() {
  const { firebaseUser, appUser, loading, authError, signInWithGoogle, logout, apiFetch } = useAuth();

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [mode, setMode] = useState<WorkspaceMode>('demo');
  const [selectedSiteId, setSelectedSiteId] = useState<number | 'all'>('all');
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedMonth, setSelectedMonth] = useState('all');

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [addWasteOpen, setAddWasteOpen] = useState(false);
  const [editWasteRecord, setEditWasteRecord] = useState<WasteRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Admin role manager modal
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamUsers, setTeamUsers] = useState<AppUser[]>([]);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const loadWorkspace = useCallback(
    async (targetMode: WorkspaceMode = mode) => {
      if (!firebaseUser) return;
      setDataLoading(true);
      setDataError(null);
      try {
        const res = await apiFetch(`/api/workspace/bootstrap?mode=${targetMode}`);
        if (!res.ok) {
          throw new Error('Failed to load workspace data.');
        }
        const json = (await res.json()) as WorkspaceData;
        setWorkspace(json);
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Unable to load workspace.');
      } finally {
        setDataLoading(false);
      }
    },
    [firebaseUser, apiFetch, mode]
  );

  useEffect(() => {
    if (firebaseUser) {
      loadWorkspace(mode);
    }
  }, [firebaseUser, mode, loadWorkspace]);

  const handleOpenTeamModal = async () => {
    setProfileOpen(false);
    setTeamModalOpen(true);
    const res = await apiFetch('/api/users');
    if (res.ok) {
      setTeamUsers(await res.json());
    }
  };

  const handleChangeUserRole = async (userId: number, role: 'Administrator' | 'Standard User') => {
    const res = await apiFetch(`/api/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      const updated = await res.json();
      setTeamUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9F8] flex items-center justify-center">
        <div className="text-sm font-medium text-[#5C706A]">Loading WasteTrack workspace...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#F7F9F8] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-[#E2E8E5] bg-white p-8 shadow-sm space-y-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#176B50] flex items-center justify-center text-white">
              <Recycle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#153D35] tracking-tight">WasteTrack</h1>
              <p className="text-xs text-[#5C706A]">Industrial Waste & Compliance Platform</p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-[#153D35]">
              Sign in to your operations workspace
            </h2>
            <p className="text-sm text-[#5C706A]">
              Track hazardous and non-hazardous streams, storage compliance, BSD documentation, provider contracts, and financial performance.
            </p>
          </div>

          {authError && (
            <div className="rounded-lg border border-[#E65B50]/30 bg-[#E65B50]/10 px-3 py-2 text-xs text-[#B91C1C]">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            className="w-full rounded-lg bg-[#176B50] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#153D35] transition-colors flex items-center justify-center gap-2"
          >
            Continue with Google
          </button>
        </div>
      </div>
    );
  }

  const openAlerts = workspace?.alerts.filter((a) => a.status !== 'Resolved') || [];

  return (
    <div className="min-h-screen bg-[#F7F9F8] text-[#153D35] flex">
      {/* Persistent Desktop Sidebar (EXACTLY 5 pages in order) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E2E8E5] bg-white z-30">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-[#E2E8E5]">
          <div className="h-8 w-8 rounded-lg bg-[#176B50] flex items-center justify-center text-white shrink-0">
            <Recycle className="h-4 w-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-[#153D35] font-display whitespace-nowrap">
            WasteTrack
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#176B50] text-white'
                    : 'text-[#5C706A] hover:bg-[#F7F9F8] hover:text-[#153D35]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Dataset Separation Switcher */}
        <div className="p-4 border-t border-[#E2E8E5] space-y-2">
          <div className="text-[11px] font-medium text-[#5C706A]">Active Dataset</div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F7F9F8] p-1 border border-[#E2E8E5]">
            <button
              type="button"
              onClick={() => {
                setSelectedSiteId('all');
                setMode('demo');
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'demo'
                  ? 'bg-white text-[#153D35] shadow-sm'
                  : 'text-[#5C706A] hover:text-[#153D35]'
              }`}
            >
              Demo Data
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedSiteId('all');
                setMode('company');
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                mode === 'company'
                  ? 'bg-white text-[#176B50] shadow-sm'
                  : 'text-[#5C706A] hover:text-[#153D35]'
              }`}
            >
              Company Data
            </button>
          </div>
          <p className="text-[11px] text-[#5C706A] leading-tight">
            {mode === 'demo'
              ? 'Exploring sample multi-site dataset.'
              : 'Live company records & Excel imports.'}
          </p>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-white h-full flex flex-col border-r border-[#E2E8E5] z-10">
            <div className="h-16 flex items-center justify-between px-4 border-b border-[#E2E8E5]">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-lg bg-[#176B50] flex items-center justify-center text-white">
                  <Recycle className="h-4 w-4" />
                </div>
                <span className="text-lg font-bold text-[#153D35]">WasteTrack</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActivePage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-[#176B50] text-white' : 'text-[#5C706A]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E2E8E5]">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#F7F9F8] p-1 border border-[#E2E8E5]">
                <button
                  type="button"
                  onClick={() => setMode('demo')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    mode === 'demo' ? 'bg-white text-[#153D35] shadow-sm' : 'text-[#5C706A]'
                  }`}
                >
                  Demo Data
                </button>
                <button
                  type="button"
                  onClick={() => setMode('company')}
                  className={`rounded-md py-1.5 text-xs font-medium ${
                    mode === 'company' ? 'bg-white text-[#176B50] shadow-sm' : 'text-[#5C706A]'
                  }`}
                >
                  Company Data
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Global Header */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#E2E8E5] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#5C706A] hover:bg-[#F7F9F8]"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Mobile brand */}
            <span className="lg:hidden font-bold text-[#153D35] whitespace-nowrap">
              WasteTrack
            </span>

            {/* Site Selector */}
            <select
              aria-label="Site Selector"
              value={selectedSiteId}
              onChange={(e) =>
                setSelectedSiteId(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="hidden sm:block rounded-lg border border-[#D4DFDA] bg-[#F7F9F8] px-3 py-1.5 text-xs font-medium text-[#153D35] focus:border-[#176B50] focus:outline-none max-w-[210px] truncate"
            >
              <option value="all">All Industrial Sites</option>
              {workspace?.sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <span className="hidden md:inline-block text-xs text-[#5C706A] whitespace-nowrap">
              {mode === 'demo' ? 'Demo Dataset' : 'Company Live'}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFDA] bg-white px-3 py-2 text-xs font-medium text-[#153D35] hover:bg-[#F7F9F8] whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#176B50]" />
              <span>Import Excel</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditWasteRecord(null);
                setAddWasteOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#176B50] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#153D35] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Waste</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setProfileOpen(false);
                }}
                className="relative p-2 rounded-lg border border-[#E2E8E5] bg-white text-[#153D35] hover:bg-[#F7F9F8]"
              >
                <Bell className="h-4 w-4" />
                {openAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#E65B50] text-[10px] font-mono font-semibold text-white flex items-center justify-center">
                    {openAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[#E2E8E5] bg-white shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-2 mb-2">
                    <span className="text-xs font-semibold text-[#153D35]">
                      Compliance Notifications ({openAlerts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        setActivePage('providers-contracts');
                      }}
                      className="text-[11px] font-medium text-[#176B50] hover:underline"
                    >
                      Open Alerts
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-[#E2E8E5]">
                    {openAlerts.length === 0 ? (
                      <p className="text-xs text-[#5C706A] py-4 text-center">
                        No active alerts.
                      </p>
                    ) : (
                      openAlerts.slice(0, 6).map((a) => (
                        <div key={a.id} className="py-2 text-xs">
                          <div className="font-medium text-[#153D35]">{a.title}</div>
                          <div className="text-[11px] text-[#5C706A] mt-0.5">{a.alertType}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(!profileOpen);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-[#E2E8E5] bg-white pl-1.5 pr-2.5 py-1 hover:bg-[#F7F9F8]"
              >
                {!avatarFailed ? (
                  <img
                    src={AVATAR_SRC}
                    alt={appUser?.displayName || 'User profile'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-7 w-7 rounded-md object-cover"
                  />
                ) : (
                  <div className="h-7 w-7 rounded-md bg-[#176B50] text-white text-xs font-semibold flex items-center justify-center">
                    {(appUser?.email?.[0] || 'U').toUpperCase()}
                  </div>
                )}
                <div className="hidden md:block text-left">
                  <div className="text-xs font-medium text-[#153D35] leading-tight max-w-[110px] truncate">
                    {appUser?.displayName || appUser?.email?.split('@')[0]}
                  </div>
                  <div className="text-[10px] text-[#5C706A] leading-tight">
                    {appUser?.role || 'User'}
                  </div>
                </div>
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-xl border border-[#E2E8E5] bg-white shadow-lg p-2 z-40 text-xs">
                  <div className="px-2.5 py-2 border-b border-[#E2E8E5] mb-1">
                    <div className="font-semibold text-[#153D35] truncate">
                      {appUser?.displayName || 'WasteTrack User'}
                    </div>
                    <div className="text-[#5C706A] truncate">{appUser?.email}</div>
                    <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#176B50]">
                      <Shield className="h-3 w-3" />
                      {appUser?.role}
                    </div>
                  </div>
                  {appUser?.role === 'Administrator' && (
                    <button
                      type="button"
                      onClick={handleOpenTeamModal}
                      className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#153D35] hover:bg-[#F7F9F8]"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Manage Team Roles
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#E65B50] hover:bg-[#E65B50]/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {dataError && (
            <div className="mb-4 rounded-xl border border-[#E65B50]/30 bg-[#E65B50]/10 p-4 text-sm text-[#B91C1C]">
              {dataError}
            </div>
          )}

          {dataLoading && !workspace ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 animate-pulse">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-28 rounded-xl bg-white border border-[#E2E8E5]" />
              ))}
            </div>
          ) : workspace ? (
            <>
              {activePage === 'dashboard' && (
                <DashboardPage
                  data={workspace}
                  selectedSiteId={selectedSiteId}
                  selectedYear={selectedYear}
                  selectedMonth={selectedMonth}
                  onSiteChange={setSelectedSiteId}
                  onYearChange={setSelectedYear}
                  onMonthChange={setSelectedMonth}
                  onNavigate={setActivePage}
                  onAddWaste={() => {
                    setEditWasteRecord(null);
                    setAddWasteOpen(true);
                  }}
                />
              )}

              {activePage === 'waste-tracking' && (
                <WasteTrackingPage
                  data={workspace}
                  selectedSiteId={selectedSiteId}
                  onAddWaste={() => {
                    setEditWasteRecord(null);
                    setAddWasteOpen(true);
                  }}
                  onEditWaste={(rec) => {
                    setEditWasteRecord(rec);
                    setAddWasteOpen(true);
                  }}
                  onRefresh={() => loadWorkspace(mode)}
                />
              )}

              {activePage === 'storage-destinations' && (
                <StorageDestinationsPage
                  data={workspace}
                  selectedSiteId={selectedSiteId}
                  onRefresh={() => loadWorkspace(mode)}
                />
              )}

              {activePage === 'treatment-documentation' && (
                <TreatmentDocumentationPage
                  data={workspace}
                  selectedSiteId={selectedSiteId}
                  onRefresh={() => loadWorkspace(mode)}
                />
              )}

              {activePage === 'providers-contracts' && (
                <ProvidersContractsPage
                  data={workspace}
                  selectedSiteId={selectedSiteId}
                  onRefresh={() => loadWorkspace(mode)}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Global Add/Edit Waste Modal */}
      {workspace && (
        <AddWasteModal
          open={addWasteOpen}
          onClose={() => {
            setAddWasteOpen(false);
            setEditWasteRecord(null);
          }}
          onSaved={() => loadWorkspace(mode)}
          mode={mode}
          sites={workspace.sites}
          providers={workspace.providers}
          editRecord={editWasteRecord}
          defaultSiteId={selectedSiteId}
        />
      )}

      {/* Global Import Excel Modal (always writes to Company Live Data) */}
      <ImportExcelModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          setMode('company');
          loadWorkspace('company');
        }}
        importHistory={workspace?.importHistory || []}
      />

      {/* Team Role Management Modal (Administrators) */}
      {teamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#E2E8E5] bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E8E5] pb-3">
              <h3 className="text-base font-semibold text-[#153D35]">
                User Access & Role Management
              </h3>
              <button type="button" onClick={() => setTeamModalOpen(false)}>
                <X className="h-5 w-5 text-[#5C706A]" />
              </button>
            </div>
            <div className="divide-y divide-[#E2E8E5] text-xs">
              {teamUsers.map((u) => (
                <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-[#153D35] truncate">
                      {u.displayName || u.email}
                    </div>
                    <div className="text-[#5C706A] truncate">{u.email}</div>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) =>
                      handleChangeUserRole(
                        u.id,
                        e.target.value as 'Administrator' | 'Standard User'
                      )
                    }
                    className="rounded-lg border border-[#D4DFDA] px-2.5 py-1.5 bg-white text-xs"
                  >
                    <option value="Administrator">Administrator</option>
                    <option value="Standard User">Standard User</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
