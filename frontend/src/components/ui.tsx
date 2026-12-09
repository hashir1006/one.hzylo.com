import React from "react";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip
} from "chart.js";
import { Bar, Doughnut, Line } from "react-chartjs-2";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Tooltip, Legend, Filler);

export function Modal({
  open,
  title,
  onClose,
  children,
  widthClass = "max-w-xl"
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  widthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className={`w-full ${widthClass} max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl border border-[#ececec]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ececec] px-5 py-3.5">
          <h3 className="text-base font-semibold text-[#1d1b20]">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            <span className="material-icons">close</span>
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  onClose,
  children,
  widthClass = "max-w-4xl"
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  widthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <div
        className={`h-full w-full ${widthClass} overflow-y-auto bg-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#ececec] bg-white px-6 py-4">
          <h3 className="text-base font-semibold">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            <span className="material-icons">close</span>
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function StatusBadge({ label, color }: { label: string; color?: string }) {
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-[#1d1b20]"
      style={{ backgroundColor: color || "#E6E6E6" }}
    >
      {label}
    </span>
  );
}

export function PlanGate({
  requiredPlan,
  featureTitle,
  subtitle,
  bullets,
  children
}: {
  requiredPlan: "Professional" | "Enterprise";
  featureTitle: string;
  subtitle: string;
  bullets?: string[];
  children: React.ReactNode;
}) {
  const { user, refreshUser } = useAuth();
  const plan = user?.organizationPlan || "Enterprise";
  const rank = { Growth: 1, Professional: 2, Enterprise: 3 };

  if (rank[plan] >= rank[requiredPlan]) {
    return <>{children}</>;
  }

  const upgradeLocal = async () => {
    await api("/coreapi/organization/plan", { method: "PATCH", body: JSON.stringify({ plan: "Enterprise" }) });
    await refreshUser();
  };

  if (requiredPlan === "Enterprise") {
    return (
      <div className="card-surface mx-auto mt-8 max-w-4xl p-10">
        <div className="grid gap-8 md:grid-cols-2 items-center">
          <div>
            <span className="inline-block rounded-full bg-[#fee1e3] px-3 py-1 text-xs font-bold tracking-wide text-[#fc5e6a]">
              ENTERPRISE FEATURE
            </span>
            <h2 className="mt-3 text-2xl font-bold text-[#1d1b20]">{featureTitle}</h2>
            <p className="mt-2 text-sm text-gray-600">{subtitle}</p>
            {bullets && (
              <ul className="mt-4 grid grid-cols-2 gap-2 text-sm text-gray-700">
                {bullets.map((b) => (
                  <li key={b} className="flex items-center gap-1.5">
                    <span className="material-icons text-[#34c759] !text-base">check_circle</span>
                    {b}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-600">
              <span className="rounded-full bg-[#f3f3f3] px-3 py-1">⭐ Loved by 2,000+ teams</span>
              <span className="rounded-full bg-[#f3f3f3] px-3 py-1">🚀 Boost productivity by 40%</span>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={upgradeLocal}
                className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                View plans
              </button>
              <button onClick={upgradeLocal} className="btn-primary px-5 py-2 text-sm">
                🚀 Upgrade (Unlock on Localhost)
              </button>
            </div>
          </div>
          <div className="flex items-center justify-center rounded-xl bg-[#f3f3f3] p-8">
            <span className="material-icons !text-7xl text-[#fc5e6a]">workspace_premium</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="card-surface mx-auto mt-10 max-w-xl p-10 text-center">
      <span className="material-icons !text-5xl text-[#fc5e6a]">lock_open</span>
      <h2 className="mt-3 text-xl font-bold tracking-wide">UPGRADE PLAN</h2>
      <p className="mt-2 text-sm text-gray-600">
        This feature is only available on Professional &amp; Enterprise Plans. Upgrade your plan to use this feature.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <a href="tel:+919667413741" className="btn-outline-primary px-4 py-2 text-sm">
          +91-9667413741
        </a>
        <button onClick={upgradeLocal} className="btn-primary px-5 py-2 text-sm">
          Upgrade Now
        </button>
      </div>
    </div>
  );
}

export function BusinessProfileGate({
  profileCompleted,
  children
}: {
  profileCompleted: boolean;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();
  if (profileCompleted) return <>{children}</>;
  return (
    <div className="card-surface mx-auto mt-10 max-w-lg p-10 text-center">
      <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full bg-[#fee1e3]">
        <span className="material-icons !text-5xl text-[#fc5e6a]">storefront</span>
      </div>
      <h2 className="mt-5 text-xl font-bold text-[#1d1b20]">Setup your business profile!</h2>
      <p className="mt-2 text-sm text-gray-600">
        Get discovered by more customers and grow your business by setting up your business profile today.
      </p>
      <button onClick={() => navigate("/business-profile/setup")} className="btn-primary mt-6 px-6 py-2.5 text-sm">
        Setup Now
      </button>
    </div>
  );
}

export function ChartCard({
  title,
  type,
  labels,
  datasets,
  rightSlot
}: {
  title: string;
  type: "bar" | "line" | "doughnut";
  labels: string[];
  datasets: any[];
  rightSlot?: React.ReactNode;
}) {
  const data = { labels, datasets };
  const options: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { position: "bottom" } }
  };
  return (
    <div className="card-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-semibold text-[#1d1b20]">{title}</h4>
        {rightSlot}
      </div>
      <div className="h-60">
        {type === "bar" && <Bar data={data} options={options} />}
        {type === "line" && <Line data={data} options={options} />}
        {type === "doughnut" && <Doughnut data={data} options={options} />}
      </div>
    </div>
  );
}
