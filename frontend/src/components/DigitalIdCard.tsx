import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Activity,
  Phone,
  Mail,
  MapPin,
  PhoneCall,
  HeartPulse,
  Flame,
  Siren,
  Shield,
  Droplets,
  CheckCircle2,
  ShieldCheck,
  RotateCw,
  Columns2,
  CreditCard,
} from 'lucide-react';
import { DigitalIdCardData, EmergencyHelpline } from '../types';
import { DEFAULT_INDIA_HELPLINES } from '../hooks/useIdCard';

interface DigitalIdCardProps {
  card: DigitalIdCardData;
  shareUrl: string;
}

const formatBloodGroup = (bg: string): string => {
  if (!bg) return 'N/A';
  return bg.replace('_POS', '+').replace('_NEG', '-').replace('_', ' ');
};

const getInitials = (name: string): string => {
  if (!name) return 'RY';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const getHelplineIcon = (category: EmergencyHelpline['category']) => {
  switch (category) {
    case 'EMERGENCY':
      return <Siren className="w-3.5 h-3.5 text-[#9f1239]" />;
    case 'AMBULANCE':
      return <HeartPulse className="w-3.5 h-3.5 text-[#9f1239]" />;
    case 'POLICE':
      return <Shield className="w-3.5 h-3.5 text-slate-700" />;
    case 'FIRE':
      return <Flame className="w-3.5 h-3.5 text-amber-700" />;
    default:
      return <Droplets className="w-3.5 h-3.5 text-[#9f1239]" />;
  }
};

export const DigitalIdCard: React.FC<DigitalIdCardProps> = ({ card, shareUrl }) => {
  const [isFlipped, setIsFlipped] = useState(false);
  const [viewMode, setViewMode] = useState<'flip' | 'both'>('flip');

  const helplines =
    card.emergencyHelplines && card.emergencyHelplines.length > 0
      ? card.emergencyHelplines
      : DEFAULT_INDIA_HELPLINES;

  const bloodBadge = formatBloodGroup(card.bloodGroup);
  const initials = getInitials(card.fullName);
  const hasEmergencyContact =
    Boolean(card.emergencyContact?.name?.trim()) ||
    Boolean(card.emergencyContact?.phone?.trim());

  const cleanTel = (num?: string) => (num ? num.replace(/[^+\d]/g, '') : '');

  const issuedFormatted = (() => {
    try {
      return new Date(card.issuedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return 'Active';
    }
  })();

  /* =====================================================================
     FRONT FACE — Classic Official PVC Blood Donor Identity Card
     ===================================================================== */
  const FrontFace = (
    <div className="relative w-full min-h-[340px] sm:min-h-[365px] rounded-[20px] overflow-hidden bg-[#fcfcfd] text-slate-900 border border-slate-300/90 ring-1 ring-white/40 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.65)] flex flex-col justify-between select-text">
      {/* Subtle diagonal laminated glossy sheen */}
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          background:
            'linear-gradient(125deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 42%, rgba(159,18,57,0.03) 100%)',
        }}
      />

      {/* Subtle watermark emblem in bottom-right background */}
      <div className="pointer-events-none absolute -right-8 bottom-8 opacity-[0.045] text-[#881337]">
        <Activity className="w-48 h-48" strokeWidth={1.2} />
      </div>

      {/* Header Band */}
      <div>
        <div className="relative bg-gradient-to-r from-[#720d27] via-[#9f1239] to-[#881337] px-5 sm:px-6 py-3.5 text-white overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.09] pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)',
              backgroundSize: '12px 12px',
            }}
          />

          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/30 flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5 text-white" strokeWidth={2.2} />
              </div>
              <div className="min-w-0">
                <span className="block text-[9px] font-bold uppercase tracking-[0.22em] text-amber-200/95">
                  Rakthayatra • LifeLink
                </span>
                <span className="block text-sm sm:text-[15px] font-bold tracking-tight text-white font-display truncate">
                  Community Blood Donor ID Card
                </span>
              </div>
            </div>

            {/* Official Blood Group Seal */}
            <div className="shrink-0 bg-white text-[#881337] rounded-xl px-3.5 py-1.5 shadow-md border border-white/90 text-center min-w-[74px]">
              <span className="block text-[7px] font-extrabold uppercase tracking-[0.16em] text-slate-500 leading-none">
                Blood Type
              </span>
              <span className="block text-xl sm:text-2xl font-extrabold tracking-tight leading-none mt-0.5 font-display">
                {bloodBadge}
              </span>
            </div>
          </div>
        </div>

        {/* Classic Metallic Gold Hairline Trim */}
        <div className="h-[3px] w-full bg-gradient-to-r from-[#b45309]/70 via-[#fbbf24] to-[#b45309]/70" />
      </div>

      {/* Center Body — Real PVC Portrait Left + Identity Fields Right */}
      <div className="relative z-10 px-5 sm:px-6 py-4 flex-1 flex flex-col justify-center">
        <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-stretch">
          {/* Left Column: Portrait Monogram Badge + Card Serial */}
          <div className="flex sm:flex-col items-center justify-between sm:justify-start gap-3 sm:w-[116px] shrink-0 w-full sm:border-r sm:border-slate-200/90 sm:pr-4">
            <div className="flex items-center sm:flex-col gap-3">
              {/* Classic Portrait Frame */}
              <div className="relative">
                <div className="w-[78px] h-[90px] sm:w-[92px] sm:h-[106px] rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 text-white flex flex-col items-center justify-center shadow-md ring-2 ring-slate-200 overflow-hidden">
                  <span className="font-display text-2xl sm:text-3xl font-bold tracking-wider">
                    {initials}
                  </span>
                  <span className="text-[7px] uppercase tracking-[0.2em] text-amber-300/90 font-semibold mt-1">
                    Donor Pass
                  </span>
                </div>
                <div
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-white flex items-center justify-center shadow"
                  title="Verified Donor"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 fill-emerald-50" />
                </div>
              </div>

              {/* Member Serial Number & Gold Smart-Chip Accent */}
              <div className="sm:text-center space-y-1">
                <span className="block text-[8px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Member ID
                </span>
                <span className="inline-block font-mono text-[10px] font-extrabold text-slate-800 bg-slate-100 border border-slate-200/90 px-2 py-0.5 rounded">
                  {card.cardNumber}
                </span>
              </div>
            </div>

            {/* Subtle Metallic Chip Motif (classic PVC card detail) */}
            <div className="hidden sm:flex items-center justify-center mt-auto pt-2">
              <div className="w-9 h-6 rounded-md bg-gradient-to-br from-amber-200 via-amber-300 to-amber-500 border border-amber-600/40 shadow-inner grid grid-cols-3 gap-[1px] p-[2px] opacity-85">
                <div className="bg-amber-200/70 rounded-[1px]" />
                <div className="bg-amber-300/70 rounded-[1px]" />
                <div className="bg-amber-200/70 rounded-[1px]" />
                <div className="bg-amber-300/70 rounded-[1px]" />
                <div className="bg-amber-100/80 rounded-[1px]" />
                <div className="bg-amber-300/70 rounded-[1px]" />
              </div>
            </div>
          </div>

          {/* Right Column: Clean Structured Holder Details */}
          <div className="flex-1 min-w-0 w-full flex flex-col justify-between space-y-2.5">
            {/* Name + Verified Pill */}
            <div className="pb-2 border-b border-slate-200/80">
              <div className="flex flex-wrap items-center gap-2 mb-0.5">
                <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.12em] text-emerald-700 bg-emerald-50 border border-emerald-200/90 px-2 py-0.5 rounded">
                  <ShieldCheck className="w-3 h-3" />
                  Verified Donor
                </span>
                {card.isAvailable && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Active
                  </span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight font-display leading-tight truncate">
                {card.fullName}
              </h1>
            </div>

            {/* Holder Contact Rows */}
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <Phone className="w-3.5 h-3.5 text-[#9f1239] shrink-0" />
                <div className="min-w-0 flex-1 flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    Phone
                  </span>
                  {card.phone ? (
                    <a
                      href={`tel:${cleanTel(card.phone)}`}
                      className="text-xs sm:text-[13px] font-bold font-mono text-slate-900 hover:text-[#9f1239] transition-colors"
                    >
                      {card.phone}
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Not provided</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <Mail className="w-3.5 h-3.5 text-[#9f1239] shrink-0" />
                <div className="min-w-0 flex-1 flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    Email
                  </span>
                  <a
                    href={`mailto:${card.email}`}
                    className="text-xs font-semibold text-slate-800 hover:text-[#9f1239] transition-colors truncate max-w-full"
                  >
                    {card.email}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-2.5 pt-0.5">
                <MapPin className="w-3.5 h-3.5 text-[#9f1239] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 leading-none mb-0.5">
                    Address
                  </span>
                  <span className="text-xs font-medium text-slate-700 leading-snug block line-clamp-2">
                    {card.address || 'Not provided'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Front Bottom Footer Strip */}
      <div className="relative z-10 bg-slate-900 px-5 sm:px-6 py-2.5 flex items-center justify-between gap-2 text-[9px] tracking-[0.12em] uppercase text-slate-300">
        <span>
          Issued: <strong className="text-white font-semibold">{issuedFormatted}</strong>
        </span>
        {viewMode === 'flip' ? (
          <button
            type="button"
            onClick={() => setIsFlipped(true)}
            className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-bold cursor-pointer transition-colors print:hidden"
          >
            <span>Emergency Contact & Helplines</span>
            <RotateCw className="w-3 h-3" />
          </button>
        ) : (
          <span className="text-amber-300/90 font-bold">Front Side • Donor Identity</span>
        )}
      </div>
    </div>
  );

  /* =====================================================================
     BACK FACE — Emergency Contact (ICE), QR Pass & India Helplines
     ===================================================================== */
  const BackFace = (
    <div className="relative w-full min-h-[340px] sm:min-h-[365px] rounded-[20px] overflow-hidden bg-[#fcfcfd] text-slate-900 border border-slate-300/90 ring-1 ring-white/40 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.65)] flex flex-col justify-between select-text">
      {/* Classic PVC Card Back Top Magnetic / Security Stripe */}
      <div>
        <div className="bg-slate-900 px-5 sm:px-6 py-3 flex items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <Siren className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.16em] text-white truncate">
              In Case of Emergency • Medical Response
            </span>
          </div>
          <span className="font-mono text-[10px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded shrink-0">
            {card.cardNumber}
          </span>
        </div>
        <div className="h-[2px] w-full bg-gradient-to-r from-[#9f1239] via-rose-500 to-[#9f1239]" />
      </div>

      {/* Back Middle Content: ICE Contact + QR Code */}
      <div className="px-5 sm:px-6 py-3.5 space-y-3.5 flex-1 flex flex-col justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-center">
          {/* Emergency Contact (ICE) Panel (8 cols) */}
          <div className="sm:col-span-8 p-3.5 rounded-xl bg-rose-50/80 border border-rose-200/90 border-l-[4px] border-l-[#9f1239] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-[#9f1239]">
                Emergency Contact (ICE)
              </span>
              {card.emergencyContact?.relation && (
                <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-white text-[#881337] border border-rose-200">
                  {card.emergencyContact.relation}
                </span>
              )}
            </div>

            {hasEmergencyContact ? (
              <div className="space-y-2">
                <div>
                  <p className="text-sm sm:text-base font-extrabold text-slate-900 font-display leading-tight">
                    {card.emergencyContact.name || 'Emergency Contact'}
                  </p>
                  {card.emergencyContact.phone && (
                    <p className="text-xs sm:text-sm font-bold font-mono text-slate-700 mt-0.5">
                      {card.emergencyContact.phone}
                    </p>
                  )}
                </div>

                {card.emergencyContact.phone && (
                  <a
                    href={`tel:${cleanTel(card.emergencyContact.phone)}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9f1239] hover:bg-[#881337] text-white text-[11px] font-bold shadow-sm transition-colors print:hidden"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    Call Emergency Contact
                  </a>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                No emergency contact listed yet. Update from Profile or ID Card settings.
              </p>
            )}
          </div>

          {/* Framed Scannable QR Code (4 cols) */}
          <div className="sm:col-span-4 flex justify-center">
            <div className="relative p-2.5 rounded-xl bg-white border border-slate-200 shadow-sm text-center">
              <span className="absolute top-1.5 left-1.5 w-2 h-2 border-t-2 border-l-2 border-[#9f1239]/50" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 border-t-2 border-r-2 border-[#9f1239]/50" />
              <span className="absolute bottom-1.5 left-1.5 w-2 h-2 border-b-2 border-l-2 border-[#9f1239]/50" />
              <span className="absolute bottom-1.5 right-1.5 w-2 h-2 border-b-2 border-r-2 border-[#9f1239]/50" />

              <QRCodeSVG
                value={shareUrl}
                size={88}
                level="M"
                includeMargin={false}
                bgColor="#ffffff"
                fgColor="#0f172a"
              />
              <span className="block text-[8px] font-extrabold uppercase tracking-[0.12em] text-slate-700 mt-1.5">
                Scan • No Login
              </span>
            </div>
          </div>
        </div>

        {/* India Emergency Helplines (Compact Symmetrical 2x4 Grid) */}
        <div className="pt-2.5 border-t border-slate-200/80">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-slate-500">
              India Emergency Helplines (24×7 Toll-Free — Tap to Dial)
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {helplines.map((item) => {
              const isPrimary = item.number === '112';
              return (
                <a
                  key={`${item.number}-${item.label}`}
                  href={`tel:${item.number}`}
                  title={`${item.label} — ${item.description}`}
                  className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all ${
                    isPrimary
                      ? 'col-span-2 bg-[#9f1239]/[0.07] border-[#9f1239]/35 hover:bg-[#9f1239]/[0.14]'
                      : 'bg-slate-50 border-slate-200/90 hover:border-[#9f1239]/50 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">{getHelplineIcon(item.category)}</span>
                    <span className="text-[10px] font-bold text-slate-800 truncate">
                      {item.label}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-extrabold px-1.5 py-0.5 rounded shrink-0 transition-colors ${
                      isPrimary
                        ? 'bg-[#9f1239] text-white'
                        : 'bg-white border border-slate-200 text-slate-900 group-hover:bg-[#9f1239] group-hover:text-white group-hover:border-[#9f1239]'
                    }`}
                  >
                    {item.number}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </div>

      {/* Back Bottom Official Disclaimer Strip */}
      <div className="bg-slate-100 border-t border-slate-200/90 px-5 sm:px-6 py-2 flex items-center justify-between gap-2 text-[8.5px] text-slate-500">
        <span className="truncate">
          If found or in an emergency, contact ICE above or dial 112 / 108.
        </span>
        {viewMode === 'flip' ? (
          <button
            type="button"
            onClick={() => setIsFlipped(false)}
            className="inline-flex items-center gap-1 text-[#9f1239] hover:text-[#720d27] font-extrabold uppercase tracking-wider shrink-0 cursor-pointer transition-colors print:hidden"
          >
            <RotateCw className="w-3 h-3" />
            Front Side
          </button>
        ) : (
          <span className="font-bold uppercase tracking-wider text-slate-600 shrink-0">
            Back Side • Emergency Info
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-[600px] mx-auto space-y-4">
      {/* Card Controls Bar: Flip Side + View Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        {viewMode === 'flip' ? (
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-900/90 border border-slate-800">
            <button
              type="button"
              onClick={() => setIsFlipped(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                !isFlipped
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Front Side
            </button>
            <button
              type="button"
              onClick={() => setIsFlipped(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                isFlipped
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Back Side (Emergency)
            </button>
          </div>
        ) : (
          <span className="text-xs font-semibold text-slate-400">
            Showing Front & Back Sides
          </span>
        )}

        <div className="flex items-center gap-2">
          {viewMode === 'flip' && (
            <button
              type="button"
              onClick={() => setIsFlipped((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5 text-rose-400" />
              Flip Card
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'flip' ? 'both' : 'flip'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
            title="Switch between 3D Flip Card and Both Sides view"
          >
            {viewMode === 'flip' ? (
              <>
                <Columns2 className="w-3.5 h-3.5 text-slate-400" />
                Show Both Sides
              </>
            ) : (
              <>
                <CreditCard className="w-3.5 h-3.5 text-rose-400" />
                3D Flip View
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mode 1: Interactive 3D Flippable PVC Card */}
      {viewMode === 'flip' && (
        <div
          className="w-full print:hidden"
          style={{ perspective: '1400px' }}
        >
          <div
            className="grid w-full transition-transform duration-700 ease-in-out"
            style={{
              transformStyle: 'preserve-3d',
              transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
          >
            {/* Front 3D Plane */}
            <div
              className={`col-start-1 row-start-1 w-full flex ${
                isFlipped ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {FrontFace}
            </div>

            {/* Back 3D Plane */}
            <div
              className={`col-start-1 row-start-1 w-full flex ${
                isFlipped ? 'pointer-events-auto' : 'pointer-events-none'
              }`}
              style={{
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'rotateY(180deg)',
              }}
            >
              {BackFace}
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: Both Sides Stacked Cleanly (also always rendered when printing) */}
      <div className={viewMode === 'both' ? 'space-y-5' : 'hidden print:block print:space-y-6'}>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-2 print:text-slate-600">
            Front Side — Donor Identity
          </span>
          {FrontFace}
        </div>
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-2 print:text-slate-600">
            Back Side — Emergency Contact, QR & Helplines
          </span>
          {BackFace}
        </div>
      </div>
    </div>
  );
};

export default DigitalIdCard;
