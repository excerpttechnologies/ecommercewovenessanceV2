"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/hooks/api";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { AccentTitle } from "@/components/ui/section-heading";
import { WhatsAppIcon } from "@/components/layout/whatsapp-float";
import { ArrowRight, Eye, EyeOff, Lock, Mail, MessageCircle, Phone, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { COUNTRY_CODES, normaliseWhatsAppNumber } from "@/lib/whatsapp/phone";
import { OtpLogin } from "@/components/account/otp-login";

const field = "h-12 rounded-lg pl-11";

/** Input with a leading icon. */
function IconInput({ icon: Icon, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
      <Input {...props} className={cn(field, className)} />
    </div>
  );
}

function PasswordInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
      <Input {...props} type={shown ? "text" : "password"} className={cn(field, "pr-11")} />
      <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted hover:text-maroon">
        {shown ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </div>
  );
}

const submitClass = "h-12 w-full rounded-full text-[15px] shadow-[0_12px_26px_-12px_rgba(219,26,114,0.9)]";

/** POSTs to an auth endpoint, then refreshes cached queries (cart, wishlist, me) and goes to `next`. */
function useAuthSubmit(next: string) {
  const router = useRouter();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(path: string, json: unknown) {
    setBusy(true); setError(null);
    try {
      await api(path, { method: "POST", json });
      qc.invalidateQueries();
      router.push(next);
      router.refresh();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again."); setBusy(false); }
  }
  return { busy, error, setError, submit };
}

type LoginMode = "whatsapp" | "password" | "reset";

const LOGIN_COPY: Record<LoginMode, { title: string; subtitle: string }> = {
  whatsapp: {
    title: "Log in with WhatsApp",
    subtitle: "Enter your WhatsApp number to receive a secure login code.",
  },
  password: {
    title: "Log in with email",
    subtitle: "Welcome back! Enter your email and password to continue.",
  },
  reset: {
    title: "Reset your password",
    subtitle: "Verify your WhatsApp number, then choose a new password.",
  },
};

export function LoginForm({ next }: { next: string }) {
  const { busy, error, setError, submit } = useAuthSubmit(next);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<LoginMode>("whatsapp");
  const [notice, setNotice] = useState<string | null>(null);

  const copy = LOGIN_COPY[mode];
  const go = (target: LoginMode) => { setError(null); setNotice(null); setMode(target); };

  return (
    <div className="mt-7">
      {/* The heading follows the selected method; switching animates in place. */}
      <div key={mode} className="we-rise">
        <h1 className="font-display text-[34px] font-medium leading-tight sm:text-[40px]"><AccentTitle title={copy.title} /></h1>
        <p className="mt-2 text-sm text-muted">{copy.subtitle}</p>
        <span aria-hidden className="mt-4 block h-0.5 w-12 rounded-full bg-maroon" />
      </div>

      {mode === "whatsapp" && <OtpLogin next={next} onBack={() => go("password")} />}

      {mode === "password" && (
        <form
          className="mt-7 space-y-5"
          onSubmit={(e) => { e.preventDefault(); submit("/api/v1/auth/login", { email, password }); }}
        >
          {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">{notice}</p>}
          <Field label="Email address"><IconInput icon={Mail} type="email" required autoComplete="email" placeholder="Enter your email address" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <div>
            <Field label="Password"><PasswordInput required autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => go("reset")}
                className="text-xs font-semibold text-maroon underline-offset-4 hover:underline"
              >
                Forgot password?
              </button>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
          <Button type="submit" size="lg" className={submitClass} loading={busy}>Log in {!busy && <ArrowRight className="h-4 w-4" />}</Button>

          <div className="flex items-center gap-4 py-1 text-[10px] uppercase tracking-widest text-muted" aria-hidden>
            <span className="h-px flex-1 bg-line" /> OR <span className="h-px flex-1 bg-line" />
          </div>
          <p className="text-center text-sm text-ink/75">
            Prefer WhatsApp login?{" "}
            <button type="button" onClick={() => go("whatsapp")} className="font-semibold text-maroon underline underline-offset-4">
              Log in with WhatsApp
            </button>
          </p>
        </form>
      )}

      {mode === "reset" && (
        <ResetPasswordForm
          onCancel={() => go("password")}
          onDone={(message) => { setError(null); setNotice(message); setPassword(""); setMode("password"); }}
        />
      )}
    </div>
  );
}

/**
 * Password reset for customers who have an email + password account. Ownership
 * of the WhatsApp number on the customer record is proven with an OTP before
 * the new password is accepted, so no email provider is required.
 */
function ResetPasswordForm({ onDone, onCancel }: { onDone: (message: string) => void; onCancel: () => void }) {
  const [countryCode, setCountryCode] = useState("91");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [step, setStep] = useState<"mobile" | "code">("mobile");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [expiresIn, setExpiresIn] = useState(0);

  const national = COUNTRY_CODES.find((c) => c.code === countryCode)?.nationalLength;
  const counting = cooldown > 0 || expiresIn > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => (value > 0 ? value - 1 : 0));
      setExpiresIn((value) => (value > 0 ? value - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [counting]);

  async function send() {
    setError(null);
    setNotice(null);
    const number = normaliseWhatsAppNumber(mobile, countryCode);
    if (!number) {
      setError("Enter a valid mobile number for the selected country code.");
      return;
    }
    setBusy(true);
    try {
      const result = (
        await api<{ expiresInSec: number; resendAfterSec: number }>("/api/v1/auth/otp/send", {
          method: "POST",
          json: { mobile: number.national, countryCode },
        })
      ).data;
      setStep("code");
      setCode("");
      setCooldown(result.resendAfterSec);
      setExpiresIn(result.expiresInSec);
      setNotice("Reset code sent on WhatsApp.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setError(null);
    setNotice(null);
    if (password !== confirm) return setError("Passwords don't match");
    setBusy(true);
    try {
      await api("/api/v1/auth/password/reset", {
        method: "POST",
        json: {
          mobile: normaliseWhatsAppNumber(mobile, countryCode)?.national ?? mobile,
          countryCode,
          code,
          password,
        },
      });
      onDone("Password updated. Log in with your new password.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  const expiry = `${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, "0")}`;

  return (
    <form
      className="mt-7 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "mobile") void send();
        else void reset();
      }}
    >
      <Field label="WhatsApp number" hint={step === "mobile" ? "The number linked to your account." : undefined}>
        <div className="flex gap-2">
          <Select
            aria-label="Country code"
            value={countryCode}
            onChange={(e) => setCountryCode(e.target.value)}
            disabled={step === "code" || busy}
            className="h-12 w-[132px] shrink-0 rounded-lg"
          >
            {COUNTRY_CODES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.label}
              </option>
            ))}
          </Select>
          <div className="relative min-w-0 flex-1">
            <WhatsAppIcon className="pointer-events-none absolute left-3.5 top-1/2 h-[19px] w-[19px] -translate-y-1/2 text-[#25D366]" />
            <Input
              required
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={national ?? 15}
              placeholder="Enter your mobile number"
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, ""))}
              disabled={step === "code" || busy}
              className="h-12 rounded-lg pl-11"
            />
          </div>
        </div>
      </Field>

      {step === "code" && (
        <>
          <Field label="6-digit WhatsApp code" hint={expiresIn > 0 ? `Code expires in ${expiry}` : "This code has expired. Request a new one."}>
            <Input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className="h-12 rounded-lg text-center text-lg tracking-[0.5em]"
            />
          </Field>
          <Field label="New password" hint="At least 8 characters.">
            <PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" placeholder="Enter a new password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label="Confirm new password">
            <PasswordInput required autoComplete="new-password" placeholder="Type it once more" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between gap-3 text-xs">
            <button type="button" onClick={() => { setStep("mobile"); setCode(""); setError(null); setNotice(null); setCooldown(0); setExpiresIn(0); }} className="font-medium text-muted hover:text-maroon">
              Change number
            </button>
            <button type="button" onClick={() => void send()} disabled={cooldown > 0 || busy} className="font-semibold text-maroon underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline">
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
          </div>
        </>
      )}

      {notice && <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}

      <Button type="submit" size="lg" className={submitClass} loading={busy}>
        {step === "mobile" ? (
          <>
            <WhatsAppIcon className="h-[18px] w-[18px]" /> Send reset code
          </>
        ) : (
          <>
            Update password {!busy && <ArrowRight className="h-4 w-4" />}
          </>
        )}
      </Button>

      <button type="button" onClick={onCancel} className="mx-auto flex items-center gap-2 text-xs font-medium text-muted hover:text-maroon">
        <MessageCircle className="h-4 w-4" /> Back to email login
      </button>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const { busy, error, setError, submit } = useAuthSubmit(next);
  const [v, setV] = useState({ name: "", email: "", phone: "", password: "", confirm: "" });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="mt-7 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.password !== v.confirm) return setError("Passwords don't match");
        submit("/api/v1/auth/register", { name: v.name, email: v.email, phone: v.phone || undefined, password: v.password });
      }}
    >
      <Field label="Full name"><IconInput icon={User} required minLength={2} maxLength={80} autoComplete="name" placeholder="Enter your full name" value={v.name} onChange={set("name")} /></Field>
      <Field label="Email address"><IconInput icon={Mail} type="email" required autoComplete="email" placeholder="Enter your email address" value={v.email} onChange={set("email")} /></Field>
      <Field label="Phone number (optional)" hint="For delivery updates only">
        <div className="flex gap-2">
          <span className="flex h-12 shrink-0 items-center rounded-lg border border-line bg-[#f7f4f5] px-3.5 text-sm font-medium text-olive">+91</span>
          <div className="min-w-0 flex-1">
            <IconInput icon={Phone} type="tel" inputMode="numeric" autoComplete="tel-national" pattern="[6-9][0-9]{9}" maxLength={10} placeholder="Enter your phone number" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/\D/g, "") })} />
          </div>
        </div>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Password"><PasswordInput required minLength={8} maxLength={72} autoComplete="new-password" placeholder="Min 8 characters" value={v.password} onChange={set("password")} /></Field>
        <Field label="Confirm password"><PasswordInput required autoComplete="new-password" placeholder="Type it once more" value={v.confirm} onChange={set("confirm")} /></Field>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
      <Button type="submit" size="lg" className={submitClass} loading={busy}>Create account {!busy && <ArrowRight className="h-4 w-4" />}</Button>
    </form>
  );
}
