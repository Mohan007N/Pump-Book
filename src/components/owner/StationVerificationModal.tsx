import React from 'react';
import {
  X,
  CheckCircle2,
  MapPin,
  AlertTriangle,
  Search,
  Upload,
  FileText,
  ShieldCheck,
  Navigation,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { FuelType, PumpStation, StationApplication, DuplicateMatchWarning } from '../../types';
import { api } from '../../services/api';
import { Button } from '../common/Button';

declare const google: any;

interface StationVerificationModalProps {
  isOpen: boolean;
  initialMode?: 'new' | 'claim';
  initialExternalStation?: PumpStation | null;
  onClose: () => void;
  onSuccess: (createdApp?: StationApplication) => void;
}

interface PendingUploadFile {
  id: string;
  docType: string;
  file: File;
}

const BRAND_OPTIONS = ['HP', 'IndianOil', 'Bharat Petroleum', 'Shell', 'Nayara Energy', 'Jio-bp', 'Independent'];
const DOC_CATEGORIES = [
  { value: 'PESO_LICENSE', label: 'PESO / Petroleum License' },
  { value: 'DEALERSHIP_LETTER', label: 'OMC Dealership / Allotment Letter' },
  { value: 'GST_CERTIFICATE', label: 'GST Registration Certificate' },
  { value: 'OWNER_ID_PROOF', label: 'Owner Aadhaar / PAN ID' },
  { value: 'STATION_PHOTO', label: 'Forecourt / Signage Photo' },
];

export const StationVerificationModal: React.FC<StationVerificationModalProps> = ({
  isOpen,
  initialMode = 'new',
  initialExternalStation = null,
  onClose,
  onSuccess,
}) => {
  const user = api.getStoredUser();
  const [mode, setMode] = React.useState<'new' | 'claim'>(initialExternalStation ? 'claim' : initialMode);

  // Claim external station search
  const [selectedExternal, setSelectedExternal] = React.useState<PumpStation | null>(initialExternalStation);
  const [externalSearchQuery, setExternalSearchQuery] = React.useState('');
  const [externalSearchResults, setExternalSearchResults] = React.useState<PumpStation[]>([]);
  const [isSearchingExternal, setIsSearchingExternal] = React.useState(false);
  const [externalSearchError, setExternalSearchError] = React.useState<string | null>(null);

  // Form fields
  const [stationName, setStationName] = React.useState('');
  const [brand, setBrand] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [area, setArea] = React.useState('');
  const [city, setCity] = React.useState('');
  const [district, setDistrict] = React.useState('');
  const [stateName, setStateName] = React.useState('');
  const [pincode, setPincode] = React.useState('');
  const [latitude, setLatitude] = React.useState('');
  const [longitude, setLongitude] = React.useState('');
  const [contactNumber, setContactNumber] = React.useState(user?.phone || '');
  const [officialEmail, setOfficialEmail] = React.useState('');
  const [ownerName, setOwnerName] = React.useState(user?.name || '');
  const [ownerPhone, setOwnerPhone] = React.useState(user?.phone || '');
  const [ownerEmail, setOwnerEmail] = React.useState(user?.email || '');
  const [openHours, setOpenHours] = React.useState('');
  const [fuels, setFuels] = React.useState<FuelType[]>(['petrol', 'diesel']);
  const [slotCapacity, setSlotCapacity] = React.useState(4);
  const [businessName, setBusinessName] = React.useState('');
  const [gstin, setGstin] = React.useState('');
  const [licenseNumber, setLicenseNumber] = React.useState('');
  const [dealershipCode, setDealershipCode] = React.useState('');
  const [upiId, setUpiId] = React.useState('');
  const [correctionNotes, setCorrectionNotes] = React.useState('');
  const [authorityConfirmed, setAuthorityConfirmed] = React.useState(false);

  // Supporting documents queue
  const [selectedDocType, setSelectedDocType] = React.useState('PESO_LICENSE');
  const [pendingDocs, setPendingDocs] = React.useState<PendingUploadFile[]>([]);

  // Duplicate detection + GPS + Submission state
  const [dupWarnings, setDupWarnings] = React.useState<DuplicateMatchWarning[]>([]);
  const [hasBlockingDup, setHasBlockingDup] = React.useState(false);
  const [blockingDupReason, setBlockingDupReason] = React.useState<string | null>(null);
  const [isCheckingDups, setIsCheckingDups] = React.useState(false);
  const [gpsStatus, setGpsStatus] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [uploadProgressText, setUploadProgressText] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = React.useState<StationApplication | null>(null);

  const mapContainerRef = React.useRef<HTMLDivElement>(null);
  const googleMapRef = React.useRef<any>(null);
  const googleMarkerRef = React.useRef<any>(null);

  const applyExternalStation = React.useCallback((st: PumpStation) => {
    setSelectedExternal(st);
    setMode('claim');
    setStationName(st.name || '');
    setBrand(BRAND_OPTIONS.includes(st.brand) ? st.brand : 'Independent');
    setAddress(st.address || st.area || '');
    setArea(st.area || '');
    const rawParts = (st.address || st.area || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const cleanedParts = [...rawParts];
    if (cleanedParts.length > 1 && /^(india|in)$/i.test(cleanedParts[cleanedParts.length - 1])) {
      cleanedParts.pop();
    }
    let parsedState = st.state || '';
    const pinMatch = (st.address || '').match(/\b\d{6}\b/);
    const parsedPincode = (st as any).pincode || (pinMatch ? pinMatch[0] : '');
    if (cleanedParts.length > 0 && /\d{6}/.test(cleanedParts[cleanedParts.length - 1])) {
      const stateSegment = cleanedParts.pop()!.replace(/\b\d{6}\b/g, '').trim();
      if (!parsedState && stateSegment) parsedState = stateSegment;
    }
    let parsedCity = st.city || '';
    if (!parsedCity && cleanedParts.length > 0) {
      const lastSeg = cleanedParts[cleanedParts.length - 1];
      const earlierSet = new Set(cleanedParts.slice(0, -1).map(x => x.toLowerCase()));
      parsedCity =
        cleanedParts.length >= 2 && earlierSet.has(lastSeg.toLowerCase())
          ? cleanedParts[cleanedParts.length - 2]
          : lastSeg;
    }
    setCity(parsedCity);
    setDistrict((st as any).district || '');
    setStateName(parsedState);
    setPincode(parsedPincode);
    if (st.latitude !== undefined) setLatitude(String(st.latitude));
    if (st.longitude !== undefined) setLongitude(String(st.longitude));
    if (st.phone) setContactNumber(st.phone);
    setBusinessName(st.name || '');
    setSubmitError(null);
    setDupWarnings([]);
    setHasBlockingDup(false);
    setBlockingDupReason(null);
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    setSubmittedApp(null);
    setSubmitError(null);
    setPendingDocs([]);
    setAuthorityConfirmed(false);
    setDupWarnings([]);
    setHasBlockingDup(false);
    setBlockingDupReason(null);
    if (initialExternalStation) {
      applyExternalStation(initialExternalStation);
    } else {
      setMode(initialMode);
      setSelectedExternal(null);
    }
  }, [isOpen, initialMode, initialExternalStation, applyExternalStation]);

  // Interactive Google Maps Pin Picker
  React.useEffect(() => {
    if (!isOpen || submittedApp || !mapContainerRef.current) return;
    if (typeof google === 'undefined' || !google.maps) return;
    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);
    const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
    const center = hasCoords ? { lat: latNum, lng: lngNum } : { lat: 20.5937, lng: 78.9629 };

    if (!googleMapRef.current) {
      const map = new google.maps.Map(mapContainerRef.current, {
        center,
        zoom: hasCoords ? 15 : 5,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      const marker = new google.maps.Marker({
        position: center,
        map,
        draggable: true,
        title: 'Drag to adjust petrol station GPS location',
      });
      marker.addListener('dragend', () => {
        const pos = marker.getPosition();
        if (pos) {
          setLatitude(pos.lat().toFixed(6));
          setLongitude(pos.lng().toFixed(6));
        }
      });
      map.addListener('click', (e: any) => {
        if (e?.latLng) {
          marker.setPosition(e.latLng);
          setLatitude(e.latLng.lat().toFixed(6));
          setLongitude(e.latLng.lng().toFixed(6));
        }
      });
      googleMapRef.current = map;
      googleMarkerRef.current = marker;
    } else {
      googleMapRef.current.panTo(center);
      googleMarkerRef.current?.setPosition(center);
    }
  }, [isOpen, submittedApp, latitude, longitude]);

  if (!isOpen) return null;

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS not supported in this browser.');
      return;
    }
    setGpsStatus('Fetching GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setGpsStatus(`GPS updated (±${Math.round(pos.coords.accuracy)}m)`);
      },
      (err) => {
        setGpsStatus(`GPS error: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSearchExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (externalSearchQuery.trim().length < 2) {
      setExternalSearchError('Enter at least 2 characters (e.g. station name and locality).');
      return;
    }
    setIsSearchingExternal(true);
    setExternalSearchError(null);
    try {
      const latNum = parseFloat(latitude);
      const lngNum = parseFloat(longitude);
      const res = await api.searchDiscoverableStations(
        externalSearchQuery.trim(),
        Number.isFinite(latNum) ? latNum : undefined,
        Number.isFinite(lngNum) ? lngNum : undefined
      );
      setExternalSearchResults(Array.isArray(res?.stations) ? res.stations : []);
      if (!res?.stations?.length) {
        setExternalSearchError(res?.diagnostics?.message || 'No matching stations found via discovery.');
      }
    } catch (err: any) {
      setExternalSearchError(err?.message || 'Unable to search external petrol bunks right now.');
    } finally {
      setIsSearchingExternal(false);
    }
  };

  const runDuplicateCheck = async () => {
    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);
    if (!stationName.trim() || !address.trim() || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setSubmitError('Enter station name, address, and valid GPS coordinates to check for duplicates.');
      return;
    }
    setIsCheckingDups(true);
    setSubmitError(null);
    try {
      const placeId = mode === 'claim' ? (selectedExternal?.googlePlaceId || selectedExternal?.id || null) : null;
      const res = await api.checkStationDuplicates({
        stationName: stationName.trim(),
        address: address.trim(),
        latitude: latNum,
        longitude: lngNum,
        googlePlaceId: placeId,
      });
      setDupWarnings(res.warnings || []);
      setHasBlockingDup(Boolean(res.hasBlockingDuplicate));
      setBlockingDupReason(res.blockingReason || null);
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to verify duplicates right now.');
    } finally {
      setIsCheckingDups(false);
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const valid: PendingUploadFile[] = [];
    for (const f of files) {
      if (f.size > 5 * 1024 * 1024) {
        setSubmitError(`File "${f.name}" exceeds 5 MB limit.`);
        continue;
      }
      valid.push({ id: `${Date.now()}-${Math.random()}`, docType: selectedDocType, file: f });
    }
    setPendingDocs(prev => [...prev, ...valid]);
    e.target.value = '';
  };

  const toggleFuel = (f: FuelType) => {
    setFuels(prev => (prev.includes(f) ? (prev.length > 1 ? prev.filter(x => x !== f) : prev) : [...prev, f]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (mode === 'claim' && !selectedExternal) {
      setSubmitError('Please search and select a Google Places petrol bunk to claim.');
      return;
    }

    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);
    if (!stationName.trim() || !brand.trim() || !address.trim() || !city.trim() || !contactNumber.trim() || !ownerName.trim() || !ownerPhone.trim()) {
      setSubmitError('Please complete all required station, brand, and owner contact fields.');
      return;
    }
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      setSubmitError('Valid latitude and longitude coordinates are required.');
      return;
    }
    if (!authorityConfirmed) {
      setSubmitError('Please check the authorization declaration confirming you are authorized to manage this station.');
      return;
    }

    setIsSubmitting(true);
    setUploadProgressText(null);
    try {
      const payload: Record<string, any> = {
        stationName: stationName.trim(),
        brand,
        address: address.trim(),
        area: (area || city).trim(),
        city: city.trim(),
        district: district.trim(),
        state: stateName.trim(),
        pincode: pincode.trim(),
        latitude: latNum,
        longitude: lngNum,
        contactNumber: contactNumber.trim(),
        officialEmail: officialEmail.trim(),
        ownerName: ownerName.trim(),
        ownerPhone: ownerPhone.trim(),
        ownerEmail: ownerEmail.trim(),
        openHours: openHours.trim(),
        fuels,
        slotCapacity,
        businessName: (businessName || stationName).trim(),
        gstin: gstin.trim(),
        licenseNumber: licenseNumber.trim(),
        dealershipCode: dealershipCode.trim(),
        upiId: upiId.trim(),
        authorityConfirmed: true,
      };

      let created: StationApplication;
      if (mode === 'claim' && selectedExternal) {
        payload.googlePlaceId = selectedExternal.googlePlaceId || selectedExternal.id;
        payload.externalStationId = selectedExternal.id;
        payload.externalSource = selectedExternal.sourceType || 'GOOGLE_PLACES';
        payload.correctionNotes = correctionNotes.trim();
        payload.originalName = selectedExternal.name;
        payload.originalAddress = selectedExternal.address;
        payload.originalLatitude = selectedExternal.latitude;
        payload.originalLongitude = selectedExternal.longitude;
        created = await api.submitExistingStationClaim(payload);
      } else {
        created = await api.submitNewStationRegistration(payload);
      }

      if (pendingDocs.length > 0) {
        for (let i = 0; i < pendingDocs.length; i += 1) {
          const item = pendingDocs[i];
          setUploadProgressText(`Uploading document ${i + 1} of ${pendingDocs.length}: ${item.file.name}`);
          await api.uploadStationDocument(created.id, item.docType, item.file);
        }
      }

      const refreshedList = await api.getMyStationApplications().catch(() => [created]);
      const finalRecord = refreshedList.find(a => a.id === created.id) || created;
      setSubmittedApp(finalRecord);
      onSuccess(finalRecord);
    } catch (err: any) {
      setSubmitError(err?.message || 'Submission failed. Please verify your details and try again.');
    } finally {
      setIsSubmitting(false);
      setUploadProgressText(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl w-full max-w-3xl border border-slate-200 shadow-2xl overflow-hidden my-6 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
              FuelSlot Partner Onboarding
            </span>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'claim' ? 'Claim Existing Petrol Bunk' : 'Register a New Petrol Bunk'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        {!submittedApp && (
          <div className="px-6 pt-4 pb-2 bg-white border-b border-slate-100 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMode('new');
                setSelectedExternal(null);
                setSubmitError(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                mode === 'new'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Register a New Petrol Bunk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('claim');
                setSubmitError(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                mode === 'claim'
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Claim Existing Google Places Station
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {submittedApp ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  {submittedApp.status}
                </span>
                <h3 className="text-xl font-extrabold text-slate-900 pt-2">
                  Application Submitted for Verification
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  Your station will remain unlisted and non-bookable until a FuelSlot Super Admin verifies your ownership documents and approves activation.
                </p>
              </div>

              <div className="max-w-md mx-auto bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Application ID</span>
                  <strong className="font-mono-nums text-slate-900">{submittedApp.id}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Workflow Type</span>
                  <strong className="text-slate-800">{submittedApp.applicationType}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Station</span>
                  <strong className="text-slate-900 truncate max-w-[200px]">{submittedApp.stationName}</strong>
                </div>
                {submittedApp.googlePlaceId && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Google Place ID</span>
                    <strong className="font-mono-nums text-slate-700 truncate max-w-[200px]">{submittedApp.googlePlaceId}</strong>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Submitted At</span>
                  <strong className="text-slate-700">{new Date(submittedApp.submittedAt).toLocaleString()}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Documents Attached</span>
                  <strong className="text-blue-700">{submittedApp.documentCount} file(s)</strong>
                </div>
              </div>

              <Button onClick={onClose}>Back to My Petrol Bunks</Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* External Station Discovery Search (when Claim mode is active) */}
              {mode === 'claim' && (
                <div className="bg-blue-50/60 border border-blue-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                        Step 1: Select Discovered Google Places Station
                      </h3>
                      <p className="text-[11px] text-blue-800 mt-0.5">
                        Google Places data pre-fills station details, but is not proof of ownership. Supporting documents are required.
                      </p>
                    </div>
                  </div>

                  {selectedExternal ? (
                    <div className="bg-white rounded-xl border border-blue-200 p-3 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                            Source: {selectedExternal.sourceType || 'GOOGLE_PLACES'}
                          </span>
                          {(selectedExternal.googlePlaceId || selectedExternal.id) && (
                            <span className="text-[10px] font-mono-nums text-slate-500 truncate max-w-[240px]">
                              Place ID: {selectedExternal.googlePlaceId || selectedExternal.id}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900 truncate">{selectedExternal.name}</p>
                        <p className="text-xs text-slate-600">{selectedExternal.address || selectedExternal.area}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedExternal(null)}
                        className="text-xs font-bold text-blue-700 hover:underline shrink-0 cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={externalSearchQuery}
                            onChange={e => setExternalSearchQuery(e.target.value)}
                            placeholder="Search petrol pump name & area (e.g. IndianOil Tambaram, HP Guindy)..."
                            className="w-full bg-white border border-blue-200 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                          />
                        </div>
                        <Button type="button" size="sm" onClick={handleSearchExternal} disabled={isSearchingExternal}>
                          {isSearchingExternal ? 'Searching...' : 'Search Places'}
                        </Button>
                      </div>
                      {externalSearchError && (
                        <p className="text-xs text-rose-700 font-medium">{externalSearchError}</p>
                      )}
                      {externalSearchResults.length > 0 && (
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 bg-white rounded-xl border border-slate-200">
                          {externalSearchResults.map(st => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => applyExternalStation(st)}
                              className="w-full text-left p-2.5 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">{st.name}</p>
                                <p className="text-[11px] text-slate-500 truncate">{st.address || st.area}</p>
                              </div>
                              <span className="text-[10px] font-bold text-blue-700 shrink-0">Select →</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Station Identity & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Petrol Bunk Name *</label>
                  <input
                    required
                    value={stationName}
                    onChange={e => setStationName(e.target.value)}
                    placeholder="e.g. Sri Venkateswara IndianOil"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Brand / OMC *</label>
                  <select
                    required
                    value={brand}
                    onChange={e => setBrand(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:border-blue-600"
                  >
                    <option value="">Select Brand / OMC</option>
                    {BRAND_OPTIONS.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 block mb-1">Complete Station Address *</label>
                  <input
                    required
                    value={address}
                    onChange={e => setAddress(e.target.value)}
                    placeholder="Plot / Door No, Highway / Main Road, Locality"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">City *</label>
                  <input
                    required
                    value={city}
                    onChange={e => setCity(e.target.value)}
                    placeholder="City"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">District</label>
                  <input
                    value={district}
                    onChange={e => setDistrict(e.target.value)}
                    placeholder="District"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">State *</label>
                  <input
                    required
                    value={stateName}
                    onChange={e => setStateName(e.target.value)}
                    placeholder="State"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">PIN Code *</label>
                  <input
                    required
                    value={pincode}
                    onChange={e => setPincode(e.target.value)}
                    placeholder="6-digit PIN code"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Google Maps Pin Picker & Coordinates */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-blue-600" />
                      Station GPS Location (Click map or drag pin)
                    </h4>
                    {gpsStatus && <span className="text-[11px] text-blue-700 block mt-0.5">{gpsStatus}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUseCurrentGps}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5 text-blue-600" />
                      Use Current GPS
                    </button>
                    <button
                      type="button"
                      onClick={runDuplicateCheck}
                      disabled={isCheckingDups}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-100 flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isCheckingDups ? 'animate-spin' : ''}`} />
                      Check Duplicates
                    </button>
                  </div>
                </div>

                <div
                  ref={mapContainerRef}
                  className="w-full h-44 rounded-xl border border-slate-200 bg-slate-200/70 overflow-hidden"
                />

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Latitude *</label>
                    <input
                      required
                      value={latitude}
                      onChange={e => setLatitude(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono-nums"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">Longitude *</label>
                    <input
                      required
                      value={longitude}
                      onChange={e => setLongitude(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Duplicate Detection Banner */}
              {(dupWarnings.length > 0 || blockingDupReason) && (
                <div className={`rounded-2xl p-4 border text-xs space-y-2 ${hasBlockingDup ? 'bg-rose-50 border-rose-200 text-rose-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                  <div className="flex items-start gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{blockingDupReason || 'Possible matching station detected'}</span>
                  </div>
                  <ul className="space-y-1 pl-6 list-disc">
                    {dupWarnings.map((w, idx) => (
                      <li key={idx}>
                        <strong>{w.name}</strong> ({w.status}{w.distanceKm !== null && w.distanceKm !== undefined ? `, ${w.distanceKm} km away` : ''}) — {w.address}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Owner & Station Contact + Operations */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Station Contact Phone *</label>
                  <input
                    required
                    value={contactNumber}
                    onChange={e => setContactNumber(e.target.value)}
                    placeholder="Enter station phone number"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Official Station Email</label>
                  <input
                    type="email"
                    value={officialEmail}
                    onChange={e => setOfficialEmail(e.target.value)}
                    placeholder="station@company.in"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Owner Full Name *</label>
                  <input
                    required
                    value={ownerName}
                    onChange={e => setOwnerName(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Owner Contact Phone *</label>
                  <input
                    required
                    value={ownerPhone}
                    onChange={e => setOwnerPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Operating Hours</label>
                  <input
                    value={openHours}
                    onChange={e => setOpenHours(e.target.value)}
                    placeholder="06:00 AM - 11:00 PM or 24 Hours Open"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Express Slot Capacity / 15m</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={slotCapacity}
                    onChange={e => setSlotCapacity(Math.max(1, parseInt(e.target.value || '4', 10)))}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Fuel Types */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Available Fuels</label>
                <div className="flex flex-wrap gap-2">
                  {(['petrol', 'diesel', 'premium', 'cng'] as FuelType[]).map(f => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => toggleFuel(f)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize border cursor-pointer ${
                        fuels.includes(f)
                          ? 'bg-blue-600 text-white border-blue-700'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Business & Regulatory Identifiers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Registered Business / Dealership Name</label>
                  <input
                    value={businessName}
                    onChange={e => setBusinessName(e.target.value)}
                    placeholder="Legal entity name"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">PESO Explosive License No.</label>
                  <input
                    value={licenseNumber}
                    onChange={e => setLicenseNumber(e.target.value)}
                    placeholder="Optional license number"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">GSTIN</label>
                  <input
                    value={gstin}
                    onChange={e => setGstin(e.target.value)}
                    placeholder="Optional 15-character GSTIN"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">OMC Dealership / SAP Code</label>
                  <input
                    value={dealershipCode}
                    onChange={e => setDealershipCode(e.target.value)}
                    placeholder="Optional dealership / SAP code"
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {mode === 'claim' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Notes on Corrections to Google Places Info (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={correctionNotes}
                    onChange={e => setCorrectionNotes(e.target.value)}
                    placeholder="Explain any edits made to the discovered station name, address, or pin location..."
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              )}

              {/* Private Ownership Document Upload */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-blue-600" />
                      Supporting Ownership &amp; License Documents (Private Storage)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Accepted: PDF, JPG, PNG, WEBP up to 5 MB each. Stored privately for Super Admin review only.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedDocType}
                    onChange={e => setSelectedDocType(e.target.value)}
                    className="border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white font-semibold"
                  >
                    {DOC_CATEGORIES.map(c => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                  <label className="flex-1 cursor-pointer border border-dashed border-blue-400 bg-blue-50/50 hover:bg-blue-50 rounded-xl px-4 py-2 text-xs font-bold text-blue-700 text-center">
                    + Attach Document File
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      multiple
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>
                </div>

                {pendingDocs.length > 0 && (
                  <div className="space-y-1.5">
                    {pendingDocs.map(doc => (
                      <div key={doc.id} className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-bold text-slate-700 text-[10px] uppercase bg-slate-100 px-1.5 py-0.5 rounded">
                            {doc.docType}
                          </span>
                          <span className="truncate font-medium text-slate-800">{doc.file.name}</span>
                          <span className="text-slate-400 shrink-0">({Math.round(doc.file.size / 1024)} KB)</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingDocs(prev => prev.filter(x => x.id !== doc.id))}
                          className="text-rose-600 font-bold text-xs cursor-pointer ml-2"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Mandatory Authorization Declaration */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={authorityConfirmed}
                  onChange={e => setAuthorityConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-400 text-blue-600"
                />
                <span>
                  <strong className="font-bold text-slate-900">Authorization Declaration:</strong> I confirm that I am the authorized owner or dealer of this petrol bunk and that all submitted documents and location details are genuine. I understand bookings remain disabled until approved by FuelSlot Super Admin.
                </span>
              </label>

              {uploadProgressText && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{uploadProgressText}</span>
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
                  {submitError}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || hasBlockingDup}
                  leftIcon={<ShieldCheck className="w-4 h-4" />}
                >
                  {isSubmitting
                    ? 'Submitting Application...'
                    : mode === 'claim'
                    ? 'Submit Station Claim for Review'
                    : 'Submit Station Registration'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

