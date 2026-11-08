import React from 'react';
import { X, CheckCircle2, ArrowLeft } from 'lucide-react';
import { FuelType } from '../../types';
import { storageService } from '../../services/storage';
import { api } from '../../services/api';
import { Button } from '../common/Button';

interface PumpRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const PumpRegistrationModal: React.FC<PumpRegistrationModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [currentStep, setCurrentStep] = React.useState(1);
  const totalSteps = 8;

  // Form states
  const [pumpName, setPumpName] = React.useState('');
  const [brand, setBrand] = React.useState<'HP' | 'IndianOil' | 'Bharat Petroleum' | 'Shell'>('HP');
  const [ownerName, setOwnerName] = React.useState('');
  const [ownerEmail, setOwnerEmail] = React.useState('');
  const [ownerPhone, setOwnerPhone] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [city, setCity] = React.useState('Chennai');
  const [pincode, setPincode] = React.useState('');
  const [operatingHours, setOperatingHours] = React.useState('24 Hours Open');
  const [selectedFuels, setSelectedFuels] = React.useState<FuelType[]>(['petrol', 'diesel']);
  const [dispensersCount, setDispensersCount] = React.useState(4);
  const [bankAccount, setBankAccount] = React.useState('');
  const [ifscCode, setIfscCode] = React.useState('');
  const [upiId, setUpiId] = React.useState('');
  const [gstNumber, setGstNumber] = React.useState('');
  const [licenseNumber, setLicenseNumber] = React.useState('');
  const [isSubmitted, setIsSubmitted] = React.useState(false);

  if (!isOpen) return null;

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
    } else {
      // Submit registration
      const newPumpData = {
        name: pumpName || 'Express Petroleum Forecourt',
        brand,
        address: address || 'Mount Road, Chennai',
        city,
        fuels: selectedFuels,
        phone: ownerPhone || '+91 98401 99999',
        openHours: operatingHours,
      };
      storageService.registerNewPump(newPumpData);

      // Sync with backend API
      api.registerPump({
        ...newPumpData,
        approvalStatus: 'PENDING',
      }).catch(err => console.warn('[PumpRegistration] Backend sync note:', err?.message || err));

      setIsSubmitted(true);
      setTimeout(() => {
        setIsSubmitted(false);
        onSuccess();
        onClose();
      }, 2000);
    }
  };

  const toggleFuel = (f: FuelType) => {
    if (selectedFuels.includes(f)) {
      setSelectedFuels(selectedFuels.filter(item => item !== f));
    } else {
      setSelectedFuels([...selectedFuels, f]);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
      <div className="surface-card w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase font-bold text-blue-700 tracking-wider">Partner Onboarding</span>
            <h2 className="text-base font-bold text-slate-900">Petrol Pump Registration Wizard</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-100 text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="text-slate-600 font-medium">Step {currentStep} of {totalSteps}</span>
          <div className="flex-1 max-w-[200px] bg-slate-200 h-1.5 rounded-full mx-3 overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-full transition-all duration-300"
              style={{ width: `${(currentStep / totalSteps) * 100}%` }}
            />
          </div>
          <span className="text-blue-700 font-bold font-mono-nums">
            {Math.round((currentStep / totalSteps) * 100)}%
          </span>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {isSubmitted ? (
            <div className="text-center py-8 space-y-3">
              <div className="w-14 h-14 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Registration Submitted!</h3>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Your station registration has been submitted under review. The platform admin will verify your license details.
              </p>
              <div className="inline-block px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold uppercase">
                Status: Under Review
              </div>
            </div>
          ) : (
            <>
              {/* Step 1: Pump Details */}
              {currentStep === 1 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 1: Station Details</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Petrol Pump Commercial Name</label>
                    <input
                      type="text"
                      value={pumpName}
                      onChange={(e) => setPumpName(e.target.value)}
                      placeholder="e.g. Apex Fuel Station — Anna Salai"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Oil Brand Affiliation</label>
                    <select
                      value={brand}
                      onChange={(e: any) => setBrand(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="HP">HP (Hindustan Petroleum)</option>
                      <option value="IndianOil">IndianOil (IOCL)</option>
                      <option value="Bharat Petroleum">Bharat Petroleum (BPCL)</option>
                      <option value="Shell">Shell India</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Step 2: Owner Details */}
              {currentStep === 2 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 2: Owner Information</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Dealership Owner / Authorized Manager</label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. R. Subramanian"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">Email Address</label>
                      <input
                        type="email"
                        value={ownerEmail}
                        onChange={(e) => setOwnerEmail(e.target.value)}
                        placeholder="owner@petrolpump.com"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">Phone Number</label>
                      <input
                        type="text"
                        value={ownerPhone}
                        onChange={(e) => setOwnerPhone(e.target.value)}
                        placeholder="+91 98401 23456"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono-nums placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 3: Location */}
              {currentStep === 3 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 3: Station Geographic Location</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Full Postal Address</label>
                    <textarea
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Plot No, Main Road, Area..."
                      rows={2}
                      className="w-full bg-white border border-slate-300 rounded-xl p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">City</label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">Pincode</label>
                      <input
                        type="text"
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value)}
                        placeholder="600040"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 4: Operating Hours */}
              {currentStep === 4 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 4: Operating Hours</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Forecourt Operational Schedule</label>
                    <select
                      value={operatingHours}
                      onChange={(e) => setOperatingHours(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                    >
                      <option value="24 Hours Open">24 Hours Open (Always Open)</option>
                      <option value="05:00 AM – 11:30 PM">05:00 AM – 11:30 PM</option>
                      <option value="06:00 AM – 11:00 PM">06:00 AM – 11:00 PM</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Step 5: Fuel Types & Dispensers */}
              {currentStep === 5 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 5: Fuel Products & Dispensers</h3>
                  <label className="text-xs text-slate-700 font-medium block">Available Fuel Products</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(['petrol', 'diesel', 'premium', 'cng'] as FuelType[]).map(f => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => toggleFuel(f)}
                        className={`p-3 rounded-xl border text-left font-semibold capitalize text-xs transition-all ${
                          selectedFuels.includes(f)
                            ? 'bg-blue-50 border-blue-600 text-blue-700 font-bold'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        ✓ {f}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Number of Multi-Product Dispensers (MPDs)</label>
                    <input
                      type="number"
                      value={dispensersCount}
                      onChange={(e) => setDispensersCount(Number(e.target.value))}
                      className="w-24 bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              {/* Step 6: Bank & UPI Settlement */}
              {currentStep === 6 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 6: Bank & UPI Settlement Details</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">Current Account Number</label>
                    <input
                      type="text"
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value)}
                      placeholder="50200012345678"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">IFSC Code</label>
                      <input
                        type="text"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="HDFC0001234"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 font-mono-nums uppercase focus:outline-none focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-slate-700 font-medium block mb-1">Merchant UPI ID</label>
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="station@hdfcbank"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 7: Documents */}
              {currentStep === 7 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Step 7: Regulatory Compliance</h3>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">PESO Explosive License Number</label>
                    <input
                      type="text"
                      value={licenseNumber}
                      onChange={(e) => setLicenseNumber(e.target.value)}
                      placeholder="PESO/SC/TN/2024/0921"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-700 font-medium block mb-1">GSTIN Number</label>
                    <input
                      type="text"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                      placeholder="33AAACH1234F1Z5"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 font-mono-nums uppercase focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              {/* Step 8: Review & Submit */}
              {currentStep === 8 && (
                <div className="space-y-3 text-xs">
                  <h3 className="text-sm font-bold text-slate-900">Step 8: Review Application</h3>
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Station Name:</span>
                      <strong className="text-slate-900">{pumpName || 'Express Petroleum'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Brand:</span>
                      <strong className="text-blue-700">{brand}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Owner Contact:</span>
                      <strong className="text-slate-900">{ownerPhone || '+91 98401 23456'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Fuels Offered:</span>
                      <strong className="text-emerald-700 capitalize">{selectedFuels.join(', ')}</strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    By submitting, you agree to FuelSlot Forecourt SLA and automated T+1 settlements.
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {!isSubmitted && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
            <button
              onClick={() => {
                if (currentStep > 1) setCurrentStep(currentStep - 1);
                else onClose();
              }}
              className="text-xs text-slate-600 hover:text-slate-900 font-medium flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>

            <Button size="sm" onClick={handleNext}>
              {currentStep === totalSteps ? 'Submit Application' : 'Next Step'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
