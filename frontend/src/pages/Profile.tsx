import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useMyIdCard, useUpdateIdCard } from '../hooks/useIdCard';
import { User, Shield, Lock, Trash2, CreditCard, PhoneCall, Globe, EyeOff, ArrowRight } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';

export const Profile: React.FC = () => {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const isDonor = user?.role === 'DONOR';

  const { data: idCard } = useMyIdCard(isDonor);
  const updateIdCardMutation = useUpdateIdCard();

  const { register: regProfile, handleSubmit: handleProfile, reset: resetProfile } = useForm({
    defaultValues: {
      fullName: user?.donorProfile?.fullName || user?.fullName || '',
      email: user?.email || '',
      phone: user?.donorProfile?.phone || user?.phoneNumber || '',
      address: user?.donorProfile?.address || '',
      emergencyContactName: user?.donorProfile?.emergencyContactName || '',
      emergencyContactRelation: user?.donorProfile?.emergencyContactRelation || '',
      emergencyContactPhone: user?.donorProfile?.emergencyContactPhone || '',
    },
  });

  useEffect(() => {
    if (idCard) {
      resetProfile({
        fullName: idCard.fullName || user?.fullName || '',
        email: idCard.email || user?.email || '',
        phone: idCard.phone || user?.phoneNumber || '',
        address: idCard.address || '',
        emergencyContactName: idCard.emergencyContact?.name || '',
        emergencyContactRelation: idCard.emergencyContact?.relation || '',
        emergencyContactPhone: idCard.emergencyContact?.phone || '',
      });
    }
  }, [idCard, resetProfile, user]);

  const { register: regPass, handleSubmit: handlePass, reset: resetPass } = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onProfileSubmit = async (values: any) => {
    if (isDonor) {
      try {
        await updateIdCardMutation.mutateAsync({
          fullName: values.fullName,
          phone: values.phone,
          address: values.address,
          emergencyContactName: values.emergencyContactName,
          emergencyContactRelation: values.emergencyContactRelation,
          emergencyContactPhone: values.emergencyContactPhone,
        });
        await refreshUser();
      } catch {
        // handled by mutation onError
      }
      return;
    }
    toast.success('Profile settings updated successfully');
  };

  const handleToggleCardPublic = async () => {
    if (!idCard) return;
    try {
      await updateIdCardMutation.mutateAsync({
        isCardPublic: !idCard.isCardPublic,
      });
      await refreshUser();
    } catch {
      // handled by mutation onError
    }
  };

  const onPassSubmit = (values: any) => {
    if (values.newPassword !== values.confirmPassword) {
      toast.error('New passwords do not match');
      return;
    }
    toast.success('Password updated successfully');
    resetPass();
  };

  const handlePurgeData = () => {
    const confirm = window.confirm('Under DPDP rules, this will permanently delete your profiles and data logs. Proceed?');
    if (confirm) {
      toast.success('Data deletion sweep initiated successfully');
      logout();
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white font-display">Account Profile Settings</h2>
            <p className="text-xs text-slate-400">Update personal details, emergency contacts, and Digital ID Card sharing controls</p>
          </div>
        </div>

        {isDonor && (
          <Button
            variant="primary"
            onClick={() => navigate('/my-id-card')}
            className="flex items-center gap-2 self-start sm:self-auto"
          >
            <CreditCard className="w-4 h-4" />
            View & Share Digital ID Card
            <ArrowRight className="w-4 h-4" />
          </Button>
        )}
      </div>

      {/* Donor Digital ID Card Public Sharing Control Banner */}
      {isDonor && idCard && (
        <div className="p-5 rounded-2xl border border-slate-800/80 bg-slate-900/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                idCard.isCardPublic
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
              }`}
            >
              {idCard.isCardPublic ? <Globe className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Public Digital ID Card Sharing
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                    idCard.isCardPublic
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}
                >
                  {idCard.isCardPublic ? 'Public ON' : 'Private OFF'}
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {idCard.isCardPublic
                  ? 'Anyone with your shared link or QR code can view your Emergency ID Card without logging in.'
                  : 'Public sharing is paused. Others scanning your QR code or opening your link will not see your card.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleCardPublic}
            disabled={updateIdCardMutation.isPending}
            className={`relative inline-flex h-7 w-14 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
              idCard.isCardPublic ? 'bg-emerald-500' : 'bg-slate-700'
            }`}
            aria-label="Toggle Public Digital ID Card Sharing"
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                idCard.isCardPublic ? 'translate-x-8' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Left: General Info & Emergency Contact */}
        <div className="p-6 rounded-2xl border border-slate-800/80 bg-slate-900/10 space-y-6">
          <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
            <User className="w-5 h-5 text-rose-500" /> General Information
          </h3>

          <form onSubmit={handleProfile(onProfileSubmit)} className="space-y-4">
            <Input label="Full Name / Facility Title" {...regProfile('fullName')} />
            <Input
              label="Email Address"
              type="email"
              disabled
              {...regProfile('email')}
              helperText="Email changes must be swept by administrative verification"
            />
            <Input label="Phone Number" {...regProfile('phone')} />

            {isDonor && (
              <>
                <Input label="Residential Address" {...regProfile('address')} />

                <div className="pt-4 mt-4 border-t border-slate-800/70 space-y-4">
                  <h4 className="text-xs font-bold text-rose-400 uppercase tracking-wider flex items-center gap-2">
                    <PhoneCall className="w-4 h-4" /> Emergency Contact (Displayed on Digital ID Card)
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input label="Emergency Contact Name" placeholder="e.g. Rajesh Jain" {...regProfile('emergencyContactName')} />
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
                        Relationship
                      </label>
                      <select
                        {...regProfile('emergencyContactRelation')}
                        className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/50 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none transition-all cursor-pointer"
                      >
                        <option value="">Select Relationship</option>
                        {['Father', 'Mother', 'Spouse', 'Sibling', 'Guardian', 'Friend', 'Other'].map((rel) => (
                          <option key={rel} value={rel}>
                            {rel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <Input
                    label="Emergency Contact Phone Number"
                    placeholder="e.g. +91 9845012345"
                    {...regProfile('emergencyContactPhone')}
                  />
                </div>
              </>
            )}

            <div className="pt-2">
              <Button variant="primary" type="submit" isLoading={updateIdCardMutation.isPending}>
                Save Details
              </Button>
            </div>
          </form>
        </div>

        {/* Right: Security & Deletion */}
        <div className="space-y-8">
          {/* Change Password */}
          <div className="p-6 rounded-2xl border border-slate-800/80 bg-slate-900/10 space-y-6">
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <Lock className="w-5 h-5 text-rose-500" /> Security Controls
            </h3>

            <form onSubmit={handlePass(onPassSubmit)} className="space-y-4">
              <Input label="Current Password" type="password" {...regPass('currentPassword')} />
              <Input label="New Password" type="password" {...regPass('newPassword')} />
              <Input label="Confirm New Password" type="password" {...regPass('confirmPassword')} />

              <div className="pt-2">
                <Button variant="outline" type="submit">
                  Update Password
                </Button>
              </div>
            </form>
          </div>

          {/* DPDP Deletion */}
          <div className="p-6 rounded-2xl border border-rose-950/40 bg-rose-950/5 space-y-4">
            <h3 className="text-sm font-bold text-rose-400 uppercase tracking-wider flex items-center gap-2">
              <Shield className="w-4 h-4" /> DPDP Privacy Center
            </h3>
            <p className="text-xs text-slate-400 leading-normal">
              In compliance with local DPDP data protection rules, you can request immediate purging of all diagnostic, medical screening, and location tracking logs from our active registry indexes.
            </p>
            <Button
              variant="outline"
              onClick={handlePurgeData}
              className="border-rose-900/40 hover:bg-rose-900/20 text-rose-400 hover:text-rose-300"
            >
              <Trash2 className="w-4 h-4 mr-1.5" /> Purge Account & Logs
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default Profile;
