import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "@/hooks/use-theme";
import { DashboardProvider } from "@/contexts/DashboardContext";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/auth/ProtectedRoute";
import Index from "./pages/Index";
import EvolutionLab from "./pages/EvolutionLab";
import Login from "./pages/Login";
import ExecutiveDashboard from "./pages/ExecutiveDashboard";
import PillarChampionsDashboard from "./pages/PillarChampionsDashboard";
import HealthcareDashboard from "./pages/HealthcareDashboard";
import HealthcareAnalysisReport from "./pages/HealthcareAnalysisReport";
import AdminPanel from "./pages/AdminPanel";
import Hub from "./pages/Hub";
import LogoutPage from "./pages/Logout";
import NotFound from "./pages/NotFound";
import { lazy, Suspense } from "react";
import { isPreviewHost } from "./lib/preview-host";

// SP Hub 2.0 staging area: synthetic data only, registered on preview hosts only (never on the published site).
// import.meta.env.DEV is false in every published build, so the bundler drops the staging code entirely there.
const StagingApp = import.meta.env.DEV ? lazy(() => import("./staging/StagingApp")) : null;

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={0}>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/logout" element={<LogoutPage />} />
              {/* Root redirect — ProtectedRoute handles role-based redirect */}
              <Route path="/" element={
                <ProtectedRoute>
                  <></>
                </ProtectedRoute>
              } />
              {/* SP Hub home page: workspace entry points for the signed-in person (navigation only, no data) */}
              <Route path="/hub" element={
                <ProtectedRoute>
                  <Hub />
                </ProtectedRoute>
              } />
              {/* University executive dashboard */}
              <Route path="/university" element={
                <ProtectedRoute>
                  <DashboardProvider>
                    <ExecutiveDashboard />
                  </DashboardProvider>
                </ProtectedRoute>
              } />
              {/* Pillar Champions dashboard */}
              <Route path="/pillars" element={
                <ProtectedRoute>
                  <DashboardProvider>
                    <PillarChampionsDashboard />
                  </DashboardProvider>
                </ProtectedRoute>
              } />
              {/* Unit dashboards */}
              <Route path="/units/:unitCode" element={
                <ProtectedRoute>
                  <DashboardProvider>
                    <Index />
                  </DashboardProvider>
                </ProtectedRoute>
              } />
              <Route path="/units/:unitCode/evolution-lab" element={
                <ProtectedRoute>
                  <DashboardProvider>
                    <EvolutionLab />
                  </DashboardProvider>
                </ProtectedRoute>
              } />
              {/* Legacy route redirect */}
              <Route path="/unit/:unitId" element={<LegacyUnitRedirect />} />
              <Route path="/unit/:unitId/*" element={<LegacyUnitRedirect />} />
              {/* Healthcare Strategic Plan dashboard (prototype) */}
              <Route path="/healthcare" element={
                <ProtectedRoute>
                  <HealthcareDashboard />
                </ProtectedRoute>
              } />
              {/* Admin */}
              <Route path="/admin" element={
                <ProtectedRoute>
                  <AdminPanel />
                </ProtectedRoute>
              } />
              <Route path="/admin/healthcare-analysis" element={
                <ProtectedRoute>
                  <HealthcareAnalysisReport />
                </ProtectedRoute>
              } />
              {StagingApp && isPreviewHost() && <Route path="/staging/*" element={<Suspense fallback={null}><StagingApp /></Suspense>} />}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

// Legacy /unit/:unitId → /units/:unitCode redirect
function LegacyUnitRedirect() {
  const params = new URL(window.location.href);
  const path = params.pathname.replace(/^\/unit\//, '/units/');
  return <Navigate to={path} replace />;
}


export default App;
