import { useState, type FormEvent } from 'react';
import { Crosshair, LogOut, MapPin, Check, Moon, Sun, Languages } from 'lucide-react';
import { api } from '../services/api';
import type { AppLanguage, AppTheme, CitizenLocation, PublicUser } from '../types';
import { LocationPickerModal } from './LocationPickerModal';

interface ProfileTabProps {
  user: PublicUser;
  language: AppLanguage;
  theme: AppTheme;
  mapsBadge?: string;
  onUserUpdated: (user: PublicUser) => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function ProfileTab({
  user,
  language,
  theme,
  mapsBadge,
  onUserUpdated,
  onToggleLanguage,
  onToggleTheme,
  onLogout,
}: ProfileTabProps) {
  const isHi = language === 'hi';
  const [fullName, setFullName] = useState(user.profile.fullName || '');
  const [age, setAge] = useState(user.profile.age ? String(user.profile.age) : '');
  const [phone, setPhone] = useState(user.profile.phone || '');
  const [location, setLocation] = useState<CitizenLocation | null>(user.profile.location || null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        age: age.trim() ? Number(age.trim()) : null,
        phone: phone.trim(),
        location,
        profileCompleted: true,
        profileSkipped: false,
      });
      onUserUpdated(res.user);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2600);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--v2w-text)]">
          {isHi ? 'नागरिक प्रोफ़ाइल' : 'Citizen Profile'}
        </h1>
        <p className="mt-0.5 text-xs text-[var(--v2w-muted)]">
          {user.identifier}
          {user.authProvider === 'google'
            ? ' · Google Account'
            : user.isDemo
              ? ' · Demo Citizen Account'
              : ''}
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-4"
      >
        <div>
          <label
            htmlFor="prof-name"
            className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
          >
            {isHi ? 'पूरा नाम' : 'Full Name'}
          </label>
          <input
            id="prof-name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={isHi ? 'उदा. आरव शर्मा' : 'e.g. Aarav Sharma'}
            className="min-h-[44px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="prof-age"
              className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
            >
              {isHi ? 'उम्र' : 'Age'}
            </label>
            <input
              id="prof-age"
              type="number"
              min={1}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
            />
          </div>
          <div className="col-span-2">
            <label
              htmlFor="prof-phone"
              className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]"
            >
              {isHi ? 'मोबाइल नंबर' : 'Phone Number'}
            </label>
            <input
              id="prof-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--v2w-border)] bg-[var(--v2w-bg)] px-3.5 text-sm text-[var(--v2w-text)] focus:border-[var(--v2w-accent)] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-[var(--v2w-text)]">
            {isHi ? 'सहेजा गया पता / वार्ड' : 'Saved Ward & Address'}
          </span>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--v2w-accent)]/40 bg-[var(--v2w-accent)]/10 px-4 text-sm font-semibold text-[var(--v2w-accent)] hover:bg-[var(--v2w-accent)]/16"
          >
            <Crosshair className="h-4 w-4" />
            {isHi ? 'वर्तमान स्थान अपडेट करें' : 'Update Current Location'}
          </button>

          {location && (
            <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-[var(--v2w-surface)] p-3 text-xs">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--v2w-accent)]" />
              <div>
                <p className="font-semibold text-[var(--v2w-text)]">{location.ward}</p>
                <p className="mt-0.5 text-[var(--v2w-muted)]">{location.formattedAddress}</p>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--v2w-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--v2w-accent-hover)] disabled:opacity-60"
        >
          {savedNotice ? (
            <>
              <Check className="h-4 w-4" />
              {isHi ? 'प्रोफ़ाइल सहेजा गया' : 'Profile Saved'}
            </>
          ) : saving ? (
            isHi ? 'सहेजा जा रहा है...' : 'Saving...'
          ) : isHi ? (
            'परिवर्तन सहेजें'
          ) : (
            'Save Changes'
          )}
        </button>
      </form>

      {/* App Preferences */}
      <div className="rounded-2xl border border-[var(--v2w-border)] bg-[var(--v2w-card)] p-4 space-y-2.5">
        <p className="text-xs font-semibold text-[var(--v2w-muted)]">
          {isHi ? 'ऐप प्राथमिकताएं' : 'Preferences'}
        </p>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--v2w-surface)] px-3.5 text-sm font-medium text-[var(--v2w-text)]"
        >
          <span className="flex items-center gap-2">
            <Languages className="h-4 w-4 text-[var(--v2w-accent)]" />
            {isHi ? 'भाषा' : 'Language'}
          </span>
          <span className="font-semibold text-[var(--v2w-accent)]">
            {isHi ? 'हिन्दी / Hinglish' : 'English'}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[var(--v2w-surface)] px-3.5 text-sm font-medium text-[var(--v2w-text)]"
        >
          <span className="flex items-center gap-2">
            {theme === 'light' ? (
              <Moon className="h-4 w-4 text-[var(--v2w-accent)]" />
            ) : (
              <Sun className="h-4 w-4 text-[#F0B43C]" />
            )}
            {isHi ? 'थीम मोड' : 'Appearance'}
          </span>
          <span className="font-semibold text-[var(--v2w-accent)]">
            {theme === 'light' ? 'Terracotta Ivory' : 'Roasted Espresso'}
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={onLogout}
        data-testid="logout-button"
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--v2w-accent)]/40 bg-[var(--v2w-card)] px-4 text-sm font-semibold text-[var(--v2w-accent)] hover:bg-[var(--v2w-accent)]/10"
      >
        <LogOut className="h-4 w-4" />
        {isHi ? 'लॉग आउट करें' : 'Sign Out'}
      </button>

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
