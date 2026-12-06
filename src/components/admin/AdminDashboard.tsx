import React from 'react';
import { StationVerificationDashboard } from './StationVerificationDashboard';

/**
 * Unified AdminDashboard entry point.
 * Delegates directly to StationVerificationDashboard so there is a single,
 * backend-persisted Super Admin console without legacy mock fallbacks.
 */
export const AdminDashboard: React.FC<{ onLogout?: () => void }> = ({ onLogout }) => {
  return <StationVerificationDashboard onLogout={onLogout || (() => window.location.assign('/internal/super-admin/login'))} />;
};
