import { useState } from "react";
import {
  AlertCircle,
  Car,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  User,
  Waves,
  Wind,
} from "lucide-react";

interface LoginPageProps {
  mode: "env" | "claimed" | "setup";
  onAuthenticated: (token: string, username: string) => void;
}

export default function LoginPage({ mode, onAuthenticated }: LoginPageProps) {
  const isSetup = mode === "setup";

  const [username, setUsername] = useState(isSetup ? "admin" : "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState<"env" | "claimed" | "setup">(mode);

  const effectiveIsSetup = localMode === "setup";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError("Username dan password wajib diisi.");
      return;
    }

    if (effectiveIsSetup) {
      if (password.length < 6) {
        setError("Password minimal 6 karakter.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Konfirmasi password tidak cocok.");
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const endpoint = effectiveIsSetup ? "/api/auth/setup" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: trimmedUser, password }),
      });

      const rawText = await res.text();
      let json: {
        ok?: boolean;
        token?: string;
        username?: string;
        needsSetup?: boolean;
        error?: string;
      } | null = null;
      try {
        json = rawText ? JSON.parse(rawText) : null;
      } catch {
        json = null;
      }

      if (!json) {
        setError(
          `Endpoint autentikasi tidak merespons dengan benar (HTTP ${res.status}). Pastikan file API dan Environment Variables (APP_ADMIN_USERNAME & APP_ADMIN_PASSWORD) sudah di-deploy di server.`
        );
        return;
      }

      if (!res.ok || !json.ok || !json.token || !json.username) {
        if (json.needsSetup) {
          setLocalMode("setup");
        }
        setError(
          json.error ||
            (effectiveIsSetup
              ? "Gagal membuat akun admin."
              : "Username atau password tidak sesuai.")
        );
        return;
      }

      onAuthenticated(json.token, json.username);
    } catch {
      setError("Tidak dapat terhubung ke server. Coba lagi beberapa saat.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between text-slate-900">
      {/* Main Centered Login Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] space-y-5">
          {/* Brand Header */}
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center justify-center gap-3 px-4 py-2 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <img
                src="/assets/aistudio/Logo_BRIN_9a044316.png"
                alt="Logo BRIN"
                referrerPolicy="no-referrer"
                className="h-6 w-auto object-contain"
              />
              <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
              <img
                src="/assets/aistudio/cekbanjir_favicon_ebf60fa3.png"
                alt="Logo CekBanjir ID"
                referrerPolicy="no-referrer"
                className="h-8 w-8 object-contain"
              />
            </div>

            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                CekBanjir ID
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Pusat Riset Teknologi Transportasi · BRIN
              </p>
            </div>

            {/* Subtle 3-pillar strip */}
            <div className="flex items-center justify-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Waves className="w-3.5 h-3.5 text-sky-600" />
                Banjir
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <Car className="w-3.5 h-3.5 text-amber-600" />
                Lalu Lintas
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-emerald-600" />
                Kualitas Udara
              </span>
            </div>
          </div>

          {/* Auth Card */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  {effectiveIsSetup
                    ? "Aktivasi Awal Akun Admin"
                    : "Masuk ke Dashboard"}
                </span>
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                {effectiveIsSetup
                  ? "Atur username dan password admin pertama kali untuk mengunci akses dashboard ini. Anda juga dapat menetapkannya lewat Settings > Secrets."
                  : "Masukkan kredensial Anda untuk mengakses peta pemantauan banjir, lalu lintas, dan kualitas udara."}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
              {/* Username */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    autoFocus={!effectiveIsSetup}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    className="w-full h-11 pl-9 pr-3 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={
                      effectiveIsSetup ? "new-password" : "current-password"
                    }
                    autoFocus={effectiveIsSetup}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      effectiveIsSetup ? "Minimal 6 karakter" : "Masukkan password"
                    }
                    className="w-full h-11 pl-9 pr-10 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? "Sembunyikan password" : "Tampilkan password"
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Confirm Password (first-run setup only) */}
              {effectiveIsSetup && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Konfirmasi Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-confirm-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password"
                      className="w-full h-11 pl-9 pr-3 text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 leading-snug"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? effectiveIsSetup
                    ? "Menyimpan..."
                    : "Memverifikasi..."
                  : effectiveIsSetup
                  ? "Simpan & Masuk"
                  : "Masuk"}
              </button>
            </form>
          </div>
        </div>
      </main>

      <footer className="py-3 px-4 text-center text-[11px] text-slate-500 border-t border-slate-200 bg-white">
        Pusat Riset Teknologi Transportasi · BRIN
      </footer>
    </div>
  );
}
