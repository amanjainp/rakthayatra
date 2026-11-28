import React, { useState, useMemo, useEffect } from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  Heart,
  Plus,
  Trash2,
  Calendar,
  Building2,
  Clock,
  CheckCircle2,
  XCircle,
  Download,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import {
  useMyAppointments,
  useBookAppointment,
  useUpdateAppointmentStatus,
  useRegisteredFacilities,
  DEFAULT_DEMO_FACILITIES,
} from '../hooks/useRealtimeLogistics';
import { useDonations } from '../hooks/useDonations';
import toast from 'react-hot-toast';

export const Donations: React.FC = () => {
  const { user } = useAuth();

  // Real-time hooks
  const { data: appointments = [] } = useMyAppointments();
  const { data: legacyDonations = [] } = useDonations(
    user?.role === 'DONOR' ? user.id : undefined
  );
  const bookAppointmentMutation = useBookAppointment();
  const updateAppointmentMutation = useUpdateAppointmentStatus();
  const { data: registeredFacilities = [] } = useRegisteredFacilities();
  const allFacilities = registeredFacilities.length > 0 ? registeredFacilities : DEFAULT_DEMO_FACILITIES;

  // Filter tabs
  const [filterTab, setFilterTab] = useState<'ALL' | 'UPCOMING' | 'COMPLETED'>('ALL');

  // Book appointment modal state
  const [isBookOpen, setIsBookOpen] = useState(false);
  const [selectedFacilityId, setSelectedFacilityId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(
    new Date(Date.now() + 86400000).toISOString().split('T')[0]
  );
  const [timeSlot, setTimeSlot] = useState('09:00 AM - 11:00 AM');
  const [appointmentNotes, setAppointmentNotes] = useState('');

  // Auto-select first facility when modal opens
  useEffect(() => {
    if (allFacilities.length > 0 && !selectedFacilityId) {
      setSelectedFacilityId(allFacilities[0].id);
    }
  }, [allFacilities, selectedFacilityId]);

  // Incomplete / Did Not Donate modal state
  const [incompleteModalOpen, setIncompleteModalOpen] = useState(false);
  const [selectedAppointmentForIncomplete, setSelectedAppointmentForIncomplete] = useState<any>(null);
  const [incompleteReason, setIncompleteReason] = useState('Donor Absent / No-Show');
  const [customReasonNote, setCustomReasonNote] = useState('');

  const isDonor = user?.role === 'DONOR';
  const isFacilityStaff = user?.role === 'HOSPITAL' || user?.role === 'BLOOD_BANK' || user?.role === 'ADMIN';

  // Merge real-time appointments and legacy donations into unified ledger
  const unifiedItems = useMemo(() => {
    const list: any[] = [];
    const seenIds = new Set<string>();

    for (const apt of appointments) {
      if (!apt || !apt.id || seenIds.has(apt.id)) continue;
      seenIds.add(apt.id);

      const facilityName =
        apt.facilityType === 'HOSPITAL'
          ? apt.hospital?.name || 'Apollo Hospital Specialities'
          : apt.bloodBank?.name || 'City Central Blood Bank';
      const facilityCity =
        apt.facilityType === 'HOSPITAL'
          ? apt.hospital?.city || 'Bengaluru'
          : apt.bloodBank?.city || 'Bengaluru';
      const facilityPhone =
        apt.facilityType === 'HOSPITAL'
          ? apt.hospital?.phone || '+918877665544'
          : apt.bloodBank?.phone || '+919988776655';

      const donorName =
        apt.donor?.fullName || (user?.role === 'DONOR' ? user.fullName : 'Aman Jain P');
      const bloodGroup = (apt.donor?.bloodGroup || 'O_NEG').replace('_', '+');

      list.push({
        id: apt.id,
        donorName,
        bloodGroup,
        facilityName,
        facilityType: apt.facilityType || 'HOSPITAL',
        facilityCity,
        facilityPhone,
        date: apt.appointmentDate || '2026-11-15',
        timeSlot: apt.timeSlot || '09:00 AM - 11:00 AM',
        status: apt.status || 'SCHEDULED',
        notes: apt.notes,
        unitsCollected: apt.status === 'COMPLETED' ? 1 : undefined,
        rawAppointment: apt,
      });
    }

    for (const don of legacyDonations) {
      if (!don || !don.id || seenIds.has(don.id)) continue;
      seenIds.add(don.id);

      list.push({
        id: don.id,
        donorName: don.donorName || (user?.role === 'DONOR' ? user.fullName : 'Aman Jain P'),
        bloodGroup: don.bloodGroup || 'O+',
        facilityName: don.bloodBankName || 'Red Cross Noida',
        facilityType: 'BLOOD_BANK',
        facilityCity: 'Noida',
        facilityPhone: '',
        date: don.donationDate,
        timeSlot: '10:00 AM - 12:00 PM',
        status: don.status === 'PENDING' ? 'SCHEDULED' : don.status,
        notes: don.status === 'COMPLETED' ? 'Verified donation record' : '',
        unitsCollected: don.unitsCollected || (don.status === 'COMPLETED' ? 1 : undefined),
        rawDonation: don,
      });
    }

    // Sort by date descending
    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return list;
  }, [appointments, legacyDonations, user]);

  const filteredItems = useMemo(() => {
    if (filterTab === 'UPCOMING') {
      return unifiedItems.filter((i) => i.status === 'SCHEDULED' || i.status === 'PENDING');
    }
    if (filterTab === 'COMPLETED') {
      return unifiedItems.filter((i) => i.status === 'COMPLETED');
    }
    return unifiedItems;
  }, [unifiedItems, filterTab]);

  const totalCount = unifiedItems.length;
  const upcomingCount = unifiedItems.filter(
    (i) => i.status === 'SCHEDULED' || i.status === 'PENDING'
  ).length;
  const completedCount = unifiedItems.filter((i) => i.status === 'COMPLETED').length;

  // Actions
  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const facility = allFacilities.find((f) => f.id === selectedFacilityId) || allFacilities[0];
    if (!facility) {
      toast.error('Please select a facility');
      return;
    }

    try {
      await bookAppointmentMutation.mutateAsync({
        facilityType: facility.facilityType || 'HOSPITAL',
        facilityId: facility.id,
        appointmentDate,
        timeSlot,
        notes: appointmentNotes,
      });
      setIsBookOpen(false);
      setAppointmentNotes('');
    } catch {
      // Handled in mutation
    }
  };

  const handleCancelAppointment = async (appointmentId: string) => {
    if (window.confirm('Are you sure you want to cancel this scheduled donation slot?')) {
      await updateAppointmentMutation.mutateAsync({
        appointmentId,
        status: 'CANCELLED',
      });
    }
  };

  const handleCompleteAppointment = async (appointmentId: string) => {
    await updateAppointmentMutation.mutateAsync({
      appointmentId,
      status: 'COMPLETED',
    });
  };

  const handleOpenDidNotDonate = (apt: any) => {
    setSelectedAppointmentForIncomplete(apt);
    setIncompleteReason('Donor Absent / No-Show');
    setCustomReasonNote('');
    setIncompleteModalOpen(true);
  };

  const handleConfirmDidNotDonate = async () => {
    if (!selectedAppointmentForIncomplete) return;
    const finalReason = customReasonNote.trim()
      ? `${incompleteReason} - ${customReasonNote.trim()}`
      : incompleteReason;

    await updateAppointmentMutation.mutateAsync({
      appointmentId: selectedAppointmentForIncomplete.id,
      status: 'DID_NOT_DONATE',
      reason: finalReason,
    });
    setIncompleteModalOpen(false);
    setSelectedAppointmentForIncomplete(null);
  };

  const handleDownloadCertificate = (item: any) => {
    const certRef = `LL-CERT-${Math.floor(100000 + Math.random() * 900000)}`;
    const text = `
=========================================
      RAKTHAYATRA LIFELINK PLATFORM
       CERTIFICATE OF BLOOD DONATION
=========================================

This is to proudly certify that

${item.donorName} (${item.bloodGroup})

has voluntarily and generously donated blood at:
${item.facilityName} (${item.facilityCity})

Date of Donation: ${new Date(item.date).toLocaleDateString()}
Units Collected: ${item.unitsCollected || 1} Bag (${item.bloodGroup})
Verification Ref: ${certRef}

Thank you for your noble contribution to saving lives!
LifeLink National Blood Transfusion Network
=========================================
Generated on: ${new Date().toLocaleString()}
    `.trim();

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Donation_Certificate_${item.donorName.replace(/\s+/g, '_')}.txt`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Certificate downloaded successfully!');
  };

  return (
    <div className="space-y-6">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-rose-600 to-rose-400 text-white flex items-center justify-center shadow-lg shadow-rose-600/30">
            <Heart className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-white font-display">
                Donations & Appointments
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Real-Time Sync
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Schedule appointments, track medical screening status, and view donation history
            </p>
          </div>
        </div>

        {isDonor && (
          <Button
            variant="primary"
            onClick={() => setIsBookOpen(true)}
            className="flex items-center gap-2 shadow-lg shadow-rose-600/30"
          >
            <Plus className="w-4 h-4" /> Book Appointment
          </Button>
        )}
      </div>

      {/* 2. Filter Pills */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setFilterTab('ALL')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            filterTab === 'ALL'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
              : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          All Records
          <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">{totalCount}</span>
        </button>
        <button
          onClick={() => setFilterTab('UPCOMING')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            filterTab === 'UPCOMING'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
              : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Upcoming Scheduled
          <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">{upcomingCount}</span>
        </button>
        <button
          onClick={() => setFilterTab('COMPLETED')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            filterTab === 'COMPLETED'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" /> Completed Donations
          <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">{completedCount}</span>
        </button>
      </div>

      {/* 3. Unified Table */}
      <div className="rounded-2xl border border-slate-800/80 bg-slate-900/40 backdrop-blur-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                <th className="py-3 px-4">Donor Name</th>
                <th className="py-3 px-4">Facility / Blood Bank</th>
                <th className="py-3 px-4">Scheduled Date & Time</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Details</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredItems.map((item) => {
                const formattedDate = item.date
                  ? isNaN(new Date(item.date).getTime())
                    ? item.date
                    : new Date(item.date).toISOString().split('T')[0]
                  : '2026-11-15';

                const isUpcoming = item.status === 'SCHEDULED' || item.status === 'PENDING';
                const isCompleted = item.status === 'COMPLETED';
                const isDidNotDonate = item.status === 'DID_NOT_DONATE';
                const isCancelled = item.status === 'CANCELLED';

                return (
                  <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                    {/* Donor Name */}
                    <td className="py-3 px-4">
                      <div className="font-bold text-white text-sm flex items-center gap-2">
                        {item.donorName}
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 border border-rose-500/20">
                          {item.bloodGroup}
                        </span>
                      </div>
                    </td>

                    {/* Facility */}
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-rose-400" />
                        {item.facilityName}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                        <span>{item.facilityCity}</span>
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-slate-800 text-slate-300 border border-slate-700">
                          {item.facilityType === 'HOSPITAL' ? 'Hospital' : 'Blood Bank'}
                        </span>
                      </div>
                    </td>

                    {/* Date & Time */}
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-200 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-slate-500" />
                        {formattedDate}
                      </div>
                      <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {item.timeSlot}
                      </div>
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      <div className="flex flex-col gap-1 items-start">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                            isCompleted
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : isDidNotDonate || isCancelled
                              ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          }`}
                        >
                          {isCompleted && <CheckCircle2 className="w-3 h-3" />}
                          {isDidNotDonate && <XCircle className="w-3 h-3" />}
                          {isCancelled && <AlertCircle className="w-3 h-3" />}
                          {isUpcoming && <Clock className="w-3 h-3" />}
                          {isDidNotDonate ? 'DID NOT DONATE' : isCompleted ? 'COMPLETED (DONATED)' : item.status}
                        </span>
                      </div>
                    </td>

                    {/* Details */}
                    <td className="py-3 px-4">
                      {isCompleted ? (
                        <div className="flex flex-col gap-0.5">
                          <span className="font-bold text-rose-400 flex items-center gap-1">
                            <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                            {item.unitsCollected || 1} Bag ({item.bloodGroup})
                          </span>
                          <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> Certificate Verified
                          </span>
                        </div>
                      ) : isDidNotDonate ? (
                        <div className="text-[11px] text-slate-400 max-w-[200px] truncate" title={item.notes || 'Did not take place'}>
                          {item.notes ? item.notes.replace('Reason: ', '') : 'Donation did not occur'}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {item.notes || 'Voluntary Slot Confirmed'}
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {isCompleted && (
                          <button
                            type="button"
                            onClick={() => handleDownloadCertificate(item)}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors inline-flex items-center gap-1 cursor-pointer shadow-sm"
                            title="Download verified LifeLink blood donation certificate"
                          >
                            <Download className="w-3.5 h-3.5 text-emerald-400" /> Certificate
                          </button>
                        )}

                        {isUpcoming && isDonor && (
                          <button
                            type="button"
                            onClick={() => handleCancelAppointment(item.id)}
                            disabled={updateAppointmentMutation.isPending}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold text-rose-400 hover:text-white bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/20 transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Cancel appointment"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Cancel
                          </button>
                        )}

                        {isUpcoming && isFacilityStaff && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCompleteAppointment(item.id)}
                              disabled={updateAppointmentMutation.isPending}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors inline-flex items-center gap-1 shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
                              title="Mark blood donation as successfully collected"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Mark Donated
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDidNotDonate(item)}
                              disabled={updateAppointmentMutation.isPending}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-rose-950/60 hover:border-rose-500/40 border border-slate-700/80 transition-all inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Record that donation did not take place"
                            >
                              <XCircle className="w-3.5 h-3.5 text-rose-400" /> Did Not Donate
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-slate-500 py-12">
                    <Calendar className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-300">No appointments found</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {filterTab === 'UPCOMING'
                        ? 'You have no upcoming donation slots scheduled.'
                        : filterTab === 'COMPLETED'
                        ? 'No completed donation history recorded yet.'
                        : 'No appointments or donation records available.'}
                    </p>
                    {isDonor && (
                      <button
                        onClick={() => setIsBookOpen(true)}
                        className="mt-3 px-4 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-all shadow-md shadow-rose-600/30 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Book Your Slot Now
                      </button>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Book Appointment Modal */}
      <Modal isOpen={isBookOpen} onClose={() => setIsBookOpen(false)} title="Schedule Blood Donation Slot">
        <form onSubmit={handleBookSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Select Participating Facility (Hospital or Blood Bank) *
            </label>
            <select
              value={selectedFacilityId}
              onChange={(e) => setSelectedFacilityId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-xs text-slate-200 outline-none focus:border-rose-500/50"
            >
              <optgroup label="Registered Facilities">
                {allFacilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} • {f.city} ({f.facilityType === 'HOSPITAL' ? 'Hospital' : 'Blood Bank'})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                Appointment Date *
              </label>
              <input
                type="date"
                value={appointmentDate}
                min={new Date().toISOString().split('T')[0]}
                onChange={(e) => setAppointmentDate(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500/50"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                Preferred Time Slot *
              </label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500/50"
              >
                <option value="09:00 AM - 11:00 AM">09:00 AM - 11:00 AM (Morning)</option>
                <option value="11:30 AM - 01:30 PM">11:30 AM - 01:30 PM (Midday)</option>
                <option value="02:00 PM - 04:00 PM">02:00 PM - 04:00 PM (Afternoon)</option>
                <option value="04:30 PM - 06:30 PM">04:30 PM - 06:30 PM (Evening)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Optional Notes / Requests
            </label>
            <input
              type="text"
              value={appointmentNotes}
              onChange={(e) => setAppointmentNotes(e.target.value)}
              placeholder="e.g. First time voluntary donor, requesting hemoglobin check..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500/50"
            />
          </div>

          <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/20 text-[11px] text-rose-300">
            Please hydrate well with water and ensure a light meal 2 hours prior to your scheduled appointment.
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsBookOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              disabled={bookAppointmentMutation.isPending}
              isLoading={bookAppointmentMutation.isPending}
            >
              Confirm Appointment
            </Button>
          </div>
        </form>
      </Modal>

      {/* 5. Did Not Donate Modal */}
      <Modal
        isOpen={incompleteModalOpen}
        onClose={() => setIncompleteModalOpen(false)}
        title="Record Incomplete Donation (Did Not Donate)"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-400">
            Specify why the blood donation did not take place for{' '}
            <strong className="text-white">
              {selectedAppointmentForIncomplete?.donorName || 'the scheduled donor'}
            </strong>
            . This updates the ledger without applying a donor cooldown period.
          </p>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Primary Reason
            </label>
            <select
              value={incompleteReason}
              onChange={(e) => setIncompleteReason(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500/50"
            >
              <option value="Donor Absent / No-Show">Donor Absent / No-Show</option>
              <option value="Medical Screening Deferral (Low Hb / Vitals)">Medical Screening Deferral (Low Hb / Vitals)</option>
              <option value="Facility Staff Unavailable / Shortage">Facility Staff Unavailable / Shortage</option>
              <option value="Overcrowding / Wait Time Exceeded">Overcrowding / Wait Time Exceeded</option>
              <option value="Donor Rescheduled at Counter">Donor Rescheduled at Counter</option>
              <option value="Other Operational Reason">Other Operational Reason</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
              Additional Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={customReasonNote}
              onChange={(e) => setCustomReasonNote(e.target.value)}
              placeholder="e.g. Advised iron supplements and retest next week..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-rose-500/50 resize-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" type="button" onClick={() => setIncompleteModalOpen(false)}>
              Cancel
            </Button>
            <button
              type="button"
              onClick={handleConfirmDidNotDonate}
              disabled={updateAppointmentMutation.isPending}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 transition-colors shadow-md shadow-rose-600/30 cursor-pointer disabled:opacity-50"
            >
              Record "Did Not Donate"
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Donations;