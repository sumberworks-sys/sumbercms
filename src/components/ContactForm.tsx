import { AlertCircle, CheckCircle2, RefreshCw, Send } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

interface CaptchaChallenge {
  challengeToken: string;
  svgDataUri: string;
  expiresInSeconds: number;
}

export function ContactForm() {
  const [name, setName] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [description, setDescription] = useState('');
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [captcha, setCaptcha] = useState<CaptchaChallenge | null>(null);
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    message: string;
    filename: string;
  } | null>(null);

  const loadCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    try {
      const res = await fetch('/api/contact/captcha');
      if (res.ok) {
        const data = (await res.json()) as CaptchaChallenge;
        setCaptcha(data);
        setCaptchaAnswer('');
      }
    } catch {
      // ignore transient error
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    void loadCaptcha();
  }, [loadCaptcha]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessInfo(null);

    if (!captcha) {
      setErrorMsg('CAPTCHA challenge is still loading. Please wait a moment.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          telephone,
          email,
          description,
          captchaToken: captcha.challengeToken,
          captchaAnswer,
          website: websiteHoneypot,
        }),
      });

      const data = (await res.json()) as {
        error?: string;
        message?: string;
        filename?: string;
      };

      if (!res.ok) {
        setErrorMsg(data.error || 'Submission failed. Please verify all fields.');
        await loadCaptcha();
        return;
      }

      setSuccessInfo({
        message: data.message || 'Your message has been sent.',
        filename: data.filename || '',
      });
      setName('');
      setTelephone('');
      setEmail('');
      setDescription('');
      setCaptchaAnswer('');
      await loadCaptcha();
    } catch {
      setErrorMsg('Network error while submitting your inquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"
      noValidate
    >
      <div className="mb-6">
        <h3 className="font-display text-xl font-semibold text-slate-900">Contact Us</h3>
        <p className="mt-1 text-sm text-slate-600">
          All fields are required. Submissions are validated on the server and archived in XML.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successInfo && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
          <div>
            <p className="font-medium">{successInfo.message}</p>
            {successInfo.filename && (
              <p className="mt-0.5 font-mono text-xs text-emerald-800">
                Recorded XML file: {successInfo.filename}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Honeypot anti-spam trap */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={websiteHoneypot}
          onChange={(e) => setWebsiteHoneypot(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className="block text-sm font-medium text-slate-800 mb-1.5">
            Name
          </label>
          <input
            id="contact-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="John Smith"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div>
          <label htmlFor="contact-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
            Telephone
          </label>
          <input
            id="contact-phone"
            type="tel"
            required
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            placeholder="0612345678"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="contact-email" className="block text-sm font-medium text-slate-800 mb-1.5">
          Email
        </label>
        <input
          id="contact-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="john@example.com"
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
        />
      </div>

      <div className="mt-4">
        <label htmlFor="contact-desc" className="block text-sm font-medium text-slate-800 mb-1.5">
          Description / Message
        </label>
        <textarea
          id="contact-desc"
          required
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your inquiry, timeline, or project details..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
        />
      </div>

      {/* Server-Verified CAPTCHA Challenge */}
      <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <label htmlFor="contact-captcha" className="text-sm font-medium text-slate-800">
            CAPTCHA Verification
          </label>
          <span className="text-xs text-slate-500">Server-verified challenge</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 shrink-0">
            {captcha ? (
              <img
                src={captcha.svgDataUri}
                alt="CAPTCHA security code"
                className="h-[54px] w-[190px] rounded border border-slate-300 bg-slate-100 select-none"
              />
            ) : (
              <div className="h-[54px] w-[190px] rounded border border-slate-300 bg-slate-100 animate-pulse" />
            )}
            <button
              type="button"
              onClick={() => void loadCaptcha()}
              disabled={loadingCaptcha}
              aria-label="Refresh CAPTCHA code"
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loadingCaptcha ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <input
            id="contact-captcha"
            type="text"
            required
            autoComplete="off"
            value={captchaAnswer}
            onChange={(e) => setCaptchaAnswer(e.target.value.toUpperCase())}
            placeholder="Enter 5-character code"
            maxLength={8}
            className="w-full sm:max-w-[200px] rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm uppercase tracking-widest text-slate-900 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="mt-6 inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
      >
        <Send className="h-4 w-4" />
        <span>{submitting ? 'Verifying & Saving...' : 'Submit Message'}</span>
      </button>
    </form>
  );
}
