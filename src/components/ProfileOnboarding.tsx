import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Crosshair, MapPin, SkipForward, ArrowRight, User } from 'lucide-react';
import { api } from '../services/api';
import type { AppLanguage, CitizenLocation, PublicUser } from '../types';
import { LocationPickerModal } from './LocationPickerModal';

interface ProfileOnboardingProps {
  user: PublicUser;
  language: AppLanguage;
  mapsBadge?: string;
  onComplete: (updatedUser: PublicUser) => void;
}

export function ProfileOnboarding({
  user,
  language,
  mapsBadge,
  onComplete,
}: ProfileOnboardingProps) {
  const isHi = language === 'hi';
  const [fullName, setFullName] = useState(user.profile.fullName || '');
  const [age, setAge] = useState(user.profile.age ? String(user.profile.age) : '');
  const [phone, setPhone] = useState(user.profile.phone || user.phone || '');
  const [location, setLocation] = useState<CitizenLocation | null>(user.profile.location || null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSkip = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProfile({ profileSkipped: true });
      onComplete(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not skip right now.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        age: age.trim() ? Number(age.trim()) : null,
        phone: phone.trim(),
        location,
        profileCompleted: true,
        profileSkipped: false,
      });
      onComplete(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save citizen details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="v2w-perspective flex min-h-full flex-col px-5 py-6">
      {/* Top Bar with Prominent Skip Button */}
      <div className="mb-5 flex items-center justify-between">
        <span className="font-display text-lg font-bold text-[var(--v2w-text)]">Voice2Ward</span>
        <button
          type="button"
          onClick={handleSkip}
          disabled={saving}
          data-testid="skip-onboarding-top"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-3.5 text-sm font-semibold text-[var(--v2w-accent)] transition-colors hover:bg-[var(--v2w-surface)] whitespace-nowrap"
        >
          {isHi ? 'अभी छोड़ें' : 'Skip for Now'}
          <SkipForward className="h-4 w-4" />
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, rotateY: -10, x: 20 }}
        animate={{ opacity: 1, rotateY: 0, x: 0 }}
        transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
        className="flex-1"
      >
        <div className="mb-5">
          <p className="text-xs font-medium text-[var(--v2w-muted)]">
            {isHi ? 'वैकल्पिक सेटअप · बाद में भी बदल सकते हैं' : 'Optional Setup · Editable anytime in Profile'}
          </p>
          <h1 className="font-display mt-1.5 text-2xl font-bold text-[var(--v2w-text)] [text-wrap:balance]">
            {isHi ? 'नागरिक विवरण (वैकल्पिक)' : 'Citizen Details (Optional)'}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--v2w-muted)]">
            {isHi
              ? 'अपना नाम और पता सहेजने से हर शिकायत अपने आप भर जाएगी। चाहें तो सीधा बोलना शुरू करें।'
              : 'Save your name and ward once to auto-fill official letters — or skip straight to voice intake.'}
          </p>
          {user.authProvider === 'google' && user.email && (
            <p
              data-testid="onboarding-google-badge"
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[var(--v2w-border)] bg-[var(--v2w-surface)] px-2.5 py-1 text-xs font-medium text-[var(--v2w-text)]"
            >
              Google Account linked · <span className="font-mono-data">{user.email}</span>
            </p>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-4">
            <div>
              <label
                htmlFor="onboard-name"
                className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
              >
                {isHi ? 'पूरा नाम' : 'Full Name'}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--v2w-muted)]" />
                <input
                  id="onboard-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isHi ? 'उदा. रमेश कुमार' : 'e.g. Ramesh Kumar'}
                  className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] pl-10 pr-3.5 text-base text-[var(--v2w-text)] placeholder:text-[var(--v2w-muted)]/70 focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-1">
                <label
                  htmlFor="onboard-age"
                  className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
                >
                  {isHi ? 'उम्र' : 'Age'}
                </label>
                <input
                  id="onboard-age"
                  type="number"
                  min={1}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="34"
                  className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-base text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              </div>

              <div className="col-span-2">
                <label
                  htmlFor="onboard-phone"
                  className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
                >
                  {isHi ? 'मोबाइल नंबर' : 'Phone Number'}
                </label>
                <input
                  id="onboard-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98104 52190"
                  className="min-h-[46px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-base text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
                />
              </div>
            </div>

            {/* E-Commerce Style Current Location Fetcher */}
            <div>
              <span className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]">
                {isHi ? 'वर्तमान स्थान / आवासीय पता' : 'Current Location / Residential Address'}
              </span>

              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--v2w-accent-hover)] active:scale-[0.98]"
              >
                <Crosshair className="h-4 w-4" />
                {isHi ? 'वर्तमान स्थान चुनें (GPS / मैप)' : 'Use Current Location'}
              </button>

              {location && (
                <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-surface)] p-3">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2w-accent)]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[var(--v2w-text)]">
                      {location.locality || location.ward}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">
                      {location.formattedAddress}
                    </p>
                    <p className="font-mono-data mt-1 text-[11px] text-[var(--v2w-muted)]">
                      {location.ward} · {location.city} {location.pincode}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--v2w-accent)]/40 bg-[var(--v2w-accent)]/10 px-3.5 py-2.5 text-sm font-medium text-[var(--v2w-accent)]"
            >
              {error}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-text)] px-4 text-base font-semibold text-[var(--v2w-bg)] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {isHi ? 'विवरण सहेजें और बोलें' : 'Save Details & Continue'}
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleSkip}
              disabled={saving}
              data-testid="skip-onboarding-bottom"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] px-4 text-sm font-semibold text-[var(--v2w-muted)] transition-colors hover:bg-[var(--v2w-surface)] hover:text-[var(--v2w-text)]"
            >
              {isHi ? 'छोड़ें — सीधे बोलकर शिकायत करें' : 'Skip — Go Straight to Voice'}
            </button>
          </div>
        </form>
      </motion.div>

      <LocationPickerModal
        open={pickerOpen}
        language={language}
        initialLocation={location}
        mapsBadge={mapsBadge}
        onClose={() => setPickerOpen(false)}
        onConfirm={(loc) => {
          setLocation(loc);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
