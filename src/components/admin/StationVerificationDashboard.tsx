import React from 'react';
import {
  Shield,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Building2,
  FileText,
  Eye,
  MapPin,
  Search,
  RefreshCw,
  LogOut,
  Ban,
  RotateCcw,
  History,
  X,
  Download,
  ExternalLink,
} from 'lucide-react';
import { PumpStation, StationApplication, StationDocumentItem, SuperAdminVerificationSummary } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

type VerificationTab =
  | 'new_registrations'
  | 'existing_claims'
  | 'approved_stations'
  | 'rejected_applications'
  | 'suspended_stations';

interface StationVerificationDashboardProps {
  onLogout: () => void;
}

export const StationVerificationDashboard: React.FC<StationVerificationDashboardProps> = ({ onLogout }) => {
  const [activeTab, setActiveTab] = React.useState<VerificationTab>('new_registrations');
  const [summary, setSummary] = React.useState<SuperAdminVerificationSummary | null>(null);
  const [applications, setApplications] = React.useState<StationApplication[]>([]);
  const [stations, setStations] = React.useState<PumpStation[]>([]);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Inspection & Action Confirmation State
  const [selectedApp, setSelectedApp] = React.useState<StationApplication | null>(null);
  const selectedAppIdRef = React.useRef<string | null>(null);
  selectedAppIdRef.current = selectedApp?.id || null;
  const [docLoadingId, setDocLoadingId] = React.useState<string | null>(null);
  const [docViewError, setDocViewError] = React.useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<{
    url: string;
    filename: string;
    mimeType: string;
    docType: string;
  } | null>(null);
  const [actionBusy, setActionBusy] = React.useState(false);
  const [actionModal, setActionModal] = React.useState<{
    type: 'approve' | 'reject' | 'request_info' | 'suspend' | 'reinstate';
    targetId: string;
    targetName: string;
  } | null>(null);
  const [actionNote, setActionNote] = React.useState('');
  const [actionModalError, setActionModalError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [sumRes, appsRes, stationsRes] = await Promise.all([
        api.getSuperAdminVerificationSummary(),
        api.listVerificationApplications({ search: searchQuery || undefined }),
        api.listAdminStations(),
      ]);
      setSummary(sumRes);
      setApplications(Array.isArray(appsRes) ? appsRes : []);
      setStations(Array.isArray(stationsRes) ? stationsRes : []);
      if (selectedAppIdRef.current) {
        const updated = appsRes.find(a => a.id === selectedAppIdRef.current);
        if (updated) setSelectedApp(updated);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load verification dashboard data.');
    } finally {
      setIsLoading(false);
    }
  }, [searchQuery]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const closePreviewDoc = () => {
    if (previewDoc?.url) {
      URL.revokeObjectURL(previewDoc.url);
    }
    setPreviewDoc(null);
  };

  const handleViewDoc = async (appId: string, doc: StationDocumentItem) => {
    setDocViewError(null);
    setDocLoadingId(doc.id);
    try {
      const url = await api.fetchPrivateDocumentBlobUrl(appId, doc.id);
      setPreviewDoc(prev => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          url,
          filename: doc.originalFilename,
          mimeType: doc.mimeType || 'application/octet-stream',
          docType: doc.docType,
        };
      });
    } catch (err: any) {
      setDocViewError(err?.message || 'Unable to load verification document.');
    } finally {
      setDocLoadingId(null);
    }
  };

  const handleInspectStationApp = async (applicationId: string) => {
    setErrorMsg(null);
    setDocViewError(null);
    const cached = applications.find(a => a.id === applicationId);
    if (cached) {
      setSelectedApp(cached);
      return;
    }
    try {
      const detail = await api.getStationApplication(applicationId);
      setSelectedApp(detail);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to open linked application.');
    }
  };

  const handleStartReview = async (appId: string) => {
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const updated = await api.startApplicationReview(appId, 'Super Admin initiated document verification.');
      setSelectedApp(updated);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to start review.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setActionModalError(null);

    if (
      (actionModal.type === 'reject' || actionModal.type === 'request_info' || actionModal.type === 'suspend') &&
      actionNote.trim().length < 5
    ) {
      setActionModalError('Please enter a detailed reason or verification note (at least 5 characters).');
      return;
    }

    setActionBusy(true);
    try {
      if (actionModal.type === 'approve') {
        const updated = await api.approveApplication(actionModal.targetId, actionNote.trim() || undefined);
        setSelectedApp(updated);
      } else if (actionModal.type === 'reject') {
        const updated = await api.rejectApplication(actionModal.targetId, actionNote.trim());
        setSelectedApp(updated);
      } else if (actionModal.type === 'request_info') {
        const updated = await api.requestApplicationInfo(actionModal.targetId, actionNote.trim());
        setSelectedApp(updated);
      } else if (actionModal.type === 'suspend') {
        await api.suspendStation(actionModal.targetId, actionNote.trim());
      } else if (actionModal.type === 'reinstate') {
        await api.reinstateStation(actionModal.targetId, actionNote.trim() || undefined);
      }
      setActionModal(null);
      setActionNote('');
      await loadData();
    } catch (err: any) {
      setActionModalError(err?.message || 'Verification action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const newRegistrations = applications.filter(
    a => a.applicationType === 'NEW_REGISTRATION' && a.status !== 'REJECTED'
  );
  const existingClaims = applications.filter(
    a => a.applicationType === 'EXISTING_STATION_CLAIM' && a.status !== 'REJECTED'
  );
  const rejectedApps = applications.filter(a => a.status === 'REJECTED');
  const approvedStations = stations.filter(s => s.approvalStatus === 'APPROVED');
  const suspendedStations = stations.filter(s => s.approvalStatus === 'SUSPENDED');

  const activeAppsList =
    activeTab === 'new_registrations'
      ? newRegistrations
      : activeTab === 'existing_claims'
      ? existingClaims
      : activeTab === 'rejected_applications'
      ? rejectedApps
      : [];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row text-slate-900">
      {/* Left Navigation Sidebar */}
      <aside className="w-full lg:w-68 bg-slate-900 text-slate-100 p-5 shrink-0 flex flex-col justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-800">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-400 block">
                Super Admin Console
              </span>
              <h1 className="text-sm font-extrabold text-white">Station Verification</h1>
            </div>
          </div>

          <nav className="space-y-1.5 text-xs">
            <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Station Verification
            </div>
            {[
              { id: 'new_registrations', label: 'New Station Registrations', count: newRegistrations.length },
              { id: 'existing_claims', label: 'Existing Station Claims', count: existingClaims.length },
              { id: 'approved_stations', label: 'Approved Stations', count: approvedStations.length },
              { id: 'rejected_applications', label: 'Rejected Applications', count: rejectedApps.length },
              { id: 'suspended_stations', label: 'Suspended Stations', count: suspendedStations.length },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as VerificationTab)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span className="text-[11px] font-mono-nums px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-200">
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={async () => {
            await api.logout();
            onLogout();
          }}
          className="mt-6 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 space-y-6 max-w-[1500px]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              Station Verification &amp; Partner Governance
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review ownership documents, inspect duplicate alerts, and approve verified FuelSlot petrol bunks.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search ID, station, owner, city..."
                className="bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs w-60 focus:outline-none focus:border-indigo-600"
              />
            </div>
            <Button size="sm" variant="outline" onClick={loadData} leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}>
              Refresh
            </Button>
          </div>
        </div>

        {/* Summary Metrics Grid */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
            {[
              { label: 'Total Apps', val: summary.totalApplications, cls: 'text-slate-900' },
              { label: 'Pending Review', val: summary.pendingReview, cls: 'text-amber-700' },
              { label: 'Under Review', val: summary.underReview, cls: 'text-blue-700' },
              { label: 'Info Requested', val: summary.additionalInfoRequired, cls: 'text-orange-600' },
              { label: 'Approved Apps', val: summary.approved, cls: 'text-emerald-700' },
              { label: 'Rejected Apps', val: summary.rejected, cls: 'text-rose-700' },
              { label: 'Active Partners', val: summary.activePartnerStations, cls: 'text-indigo-700' },
            ].map(card => (
              <div key={card.label} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">{card.label}</span>
                <strong className={`text-2xl font-black font-mono-nums mt-1 block ${card.cls}`}>{card.val}</strong>
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="font-bold cursor-pointer">✕</button>
          </div>
        )}

        {/* Applications Tabs */}
        {['new_registrations', 'existing_claims', 'rejected_applications'].includes(activeTab) && (
          <div className="space-y-4">
            {activeAppsList.length === 0 ? (
              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-500">
                No station applications match this view.
              </div>
            ) : (
              activeAppsList.map(app => (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3 hover:border-indigo-300 transition-all"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono-nums font-bold px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
                          {app.id}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {app.applicationType}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          {app.status}
                        </span>
                        {app.duplicateWarnings?.length > 0 && (
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {app.duplicateWarnings.length} Duplicate Alert(s)
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        {app.stationName} · <span className="text-slate-500 font-semibold text-xs">{app.brand}</span>
                      </h3>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{app.address}, {app.city} ({app.latitude.toFixed(4)}, {app.longitude.toFixed(4)})</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Applicant: <strong>{app.ownerName}</strong> ({app.ownerPhone}{app.ownerEmail ? ` · ${app.ownerEmail}` : ''}) · Documents: <strong>{app.documentCount}</strong> · Submitted: {new Date(app.submittedAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button size="sm" variant="outline" onClick={() => setSelectedApp(app)} leftIcon={<Eye className="w-3.5 h-3.5" />}>
                        Inspect Details
                      </Button>
                      {app.status === 'PENDING_REVIEW' && (
                        <Button size="sm" variant="secondary" disabled={actionBusy} onClick={() => handleStartReview(app.id)}>
                          Start Review
                        </Button>
                      )}
                      {['PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(app.status) && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => {
                              setActionNote('');
                              setActionModalError(null);
                              setActionModal({ type: 'approve', targetId: app.id, targetName: app.stationName });
                            }}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setActionNote('');
                              setActionModalError(null);
                              setActionModal({ type: 'reject', targetId: app.id, targetName: app.stationName });
                            }}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Stations Tabs: Approved Stations & Suspended Stations */}
        {(activeTab === 'approved_stations' || activeTab === 'suspended_stations') && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(activeTab === 'approved_stations' ? approvedStations : suspendedStations).map(st => (
              <div key={st.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        {st.brand}
                      </span>
                      <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                        st.approvalStatus === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200'
                      }`}>
                        {st.approvalStatus}
                      </span>
                    </div>
                    <h4 className="text-sm font-extrabold text-slate-900 mt-1">{st.name}</h4>
                    <p className="text-xs text-slate-500">{st.address}, {st.city}</p>
                    {st.googlePlaceId && (
                      <p className="text-[11px] font-mono-nums text-slate-400 mt-0.5">Google Place ID: {st.googlePlaceId}</p>
                    )}
                    {st.suspensionReason && st.approvalStatus === 'SUSPENDED' && (
                      <p className="text-xs text-rose-700 mt-1.5"><strong>Suspension Reason:</strong> {st.suspensionReason}</p>
                    )}
                  </div>
                  <Building2 className="w-5 h-5 text-slate-400 shrink-0" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <span className="text-slate-500 font-mono-nums">ID: {st.id}</span>
                  <div className="flex items-center gap-2">
                    {st.applicationId && (
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Eye className="w-3.5 h-3.5" />}
                        onClick={() => handleInspectStationApp(st.applicationId!)}
                      >
                        Inspect App &amp; Docs
                      </Button>
                    )}
                    {st.approvalStatus === 'APPROVED' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<Ban className="w-3.5 h-3.5 text-rose-600" />}
                        onClick={() => {
                          setActionNote('');
                          setActionModalError(null);
                          setActionModal({ type: 'suspend', targetId: st.id, targetName: st.name });
                        }}
                      >
                        Suspend Station
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                        onClick={() => {
                          setActionNote('');
                          setActionModalError(null);
                          setActionModal({ type: 'reinstate', targetId: st.id, targetName: st.name });
                        }}
                      >
                        Reinstate Station
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Complete Application Inspector Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                  {selectedApp.applicationType} · {selectedApp.status}
                </span>
                <h3 className="text-lg font-extrabold">{selectedApp.stationName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-5 text-xs">
              {/* Identity Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div><span className="text-slate-400 block">Application ID</span><strong className="font-mono-nums">{selectedApp.id}</strong></div>
                <div><span className="text-slate-400 block">Submitted Date</span><strong>{new Date(selectedApp.submittedAt).toLocaleString()}</strong></div>
                <div><span className="text-slate-400 block">Owner Name</span><strong>{selectedApp.ownerName}</strong></div>
                <div><span className="text-slate-400 block">Owner Contact</span><strong>{selectedApp.ownerPhone} {selectedApp.ownerEmail ? `· ${selectedApp.ownerEmail}` : ''}</strong></div>
                <div><span className="text-slate-400 block">Station Phone / Email</span><strong>{selectedApp.contactNumber} {selectedApp.officialEmail ? `· ${selectedApp.officialEmail}` : ''}</strong></div>
                <div><span className="text-slate-400 block">GPS Coordinates</span><strong className="font-mono-nums">{selectedApp.latitude}, {selectedApp.longitude}</strong></div>
                <div className="sm:col-span-2"><span className="text-slate-400 block">Full Address</span><strong>{selectedApp.address}, {selectedApp.city} {selectedApp.district} {selectedApp.state} {selectedApp.pincode}</strong></div>
                {selectedApp.googlePlaceId && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block">Google Place ID &amp; Discovery Corrections</span>
                    <strong className="font-mono-nums text-blue-700">{selectedApp.googlePlaceId}</strong>
                    {selectedApp.correctionNotes && (
                      <p className="mt-1 text-slate-700">Corrections noted: {selectedApp.correctionNotes}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Business Details */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1.5">
                <h4 className="font-extrabold text-slate-900">Business &amp; Dealership Verification Info</h4>
                <p>Entity: <strong>{selectedApp.businessDetails?.businessName || 'N/A'}</strong></p>
                <p>PESO License: <strong className="font-mono-nums">{selectedApp.businessDetails?.licenseNumber || 'Not supplied'}</strong> · GSTIN: <strong className="font-mono-nums">{selectedApp.businessDetails?.gstin || 'Not supplied'}</strong> · Dealership Code: <strong className="font-mono-nums">{selectedApp.businessDetails?.dealershipCode || 'Not supplied'}</strong></p>
                <p>Operating Hours: <strong>{selectedApp.openHours}</strong> · Fuels: <strong>{(selectedApp.fuels || []).join(', ')}</strong> · Slot Capacity: <strong>{selectedApp.slotCapacity}</strong></p>
              </div>

              {/* Duplicate Warnings */}
              {selectedApp.duplicateWarnings?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1.5 text-amber-900">
                  <h4 className="font-extrabold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Duplicate Detection Findings
                  </h4>
                  {selectedApp.duplicateWarnings.map((w, i) => (
                    <p key={i}>• [{w.matchType}] {w.message}</p>
                  ))}
                </div>
              )}

              {/* Private Documents */}
              <div className="space-y-2">
                <h4 className="font-extrabold text-slate-900">Submitted Verification Documents ({selectedApp.documents?.length || 0})</h4>
                {docViewError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                    {docViewError}
                  </div>
                )}
                {selectedApp.documents && selectedApp.documents.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedApp.documents.map(doc => (
                      <button
                        key={doc.id}
                        type="button"
                        disabled={docLoadingId === doc.id}
                        onClick={() => handleViewDoc(selectedApp.id, doc)}
                        className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 hover:bg-blue-50 hover:border-blue-300 cursor-pointer text-left disabled:opacity-60"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <div className="min-w-0">
                            <span className="font-bold block text-slate-800">{doc.docType}</span>
                            <span className="text-[11px] text-slate-500 truncate block">{doc.originalFilename}</span>
                          </div>
                        </div>
                        {docLoadingId === doc.id ? (
                          <RefreshCw className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                        ) : (
                          <Eye className="w-4 h-4 text-blue-600 shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500">No private document files uploaded yet.</p>
                )}
              </div>

              {/* Audit History */}
              <div className="space-y-2">
                <h4 className="font-extrabold text-slate-900 flex items-center gap-1.5">
                  <History className="w-4 h-4 text-slate-500" />
                  Verification Audit Trail
                </h4>
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                  {(selectedApp.auditHistory || []).map(h => (
                    <div key={h.id} className="flex items-start justify-between gap-2 pb-2 last:pb-0 border-b last:border-b-0 border-slate-200">
                      <div>
                        <span className="font-bold text-slate-900">{h.action}</span>
                        <span className="text-slate-500 ml-1.5">({h.previousStatus ? `${h.previousStatus} → ` : ''}{h.newStatus}) · Actor: {h.actorRole} ({h.actorUserId})</span>
                        {h.notes && <p className="text-slate-700 mt-0.5">{h.notes}</p>}
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0 font-mono-nums">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer Admin Action Bar */}
            {['PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(selectedApp.status) && (
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {selectedApp.status === 'PENDING_REVIEW' && (
                    <Button size="sm" variant="secondary" disabled={actionBusy} onClick={() => handleStartReview(selectedApp.id)}>
                      Start Review
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setActionNote('');
                      setActionModalError(null);
                      setActionModal({ type: 'request_info', targetId: selectedApp.id, targetName: selectedApp.stationName });
                    }}
                  >
                    Request Additional Information
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    leftIcon={<XCircle className="w-4 h-4 text-rose-600" />}
                    onClick={() => {
                      setActionNote('');
                      setActionModalError(null);
                      setActionModal({ type: 'reject', targetId: selectedApp.id, targetName: selectedApp.stationName });
                    }}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    leftIcon={<CheckCircle2 className="w-4 h-4" />}
                    onClick={() => {
                      setActionNote('');
                      setActionModalError(null);
                      setActionModal({ type: 'approve', targetId: selectedApp.id, targetName: selectedApp.stationName });
                    }}
                  >
                    Approve &amp; Activate Partner
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation & Mandatory Reason Dialog */}
      {actionModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/70 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmAction} className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h4 className="text-base font-extrabold text-slate-900">
              {actionModal.type === 'approve'
                ? 'Confirm Partner Station Approval'
                : actionModal.type === 'reject'
                ? 'Confirm Application Rejection'
                : actionModal.type === 'request_info'
                ? 'Request Additional Documents / Info'
                : actionModal.type === 'suspend'
                ? 'Confirm Station Suspension'
                : 'Confirm Station Reinstatement'}
            </h4>
            <p className="text-xs text-slate-600">
              Station: <strong>{actionModal.targetName}</strong>
              {actionModal.type === 'approve' && ' — This activates booking eligibility and links the verified owner.'}
              {actionModal.type === 'suspend' && ' — New customer bookings will be blocked immediately while preserving historical bookings.'}
            </p>
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {actionModal.type === 'approve' || actionModal.type === 'reinstate'
                  ? 'Review Note (optional)'
                  : 'Reason / Requested Information *'}
              </label>
              <textarea
                rows={3}
                value={actionNote}
                onChange={e => setActionNote(e.target.value)}
                required={actionModal.type !== 'approve' && actionModal.type !== 'reinstate'}
                placeholder="Enter detailed verification note or reason..."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-indigo-600"
              />
            </div>
            {actionModalError && (
              <p className="text-xs text-rose-700 font-semibold">{actionModalError}</p>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setActionModal(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={actionBusy}>
                {actionBusy ? 'Saving...' : 'Confirm Action'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* In-App Private Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-[70] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full h-[88vh] border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300 block">
                  {previewDoc.docType}
                </span>
                <h4 className="text-sm font-bold truncate">{previewDoc.filename}</h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewDoc.url}
                  download={previewDoc.filename}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <a
                  href={previewDoc.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-bold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Tab
                </a>
                <button
                  type="button"
                  onClick={closePreviewDoc}
                  className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  aria-label="Close document preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-3">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.filename}
                  className="max-w-full max-h-full object-contain rounded-xl shadow-md bg-white"
                />
              ) : (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.filename}
                  className="w-full h-full rounded-xl border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

