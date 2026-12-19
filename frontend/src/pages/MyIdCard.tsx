import React, { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import {
  CreditCard,
  Copy,
  ExternalLink,
  Share2,
  Globe,
  EyeOff,
  Save,
  ShieldAlert,
  Printer,
} from 'lucide-react';
import { useMyIdCard, useUpdateIdCard } from '../hooks/useIdCard';
import { useAuth } from '../hooks/useAuth';
import { DigitalIdCard } from '../components/DigitalIdCard';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Loader } from '../components/Loader';
import toast from 'react-hot-toast';

interface CardEditFormValues {
  fullName: string;
  phone: string;
  address: string;
  bloodGroup: string;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
}

export const MyIdCard: React.FC = () => {
  const { refreshUser } = useAuth();
  const { data: card, isLoading, isError, refetch } = useMyIdCard(true);
  const updateMutation = useUpdateIdCard();

  const { register, handleSubmit, reset } = useForm<CardEditFormValues>({
    defaultValues: {
      fullName: '',
      phone: '',
      address: '',
      bloodGroup: 'O_POS',
      emergencyContactName: '',
      emergencyContactRelation: '',
      emergencyContactPhone: '',
    },
  });

  useEffect(() => {
    if (card) {
      reset({
        fullName: card.fullName || '',
        phone: card.phone || '',
        address: card.address || '',
        bloodGroup: card.bloodGroup || 'O_POS',
        emergencyContactName: card.emergencyContact?.name || '',
        emergencyContactRelation: card.emergencyContact?.relation || '',
        emergencyContactPhone: card.emergencyContact?.phone || '',
      });
    }
  }, [card, reset]);

  const shareUrl =
    card && typeof window !== 'undefined'
      ? `${window.location.origin}/id-card/${card.cardId}`
      : '';

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Public Digital ID Card link copied to clipboard!');
    } catch {
      toast.error('Unable to copy link automatically.');
    }
  };

  const handleShare = async () => {
    if (!card || !shareUrl) return;
    const shareText = `Here is my Rakthayatra (LifeLink) Emergency & Blood Donor ID Card (${card.bloodGroup
      .replace('_POS', '+')
      .replace('_NEG', '-')}). View without login: ${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${card.fullName} — Digital Emergency ID Card`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Fall through to WhatsApp/Copy
      }
    }
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
  };

  const handleTogglePublic = async () => {
    if (!card) return;
    try {
      await updateMutation.mutateAsync({ isCardPublic: !card.isCardPublic });
      await refreshUser();
    } catch {
      // handled in mutation
    }
  };

  const onSaveDetails = async (values: CardEditFormValues) => {
    try {
      await updateMutation.mutateAsync({
        fullName: values.fullName.trim(),
        phone: values.phone.trim(),
        address: values.address.trim(),
        bloodGroup: values.bloodGroup,
        emergencyContactName: values.emergencyContactName.trim(),
        emergencyContactRelation: values.emergencyContactRelation.trim(),
        emergencyContactPhone: values.emergencyContactPhone.trim(),
      });
      await refreshUser();
    } catch {
      // handled in mutation
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
        <Loader size="lg" />
        <p className="text-xs text-slate-400">Generating your Digital Emergency ID Card...</p>
      </div>
    );
  }

  if (isError || !card) {
    return (
      <div className="p-8 rounded-2xl border border-rose-500/30 bg-slate-900/30 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
        <h3 className="text-lg font-bold text-white">Unable to Load Digital ID Card</h3>
        <p className="text-xs text-slate-400">
          Please make sure you are signed in with a Blood Donor account and try again.
        </p>
        <Button variant="primary" onClick={() => refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white font-display">
              My Digital Emergency ID Card
            </h2>
            <p className="text-xs text-slate-400">
              Share your live Emergency & Blood Donor ID link or QR code — viewable without logging in
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()} className="flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5" />
            Print
          </Button>
          <Button variant="outline" size="sm" onClick={handleCopyLink} className="flex items-center gap-1.5">
            <Copy className="w-3.5 h-3.5" />
            Copy Link
          </Button>
          <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Public View
          </a>
          <Button variant="primary" size="sm" onClick={handleShare} className="flex items-center gap-1.5">
            <Share2 className="w-3.5 h-3.5" />
            Share Card
          </Button>
        </div>
      </div>

      {/* Public Sharing Control Bar */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-800/80 bg-slate-900/30 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              card.isCardPublic
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                : 'bg-amber-500/10 text-amber-400 border border-amber-500/25'
            }`}
          >
            {card.isCardPublic ? <Globe className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-white">Public Link & QR Code Access</span>
              <span
                className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                  card.isCardPublic
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                }`}
              >
                {card.isCardPublic ? 'Public ON' : 'Private OFF'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {card.isCardPublic
                ? 'Anyone opening your shared link or scanning your QR code can view this card without logging in.'
                : 'Public sharing is currently turned OFF. Turn it ON to let others view your shared link or QR code.'}
            </p>
            {card.isCardPublic && shareUrl && (
              <p className="text-[11px] font-mono text-rose-400/90 mt-1 break-all">{shareUrl}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleTogglePublic}
          disabled={updateMutation.isPending}
          className={`relative inline-flex h-7 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 self-start lg:self-center ${
            card.isCardPublic ? 'bg-emerald-500' : 'bg-slate-700'
          }`}
          aria-label="Toggle Public Sharing"
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              card.isCardPublic ? 'translate-x-8' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Main Split: Live Card Preview + Edit Details Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7">
          <DigitalIdCard card={card} shareUrl={shareUrl} />
        </div>

        {/* Edit Details Form */}
        <div className="xl:col-span-5 p-6 rounded-2xl border border-slate-800/80 bg-slate-900/20 space-y-5">
          <div>
            <h3 className="text-base font-bold text-white font-display">
              Edit Card & Emergency Contact Details
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Changes update your live Digital ID Card and shared link immediately.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSaveDetails)} className="space-y-4">
            <Input label="Full Name" {...register('fullName', { required: true })} />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Phone Number" {...register('phone', { required: true })} />
              <div className="space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                  Blood Group
                </label>
                <select
                  {...register('bloodGroup')}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-all cursor-pointer"
                >
                  {['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg.replace('_POS', '+').replace('_NEG', '-')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input label="Address" {...register('address')} />

            <div className="pt-3 border-t border-slate-800/70 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-rose-400">
                Emergency Contact (ICE)
              </h4>

              <Input
                label="Emergency Contact Name"
                placeholder="e.g. Rajesh Jain"
                {...register('emergencyContactName')}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                    Relationship
                  </label>
                  <select
                    {...register('emergencyContactRelation')}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-all cursor-pointer"
                  >
                    <option value="">Select</option>
                    {['Father', 'Mother', 'Spouse', 'Sibling', 'Guardian', 'Friend', 'Other'].map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  label="Emergency Phone"
                  placeholder="+91 9845012345"
                  {...register('emergencyContactPhone')}
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              isLoading={updateMutation.isPending}
              className="w-full flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              Save Digital ID Card
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default MyIdCard;
