import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { usePublicIdCard } from '../hooks/useIdCard';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { Loader } from '../components/Loader';
import { Activity, Share2, Copy, Lock, AlertCircle, ArrowLeft, Printer } from 'lucide-react';
import toast from 'react-hot-toast';

export const PublicIdCard: React.FC = () => {
  const { cardId } = useParams<{ cardId: string }>();
  const { data: card, isLoading, error } = usePublicIdCard(cardId);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/id-card/${cardId || ''}`
      : `/id-card/${cardId || ''}`;

  const errorCode = error?.response?.data?.error?.code;
  const errorMessage =
    error?.response?.data?.error?.message ||
    'This Digital ID Card could not be found or is unavailable.';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Digital ID Card link copied!');
    } catch {
      toast.error('Could not copy link. Please copy the URL from the address bar.');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share && card) {
      try {
        await navigator.share({
          title: `${card.fullName} — Emergency & Blood Donor ID Card`,
          text: `Emergency ID Card for ${card.fullName} (Blood Group: ${card.bloodGroup.replace('_POS', '+').replace('_NEG', '-')})`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    handleCopyLink();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 px-4 py-8 sm:py-12 relative overflow-hidden font-sans">
      {/* Subtle Background Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-rose-900/15 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-2xl mx-auto relative z-10 space-y-6">
        {/* Top Minimal Nav Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
          >
            <div className="w-7 h-7 rounded-lg bg-rose-600 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
              <Activity className="w-4 h-4" />
            </div>
            <span className="font-bold text-white text-sm font-display">
              Life<span className="text-rose-500">Link</span>
            </span>
          </Link>

          {card && (
            <div className="flex items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-slate-400" />
                Print
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-rose-400" />
                Copy Link
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors cursor-pointer shadow-md shadow-rose-600/20"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          )}
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="p-16 rounded-3xl border border-slate-800 bg-slate-900/40 flex flex-col items-center justify-center gap-4 text-center">
            <Loader size="lg" />
            <p className="text-sm text-slate-400 font-medium">
              Loading Community Emergency ID Card...
            </p>
          </div>
        )}

        {/* Private / Disabled State */}
        {!isLoading && errorCode === 'CARD_PRIVATE' && (
          <div className="p-10 rounded-3xl border border-amber-500/30 bg-slate-900/60 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-white font-display">
                Digital ID Card Is Currently Private
              </h1>
              <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                {errorMessage}
              </p>
            </div>
            <div className="pt-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Rakthayatra
              </Link>
            </div>
          </div>
        )}

        {/* Not Found / Error State */}
        {!isLoading && error && errorCode !== 'CARD_PRIVATE' && (
          <div className="p-10 rounded-3xl border border-rose-500/30 bg-slate-900/60 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center mx-auto">
              <AlertCircle className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-white font-display">
                Digital ID Card Not Found
              </h1>
              <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
                {errorMessage}
              </p>
            </div>
            <div className="pt-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Visit Rakthayatra Platform
              </Link>
            </div>
          </div>
        )}

        {/* Public Digital ID Card */}
        {!isLoading && card && <DigitalIdCard card={card} shareUrl={shareUrl} />}
      </div>
    </div>
  );
};

export default PublicIdCard;
