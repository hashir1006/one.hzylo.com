import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import { Layout } from "./components/Layout";
import { LoginPage, PublicFormPage } from "./pages/LoginAndForms";
import { DashboardPage } from "./pages/DashboardPage";
import { AddLeadPage, FollowUpsPage, LeadInsightsPage, LeadsPage } from "./pages/SalesPages";
import { LeadWorkspacePage } from "./pages/LeadWorkspacePage";
import { AddProjectPage, MeasurementSheetPage, ProjectInsightsPage, ProjectsPage, TasksPage } from "./pages/ExecutionAndTasksPages";
import { CommunicationPage, QuotationsPage } from "./pages/QuotationsAndCommPages";
import { FinanceApprovalsPage, InvoicesPage, LedgerPage, PaymentsPage, PettyFinancePage } from "./pages/FinancePages";
import {
  AddVendorPage,
  BusinessProfileSetupPage,
  CustomerRequestsPage,
  FindSuppliersPage,
  InventoryPage,
  OrderManagementPage,
  ProcurementPage,
  VendorsPage
} from "./pages/OperationsPages";
import {
  AttendancePage,
  DrivePage,
  InspirationsPage,
  OrganizationsPage,
  ProfilePage,
  ReportsPage,
  SettingsPage,
  SupportPage,
  VirtualTourPage
} from "./pages/DesignersHrAdminOthersPages";
import { AddRolePage, UsersPage } from "./pages/UsersAndRolesPages";

function Protected({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center text-sm text-gray-500">Loading Hzylo One...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/vendor" element={<LoginPage vendorMode />} />
          <Route path="/form/lead/:formId" element={<PublicFormPage type="LEAD" />} />
          <Route path="/form/vendor/:formId" element={<PublicFormPage type="VENDOR" />} />

          <Route
            path="/"
            element={
              <Protected>
                <Layout />
              </Protected>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="organization" element={<OrganizationsPage />} />

            <Route path="leadListing" element={<LeadsPage />} />
            <Route path="leadConfig/:id" element={<LeadWorkspacePage />} />
            <Route path="addLead" element={<AddLeadPage />} />
            <Route path="leadInsights" element={<LeadInsightsPage />} />
            <Route path="followups/list" element={<FollowUpsPage />} />
            <Route path="my-sales" element={<LeadsPage workspace />} />

            <Route path="projects" element={<ProjectsPage />} />
            <Route path="addProject" element={<AddProjectPage />} />
            <Route path="project-insights" element={<ProjectInsightsPage />} />
            <Route path="measurement-sheet" element={<MeasurementSheetPage />} />

            <Route path="tasks/my-works/board" element={<TasksPage mode="my" />} />
            <Route path="tasks/all-works/dashboard" element={<TasksPage mode="all" />} />
            <Route path="tasks/approvals/list" element={<TasksPage mode="reviews" />} />

            <Route path="quotations" element={<QuotationsPage />} />
            <Route path="quotations/:quoteId" element={<QuotationsPage />} />
            <Route path="communication" element={<CommunicationPage channel="hzylochat" />} />
            <Route path="whatsapp-chat" element={<CommunicationPage channel="whatsapp" />} />

            <Route path="invoiceManager" element={<InvoicesPage />} />
            <Route path="petty-finance" element={<PettyFinancePage />} />
            <Route path="finance-approvals" element={<FinanceApprovalsPage />} />
            <Route path="payments" element={<PaymentsPage />} />
            <Route path="account-payables" element={<LedgerPage mode="payables" />} />
            <Route path="account-receivables" element={<LedgerPage mode="receivables" />} />
            <Route path="tds-deductions" element={<LedgerPage mode="tds" />} />

            <Route path="material-request" element={<ProcurementPage tab="requests" />} />
            <Route path="request-for-quotation" element={<ProcurementPage tab="rfq" />} />
            <Route path="purchase-orders" element={<ProcurementPage tab="orders" />} />
            <Route path="deliveries" element={<ProcurementPage tab="deliveries" />} />
            <Route path="inventory-management" element={<InventoryPage />} />

            <Route path="response-to-quotation" element={<OrderManagementPage mode="responses" />} />
            <Route path="sales-orders" element={<OrderManagementPage mode="orders" />} />
            <Route path="vendorListing" element={<VendorsPage />} />
            <Route path="addVendor" element={<AddVendorPage />} />
            <Route path="business-profiles" element={<FindSuppliersPage />} />
            <Route path="business-profile/setup" element={<BusinessProfileSetupPage />} />
            <Route path="customer-request" element={<CustomerRequestsPage />} />

            <Route path="inspirations/list" element={<InspirationsPage />} />
            <Route path="virtual-tour" element={<VirtualTourPage />} />

            <Route path="attendance/dashboard" element={<AttendancePage mode="my" />} />
            <Route path="attendance/report" element={<AttendancePage mode="admin" />} />
            <Route path="attendance/live-dashboard" element={<AttendancePage mode="live" />} />

            <Route path="componentConfig" element={<SettingsPage />} />
            <Route path="userActivation" element={<UsersPage />} />
            <Route path="addRole" element={<AddRolePage />} />
            <Route path="reports" element={<ReportsPage />} />
            <Route path="drive" element={<DrivePage />} />
            <Route path="myProfile" element={<ProfilePage />} />
            <Route path="support" element={<SupportPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
