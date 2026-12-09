import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Modal } from "../components/ui";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg className="h-4 w-4 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.08c-.24.68-1.4 1.3-1.95 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.32-1.72-.63-3.03-1.31-5.01-4.38-5.16-4.58-.15-.2-1.23-1.64-1.23-3.12 0-1.48.78-2.21 1.05-2.51.28-.3.6-.38.8-.38.2 0 .4 0 .58.01.19.01.44-.07.69.53.25.6.86 2.08.93 2.23.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.18-.32.39-.45.52-.15.15-.31.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.13.66-.08.18-.2.75-.88.95-1.18.2-.3.4-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.07.12.07.72-.17 1.4Z" />
    </svg>
  );
}

export function LoginPage({ vendorMode = false }: { vendorMode?: boolean }) {
  const { setAuthSession } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("admin@one.hzylo.local");
  const [password, setPassword] = useState("hzylo123");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("+919800000001");
  const [otp, setOtp] = useState("123456");
  const [tempToken, setTempToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoName, setDemoName] = useState("");
  const [demoPhone, setDemoPhone] = useState("");
  const [demoEmail, setDemoEmail] = useState("");
  const [demoCompany, setDemoCompany] = useState("");
  const [demoDone, setDemoDone] = useState("");

  const [plansOpen, setPlansOpen] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState<"email" | "password" | "help" | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const payload = tab === "email" ? { email, password } : { phone, otp };
      const res = await api<any>("/auth/login", { method: "POST", body: JSON.stringify(payload) });
      if (res.requires_2fa) {
        setTempToken(res.temp_token);
      } else {
        await setAuthSession(res.token);
        navigate(vendorMode ? "/vendorListing" : "/dashboard");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handle2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      const res = await api<any>("/auth/2fa/verify", {
        method: "POST",
        body: JSON.stringify({ code: totpCode, temp_token: tempToken })
      });
      await setAuthSession(res.token);
      navigate(vendorMode ? "/vendorListing" : "/dashboard");
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleGoogle = async () => {
    setError("");
    const res = await api<any>("/auth/google", {
      method: "POST",
      body: JSON.stringify({ email: "admin@one.hzylo.local", name: "BHUSHAN Dehadray" })
    });
    await setAuthSession(res.token);
    navigate(vendorMode ? "/vendorListing" : "/dashboard");
  };

  const submitBookDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    await api("/auth/public-form/LEAD/makemyinteriors71", {
      method: "POST",
      body: JSON.stringify({
        client_name: demoName,
        phone: demoPhone,
        email: demoEmail,
        project_name: demoCompany || `${demoName} Demo Request`,
        comment: "Booked demo from one.hzylo landing screen"
      })
    });
    setDemoDone("Demo booked! Saved as a new lead in your Make My Interiors workspace.");
  };

  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[59%_41%]">
      {/* Left Coral-Red Showcase Panel matching one.dzylo.com/login */}
      <div
        className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:px-10 lg:py-8"
        style={{
          background: "linear-gradient(135deg, #f3626c 0%, #ea4b57 48%, #de3545 100%)"
        }}
      >
        <div
          className="pointer-events-none absolute -right-28 top-1/4 h-[420px] w-[420px] rounded-full opacity-20"
          style={{ background: "radial-gradient(circle, rgba(255,255,255,0.45) 0%, transparent 70%)" }}
        />
        <div className="pointer-events-none absolute -bottom-24 right-8 h-72 w-72 rounded-full border border-white/15" />
        <div className="pointer-events-none absolute -bottom-10 right-24 h-44 w-44 rounded-full border border-white/15" />
        <div className="pointer-events-none absolute bottom-0 left-6 select-none text-[130px] font-black leading-none tracking-tight text-white/[0.06]">
          HZYLO
        </div>

        <div className="relative z-10">
          <p className="text-xl font-medium tracking-tight text-white">Welcome to Hzylo!</p>
          <h1 className="mt-10 max-w-2xl text-3xl font-extrabold uppercase italic leading-[1.2] tracking-tight text-white xl:text-[38px]">
            ONE PLATFORM FOR
            <br />
            INVENTORY, PROCUREMENT, AND
            <br />
            AUTOMATION.
          </h1>
        </div>

        <div className="relative z-10 max-w-[650px] rounded-[28px] bg-[#9b1b27]/40 p-7 text-white backdrop-blur-sm">
          <p className="max-w-lg text-xl font-medium leading-snug">
            Streamline expenses effortlessly with our all-in-one Expense Management feature.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[240px] rounded-full border border-white/55 px-5 py-2.5 text-xs leading-relaxed text-white/95">
              Seamless progress tracking and personalized selection, empower your company with our Client App.
            </div>
            <button
              type="button"
              onClick={() => {
                setDemoDone("");
                setDemoModalOpen(true);
              }}
              className="rounded-full bg-white px-6 py-3 text-xs font-bold uppercase tracking-wide text-[#e03848] shadow-sm transition hover:bg-white/90"
            >
              BOOK DEMO
            </button>
          </div>
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#f5f5f5] p-6 sm:p-10">
        {/* Compact mobile banner when viewport < lg */}
        <div className="mb-5 flex w-full max-w-[390px] items-center justify-between rounded-2xl bg-[#fc5e6a] px-4 py-3 text-white lg:hidden">
          <div>
            <div className="text-xs font-semibold opacity-90">Welcome to Hzylo!</div>
            <div className="text-sm font-bold">One Platform for Interior ERP</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDemoDone("");
              setDemoModalOpen(true);
            }}
            className="rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#fc5e6a]"
          >
            BOOK DEMO
          </button>
        </div>

        <div className="w-full max-w-[390px] rounded-[28px] bg-white px-8 py-9 shadow-[0_14px_45px_rgba(0,0,0,0.08)]">
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fc5e6a] shadow-sm">
                <svg className="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
                  <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
                  <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
                  <path d="M13.5 16.75h6.5M16.75 13.5v6.5" strokeLinecap="round" />
                </svg>
              </div>
              <span className="text-[26px] font-bold tracking-tight text-[#1d1b20]">hzylo</span>
            </div>
            <h2 className="mt-3 text-[15px] font-medium text-[#1d1b20]">Your Business Management Platform</h2>
            <p className="mt-1 text-xs text-gray-500">
              {vendorMode ? "Login to your vendor portal" : "Login to your account"}
            </p>
          </div>

          {tempToken ? (
            <form onSubmit={handle2fa} className="mt-6 space-y-4">
              <p className="text-center text-xs text-gray-600">Enter the 6-digit code from your authenticator app.</p>
              <input
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl bg-[#f3f4f6] px-3.5 py-2.5 text-center text-lg tracking-widest outline-none focus:bg-white focus:ring-2 focus:ring-[#fc5e6a]/30"
              />
              {error && <div className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600">{error}</div>}
              <button type="submit" className="btn-primary w-full rounded-xl py-2.5 text-sm">
                Verify 2FA &amp; Sign In
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGoogle}
                className="mt-5 flex w-full items-center justify-center gap-3 rounded-full border border-[#e5e7eb] bg-white py-2.5 text-sm font-medium text-[#1d1b20] transition hover:bg-gray-50"
              >
                <GoogleIcon />
                <span>Sign in with Google</span>
              </button>

              <form onSubmit={handleLogin} className="mt-5 space-y-3">
                {tab === "email" ? (
                  <>
                    <div>
                      <label className="text-xs font-medium text-gray-600">Email</label>
                      <div className="mt-1 flex items-center gap-2 rounded-xl bg-[#f3f4f6] px-3.5 py-2.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#fc5e6a]/30">
                        <span className="material-icons-outlined text-gray-500" style={{ fontSize: 18 }}>
                          mail
                        </span>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="john@gmail.com"
                          className="w-full bg-transparent text-sm text-[#1d1b20] outline-none"
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => setTab("phone")}
                          className="text-[11px] text-gray-500 hover:text-[#1d1b20]"
                        >
                          Use Phone &amp; OTP
                        </button>
                        <button
                          type="button"
                          onClick={() => setRecoveryMode("email")}
                          className="text-[11px] font-medium text-[#007aff] hover:underline"
                        >
                          Forget Email?
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-gray-600">Password</label>
                      <div className="mt-1 flex items-center gap-2 rounded-xl bg-[#f3f4f6] px-3.5 py-2.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#fc5e6a]/30">
                        <span className="material-icons-outlined text-gray-500" style={{ fontSize: 18 }}>
                          lock
                        </span>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Password"
                          className="w-full bg-transparent text-sm text-[#1d1b20] outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          className="text-gray-500 hover:text-[#1d1b20]"
                        >
                          <span className="material-icons-outlined" style={{ fontSize: 18 }}>
                            {showPassword ? "visibility" : "visibility_off"}
                          </span>
                        </button>
                      </div>
                      <div className="mt-1 text-right">
                        <button
                          type="button"
                          onClick={() => setRecoveryMode("password")}
                          className="text-[11px] font-medium text-[#007aff] hover:underline"
                        >
                          Forget Password?
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="text-xs font-medium text-gray-600">Phone</label>
                      <div className="mt-1 flex items-center gap-2 rounded-xl bg-[#f3f4f6] px-3.5 py-2.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#fc5e6a]/30">
                        <span className="material-icons-outlined text-gray-500" style={{ fontSize: 18 }}>
                          phone
                        </span>
                        <input
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full bg-transparent text-sm text-[#1d1b20] outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-600">OTP (localhost dev: 123456)</label>
                      <div className="mt-1 flex items-center gap-2 rounded-xl bg-[#f3f4f6] px-3.5 py-2.5 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#fc5e6a]/30">
                        <span className="material-icons-outlined text-gray-500" style={{ fontSize: 18 }}>
                          pin
                        </span>
                        <input
                          required
                          value={otp}
                          onChange={(e) => setOtp(e.target.value)}
                          className="w-full bg-transparent text-sm text-[#1d1b20] outline-none"
                        />
                      </div>
                      <div className="mt-1 text-left">
                        <button
                          type="button"
                          onClick={() => setTab("email")}
                          className="text-[11px] text-gray-500 hover:text-[#1d1b20]"
                        >
                          Use Email &amp; Password
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {error && <div className="rounded-lg bg-red-50 p-2.5 text-xs text-red-600">{error}</div>}
                <button disabled={busy} type="submit" className="btn-primary mt-1 w-full rounded-xl py-2.5 text-sm shadow-sm">
                  {busy ? "Signing in..." : "Sign In"}
                </button>
              </form>

              <div className="mt-4 flex items-center justify-between text-xs">
                <Link
                  to={vendorMode ? "/login" : "/login/vendor"}
                  className="font-medium text-[#007aff] underline hover:opacity-80"
                >
                  {vendorMode ? "Login as User" : "Login as Vendor"}
                </Link>
                <button
                  type="button"
                  onClick={() => setRecoveryMode("help")}
                  className="inline-flex items-center gap-1.5 text-gray-600 hover:text-[#1d1b20]"
                >
                  <span>Need help?</span>
                  <WhatsAppIcon />
                </button>
              </div>

              <div className="mt-7 flex items-center justify-between">
                <span className="text-xs text-gray-600">
                  {vendorMode ? "New vendor partner?" : "Don't have an account?"}
                </span>
                {vendorMode ? (
                  <Link
                    to="/form/vendor/makemyinteriors-vendors"
                    className="rounded-full bg-[#fee1e3] px-4 py-1.5 text-xs font-semibold text-[#fc5e6a] transition hover:bg-[#fbd0d4]"
                  >
                    Register Vendor
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPlansOpen(true)}
                    className="rounded-full bg-[#fee1e3] px-4 py-1.5 text-xs font-semibold text-[#fc5e6a] transition hover:bg-[#fbd0d4]"
                  >
                    See Plans
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Book Demo Modal -> creates a real SQL Lead */}
      <Modal open={demoModalOpen} title="Book a Live Demo — Hzylo One" onClose={() => setDemoModalOpen(false)} widthClass="max-w-md">
        {demoDone ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-green-50 p-4 text-sm text-green-800">{demoDone}</div>
            <button type="button" onClick={() => setDemoModalOpen(false)} className="btn-primary w-full py-2 text-sm">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submitBookDemo} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-gray-600">Full Name *</label>
              <input required value={demoName} onChange={(e) => setDemoName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Phone Number *</label>
              <input required value={demoPhone} onChange={(e) => setDemoPhone(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Work Email</label>
              <input type="email" value={demoEmail} onChange={(e) => setDemoEmail(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Studio / Company Name</label>
              <input value={demoCompany} onChange={(e) => setDemoCompany(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="btn-primary w-full py-2.5 text-sm">
              Request Demo
            </button>
          </form>
        )}
      </Modal>

      {/* See Plans Modal */}
      <Modal open={plansOpen} title="Hzylo One Plans (one.hzylo)" onClose={() => setPlansOpen(false)} widthClass="max-w-2xl">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { name: "Growth", desc: "Leads, Projects, Quotations, Tasks, Invoices, HzyloChat" },
            { name: "Professional", desc: "Adds Procurement, Inventory, Sales Orders & Multi-branch Orgs" },
            { name: "Enterprise", desc: "Full ERP + AI Smart Actions by Daizy + Live Attendance & Virtual Tours" }
          ].map((p) => (
            <div key={p.name} className="rounded-xl border border-[#ececec] p-4">
              <div className="text-sm font-bold text-[#1d1b20]">{p.name}</div>
              <p className="mt-2 text-xs leading-relaxed text-gray-600">{p.desc}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-gray-500">
          Your local workspace defaults to <strong>Enterprise</strong> and lets you switch plans anytime under Admin → Settings.
        </p>
      </Modal>

      {/* Recovery / Help Modal */}
      <Modal
        open={recoveryMode !== null}
        title={
          recoveryMode === "email"
            ? "Recover Local Workspace Email"
            : recoveryMode === "password"
              ? "Reset / View Local Credentials"
              : "Need Help?"
        }
        onClose={() => setRecoveryMode(null)}
        widthClass="max-w-md"
      >
        <div className="space-y-3 text-sm text-gray-700">
          <p>
            Localhost admin account: <code>admin@one.hzylo.local</code> / password <code>hzylo123</code> (or Phone{" "}
            <code>+919800000001</code> with OTP <code>123456</code>).
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setTab("email");
                setEmail("admin@one.hzylo.local");
                setPassword("hzylo123");
                setRecoveryMode(null);
              }}
              className="btn-primary px-4 py-2 text-xs"
            >
              Fill Demo Credentials
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("phone");
                setRecoveryMode(null);
              }}
              className="btn-outline-primary px-4 py-2 text-xs"
            >
              Switch to Phone &amp; OTP
            </button>
            <Link
              to="/form/lead/makemyinteriors71"
              className="rounded-lg border border-[#ececec] px-4 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Open Public Inquiry Form
            </Link>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function PublicFormPage({ type }: { type: "LEAD" | "VENDOR" }) {
  const { formId = "makemyinteriors71" } = useParams();
  const [cfg, setCfg] = useState<any>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [projectName, setProjectName] = useState("");
  const [comment, setComment] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  useEffect(() => {
    api(`/auth/public-form/${type}/${formId}`).then(setCfg).catch(() => {});
  }, [type, formId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (type === "LEAD") {
      await api(`/auth/public-form/LEAD/${formId}`, {
        method: "POST",
        body: JSON.stringify({ client_name: name, phone, email, project_name: projectName, comment })
      });
    } else {
      await api(`/auth/public-form/VENDOR/${formId}`, {
        method: "POST",
        body: JSON.stringify({ business_name: name, phone, email, description: comment })
      });
    }
    setDoneMsg(cfg?.thankYouMessage || "Thank you! Submitted.");
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8f8fa] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#ececec] bg-white p-8 shadow-sm">
        <span className="rounded-full bg-[#fee1e3] px-3 py-1 text-xs font-semibold text-[#fc5e6a]">
          {cfg?.organizationName || "Make My Interiors"} · one.hzylo
        </span>
        <h1 className="mt-3 text-xl font-bold">{type === "LEAD" ? "Lead Inquiry Form" : "Vendor Registration Form"}</h1>
        <p className="mt-1 text-sm text-gray-600">{cfg?.companyMessage}</p>

        {doneMsg ? (
          <div className="mt-6 rounded-xl bg-green-50 p-5 text-center text-sm font-medium text-green-800">{doneMsg}</div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <div>
              <label className="text-xs font-semibold text-gray-600">
                {type === "LEAD" ? "Your Name *" : "Business Name *"}
              </label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Phone Number *</label>
              <input required value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-600">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            {type === "LEAD" && (
              <div>
                <label className="text-xs font-semibold text-gray-600">Project Name / Property</label>
                <input value={projectName} onChange={(e) => setProjectName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-gray-600">Requirements / Notes</label>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <button type="submit" className="btn-primary w-full py-2.5 text-sm">
              {cfg?.submitButtonName || "Submit"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
