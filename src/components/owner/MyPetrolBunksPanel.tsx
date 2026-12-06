import React from 'react';
import {
  Building2,
  Plus,
  Search,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FileText,
  Upload,
  Eye,
  History,
  MapPin,
  RefreshCw,
  Download,
  ExternalLink,
  X,
} from 'lucide-react';
import { PumpStation, StationApplication, StationDocumentItem } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface MyPetrolBunksPanelProps {
  applications: StationApplication[];
  stations: PumpStation[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenNewRegistration: () => void;
  onOpenClaimExisting: () => void;
  onSelectStation?: (pumpId: string) => void;
}

const STATUS_META: Record<string, { label: string; desc: string; badgeClass: string }> = {
  PENDING_REVIEW: {
    label: 'PENDING_REVIEW',
    desc: 'PENDING_REVIEW – Waiting for FuelSlot verification.',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  UNDER_REVIEW: {
    label: 'UNDER_REVIEW',
    desc: 'UNDER_REVIEW – Our team is reviewing your documents.',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  ADDITIONAL_INFORMATION_REQUIRED: {
    label: 'ADDITIONAL_INFORMATION_REQUIRED',
    desc: 'ADDITIONAL_INFORMATION_REQUIRED – Please submit the requested documents.',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  APPROVED: {
    label: 'APPROVED',
    desc: 'APPROVED – Your petrol bunk is now an active FuelSlot partner.',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  REJECTED: {
    label: 'REJECTED',
    desc: 'REJECTED – View the reason and submit a fresh application if eligible.',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  WITHDRAWN: {
    label: 'WITHDRAWN',
    desc: 'WITHDRAWN – Application cancelled by owner.',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const MyPetrolBunksPanel: React.FC<MyPetrolBunksPanelProps> = ({
  applications,
  stations,
  isLoading,
  onRefresh,
  onOpenNewRegistration,
  onOpenClaimExisting,
  onSelectStation,
}) => {
  const [filterTab, setFilterTab] = React.useState<'all' | 'NEW_REGISTRATION' | 'EXISTING_STATION_CLAIM' | 'APPROVED'>('all');
  const [expandedHistoryId, setExpandedHistoryId] = React.useState<string | null>(null);
  const [resubmitId, setResubmitId] = React.useState<string | null>(null);
  const [resubmitNotes, setResubmitNotes] = React.useState('');
  const [resubmitBusy, setResubmitBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [uploadingAppId, setUploadingAppId] = React.useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = React.useState<{
    url: string;
    filename: string;
    mimeType: string;
    docType: string;
  } | null>(null);

  const filteredApps = React.useMemo(() => {
    return applications.filter(app => {
      if (filterTab === 'NEW_REGISTRATION') return app.applicationType === 'NEW_REGISTRATION';
      if (filterTab === 'EXISTING_STATION_CLAIM') return app.applicationType === 'EXISTING_STATION_CLAIM';
      if (filterTab === 'APPROVED') return app.status === 'APPROVED';
      return true;
    });
  }, [applications, filterTab]);

  const handleViewDoc = async (applicationId: string, doc: StationDocumentItem) => {
    setActionError(null);
    try {
      const url = await api.fetchPrivateDocumentBlobUrl(applicationId, doc.id);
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
      setActionError(err?.message || 'Unable to open document.');
    }
  };

  const handleUploadExtraDoc = async (applicationId: string, file: File | undefined) => {
    if (!file) return;
    setActionError(null);
    setUploadingAppId(applicationId);
    try {
      await api.uploadStationDocument(applicationId, 'ADDITIONAL_INFO', file);
      onRefresh();
    } catch (err: any) {
      setActionError(err?.message || 'Document upload failed.');
    } finally {
      setUploadingAppId(null);
    }
  };

  const handleResubmitSubmit = async (e: React.FormEvent, appId: string) => {
    e.preventDefault();
    if (!resubmitNotes.trim()) {
      setActionError('Please describe the additional information or documents provided.');
      return;
    }
    setActionError(null);
    setResubmitBusy(true);
    try {
      await api.resubmitStationApplication(appId, { responseNotes: resubmitNotes.trim() });
      setResubmitId(null);
      setResubmitNotes('');
      onRefresh();
    } catch (err: any) {
      setActionError(err?.message || 'Failed to submit additional information.');
    } finally {
      setResubmitBusy(false);
    }
  };

  const handleWithdraw = async (appId: string) => {
    setActionError(null);
    try {
      await api.withdrawStationApplication(appId, 'Withdrawn by applicant owner');
      onRefresh();
    } catch (err: any) {
      setActionError(err?.message || 'Unable to withdraw application.');
    }
  };

  const approvedStationsCount = stations.filter(s => s.approvalStatus === 'APPROVED').length;
  const pendingCount = applications.filter(a => ['PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(a.status)).length;
  const actionRequiredCount = applications.filter(a => a.status === 'ADDITIONAL_INFORMATION_REQUIRED').length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700 block">
            Owner Verification Center
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5">
            My Petrol Bunks &amp; Applications
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Register a new petrol bunk, claim your existing Google Places station, track Super Admin verification, and upload documents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" variant="outline" onClick={onRefresh} leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}>
            Refresh
          </Button>
          <Button size="sm" variant="secondary" onClick={onOpenClaimExisting} leftIcon={<Search className="w-4 h-4" />}>
            Claim Existing Petrol Bunk
          </Button>
          <Button size="sm" onClick={onOpenNewRegistration} leftIcon={<Plus className="w-4 h-4" />}>
            Register a New Petrol Bunk
          </Button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Active Partners</span>
          <span className="text-2xl font-black text-emerald-700 font-mono-nums mt-1 block">{approvedStationsCount}</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">In Verification Queue</span>
          <span className="text-2xl font-black text-blue-700 font-mono-nums mt-1 block">{pendingCount}</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Action Required</span>
          <span className="text-2xl font-black text-orange-600 font-mono-nums mt-1 block">{actionRequiredCount}</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[11px] font-bold uppercase text-slate-400 block">Total Applications</span>
          <span className="text-2xl font-black text-slate-900 font-mono-nums mt-1 block">{applications.length}</span>
        </div>
      </div>

      {actionError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="font-bold ml-3 cursor-pointer">✕</button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'all', label: `All (${applications.length})` },
          { id: 'NEW_REGISTRATION', label: 'New Registrations' },
          { id: 'EXISTING_STATION_CLAIM', label: 'Existing Claims' },
          { id: 'APPROVED', label: 'Approved' },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterTab(t.id as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap cursor-pointer ${
              filterTab === t.id
                ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Applications List */}
      {filteredApps.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900">No Station Applications Yet</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Register a brand-new petrol bunk or claim an existing station already discovered on Google Maps to become a verified FuelSlot partner.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <Button size="sm" variant="secondary" onClick={onOpenClaimExisting}>Claim Existing Station</Button>
            <Button size="sm" onClick={onOpenNewRegistration}>Register New Station</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredApps.map(app => {
            const meta = STATUS_META[app.status] || STATUS_META.PENDING_REVIEW;
            const isEditable = ['PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'].includes(app.status);
            const showHistory = expandedHistoryId === app.id;

            return (
              <div key={app.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono-nums font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        {app.id}
                      </span>
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {app.applicationType === 'EXISTING_STATION_CLAIM' ? 'Existing Station Claim' : 'New Registration'}
                      </span>
                      <span className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 pt-1">
                      {app.stationName} <span className="text-xs font-bold text-slate-500">({app.brand})</span>
                    </h3>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{app.address}, {app.city}{app.pincode ? ` - ${app.pincode}` : ''}</span>
                    </p>
                    {app.googlePlaceId && (
                      <p className="text-[11px] font-mono-nums text-slate-500">
                        Google Place ID: {app.googlePlaceId}
                      </p>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 sm:text-right shrink-0 space-y-1">
                    <span className="block">Submitted: {new Date(app.submittedAt).toLocaleString()}</span>
                    {app.stationId && app.status === 'APPROVED' && onSelectStation && (
                      <Button size="sm" onClick={() => onSelectStation(app.stationId!)}>
                        Manage Active Station →
                      </Button>
                    )}
                  </div>
                </div>

                {/* Human-readable Next Action Banner */}
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                  app.status === 'APPROVED'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : app.status === 'REJECTED'
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : app.status === 'ADDITIONAL_INFORMATION_REQUIRED'
                    ? 'bg-orange-50 border-orange-200 text-orange-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}>
                  {app.status === 'APPROVED' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : app.status === 'REJECTED' ? (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : app.status === 'ADDITIONAL_INFORMATION_REQUIRED' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold">{meta.desc}</p>
                    {app.additionalInfoRequest && app.status === 'ADDITIONAL_INFORMATION_REQUIRED' && (
                      <p className="text-xs"><strong>Admin Request:</strong> {app.additionalInfoRequest}</p>
                    )}
                    {app.rejectionReason && app.status === 'REJECTED' && (
                      <p className="text-xs"><strong>Rejection Reason:</strong> {app.rejectionReason}</p>
                    )}
                    {app.reviewNotes && app.status !== 'REJECTED' && app.status !== 'ADDITIONAL_INFORMATION_REQUIRED' && (
                      <p className="text-xs opacity-90"><strong>Review Note:</strong> {app.reviewNotes}</p>
                    )}
                  </div>
                </div>

                {/* Documents Attached & Private Upload */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      Documents ({app.documents?.length || 0})
                    </span>
                    {isEditable && (
                      <label className="px-3 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold hover:bg-blue-100 cursor-pointer flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingAppId === app.id ? 'Uploading...' : 'Upload Document'}</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          onChange={e => {
                            handleUploadExtraDoc(app.id, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                  {app.documents && app.documents.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {app.documents.map(doc => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleViewDoc(app.id, doc)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-blue-600" />
                          <span className="font-semibold">{doc.docType}:</span>
                          <span className="truncate max-w-[140px]">{doc.originalFilename}</span>
                          <Eye className="w-3 h-3 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Resubmit Additional Information Form */}
                {app.status === 'ADDITIONAL_INFORMATION_REQUIRED' && (
                  resubmitId === app.id ? (
                    <form onSubmit={e => handleResubmitSubmit(e, app.id)} className="bg-orange-50/70 border border-orange-200 rounded-xl p-3.5 space-y-2.5">
                      <label className="text-xs font-bold text-orange-900 block">
                        Response Details for Super Admin Verification *
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={resubmitNotes}
                        onChange={e => setResubmitNotes(e.target.value)}
                        placeholder="Describe uploaded documents or clarify ownership/dealership details..."
                        className="w-full bg-white border border-orange-300 rounded-lg px-3 py-2 text-xs"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <Button type="button" size="sm" variant="outline" onClick={() => setResubmitId(null)}>
                          Cancel
                        </Button>
                        <Button type="submit" size="sm" disabled={resubmitBusy}>
                          {resubmitBusy ? 'Submitting...' : 'Resubmit for Verification'}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <Button size="sm" onClick={() => setResubmitId(app.id)}>
                      Submit Requested Information
                    </Button>
                  )
                )}

                {/* Footer Controls: Audit History & Withdraw */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => setExpandedHistoryId(showHistory ? null : app.id)}
                    className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>{showHistory ? 'Hide Review History' : `View Application History (${app.auditHistory?.length || 0})`}</span>
                  </button>

                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => handleWithdraw(app.id)}
                      className="text-rose-600 hover:underline font-semibold cursor-pointer"
                    >
                      Withdraw Application
                    </button>
                  )}
                </div>

                {showHistory && app.auditHistory && app.auditHistory.length > 0 && (
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2 text-xs">
                    {app.auditHistory.map(item => (
                      <div key={item.id} className="flex items-start justify-between gap-3 pb-2 last:pb-0 border-b last:border-b-0 border-slate-200/80">
                        <div>
                          <span className="font-bold text-slate-800">{item.action}</span>
                          <span className="text-slate-500 ml-1.5">
                            ({item.previousStatus ? `${item.previousStatus} → ` : ''}{item.newStatus})
                          </span>
                          {item.notes && <p className="text-slate-600 mt-0.5">{item.notes}</p>}
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0 font-mono-nums">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-[70] bg-slate-900/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full h-[88vh] border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-300 block">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Tab
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (previewDoc.url) URL.revokeObjectURL(previewDoc.url);
                    setPreviewDoc(null);
                  }}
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

