import React from 'react';
import {AccountingView} from './components/AccountingView';
import {BranchesView, SyncBackupView} from './components/BranchesSyncView';
import {CustodyView} from './components/CustodyView';
import {DashboardView} from './components/DashboardView';
import {HrContractsView} from './components/HrContractsView';
import {LayoutShell} from './components/LayoutShell';
import {LoginScreen} from './components/LoginScreen';
import {ParcelsView} from './components/ParcelsView';
import {PrintModal} from './components/PrintModal';
import {ReportsCenterView} from './components/ReportsCenterView';
import {SearchView} from './components/SearchView';
import {SettlementsView} from './components/SettlementsView';
import {TripsView} from './components/TripsView';
import {UsersRolesView} from './components/UsersRolesView';
import {QuickViolationModal} from './components/ViolationModal';
import {ViolationsView} from './components/ViolationsView';
import {ErpProvider, useErp} from './context/ErpContext';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail?: string;
}

class AppErrorBoundary extends React.Component<{children: React.ReactNode}, ErrorBoundaryState> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'خطأ غير متوقع في واجهة النظام';
    try {
      const parsed = JSON.parse(raw) as {error?: string; operationType?: string; path?: string};
      if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
        return {
          hasError: true,
          message: `تعذرت عملية المزامنة السحابية (${parsed.operationType}): ${parsed.error}`,
          detail: parsed.path ? `المسار: ${parsed.path}` : undefined,
        };
      }
    } catch {
      // Plain non-JSON error
    }
    return {hasError: true, message: raw};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] p-4" dir="rtl">
          <div className="bg-white border border-red-300 rounded-lg max-w-md w-full p-6 text-center space-y-3">
            <h1 className="font-display font-bold text-lg text-[#0F2744]">سليم للنقل</h1>
            <p className="text-sm text-red-700">{this.state.message}</p>
            {this.state.detail && <p className="text-xs text-slate-500 font-mono-num">{this.state.detail}</p>}
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded bg-[#0F2744] text-white text-xs font-semibold"
            >
              إعادة تحميل النظام
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ActiveWorkspace: React.FC = () => {
  const {loading, isAuthenticated, activeTab} = useErp();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9]">
        <div className="bg-white border border-slate-200 rounded-lg px-8 py-6 text-center space-y-2">
          <div className="font-display font-bold text-lg text-[#0F2744]">سليم للنقل</div>
          <div className="text-xs text-slate-600">جاري تحميل قاعدة البيانات المحلية...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <>
      <LayoutShell>
        {activeTab === 'dashboard' && <DashboardView />}
        {activeTab === 'daily_report' && <ReportsCenterView initialCategory="daily_report" />}
        {activeTab === 'reports' && <ReportsCenterView />}
        {activeTab === 'search' && <SearchView />}
        {activeTab === 'trips' && <TripsView />}
        {activeTab === 'parcels' && <ParcelsView />}
        {activeTab === 'custody' && <CustodyView />}
        {activeTab === 'settlements' && <SettlementsView />}
        {activeTab === 'accounting' && <AccountingView />}
        {activeTab === 'hr_contracts' && <HrContractsView />}
        {activeTab === 'violations' && <ViolationsView />}
        {activeTab === 'branches' && <BranchesView />}
        {activeTab === 'users' && <UsersRolesView />}
        {activeTab === 'sync' && <SyncBackupView />}
      </LayoutShell>
      <QuickViolationModal />
      <PrintModal />
    </>
  );
};

export default function App() {
  return (
    <AppErrorBoundary>
      <ErpProvider>
        <ActiveWorkspace />
      </ErpProvider>
    </AppErrorBoundary>
  );
}
