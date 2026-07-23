import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import Layout from './components/Layout.jsx';

import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import Dashboard from './pages/Dashboard.jsx';
import InsuranceHub from './pages/InsuranceHub.jsx';
import PolicyDetail from './pages/PolicyDetail.jsx';
import SuggestionEngine from './pages/SuggestionEngine.jsx';
import ComparisonMatrix from './pages/ComparisonMatrix.jsx';
import EnquiryCenter from './pages/EnquiryCenter.jsx';
import FindCare from './pages/FindCare.jsx';
import MedicalRecords from './pages/MedicalRecords.jsx';
import FamilyVault from './pages/FamilyVault.jsx';
import HealthMonitoring from './pages/HealthMonitoring.jsx';
import SharedView from './pages/SharedView.jsx';
import Chatbot from './pages/Chatbot.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10 text-center text-slate-400">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/shared/:token" element={<SharedView />} />

      <Route path="/" element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="insurance" element={<InsuranceHub />} />
        <Route path="insurance/policy/:id" element={<PolicyDetail />} />
        <Route path="insurance/suggestions" element={<SuggestionEngine />} />
        <Route path="insurance/compare" element={<ComparisonMatrix />} />
        <Route path="insurance/enquiries" element={<EnquiryCenter />} />
        <Route path="chat" element={<Chatbot />} />
        <Route path="find-care" element={<FindCare />} />
        <Route path="records" element={<MedicalRecords />} />
        <Route path="family" element={<FamilyVault />} />
        <Route path="monitoring" element={<HealthMonitoring />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
