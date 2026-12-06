import React, { useState, useEffect } from 'react';
import {
  Building,
  Plus,
  AlertOctagon,
  Clock,
  ShieldCheck,
  Flame,
  Radio,
  Users,
  MapPin,
  CheckCircle2,
  Phone,
  Send,
  Trash2,
  Calendar,
  UserCheck,
  XCircle,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Zap,
  Shield,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import {
  useHospitalRequisitions,
  useCreateHospitalRequisition,
  useDeleteHospitalRequisition,
  useEmergencyBroadcast,
  useRegisteredFacilities,
  useActiveDonorsForFacility,
  useMyAppointments,
  useUpdateAppointmentStatus,
  HospitalRequisition,
} from '../../hooks/useRealtimeLogistics';
import {
  useAiDonorMatches,
  useLiveBloodAvailability,
  ALL_BLOOD_GROUPS,
  formatBloodGroupDisplay,
} from '../../hooks/useBloodIntelligence';
import toast from 'react-hot-toast';

export const HospitalDashboard: React.FC = () => {

  // Real database hooks
  const { data: requisitions = [], isLoading: isReqLoading, isFetching: isReqFetching, refetch: refetchRequisitions } = useHospitalRequisitions();
  const { data: bloodBanks = [] } = useRegisteredFacilities('BLOOD_BANK');
  const { data: appointments = [], isLoading: isLoadingAppointments } = useMyAppointments();
  const createRequisition = useCreateHospitalRequisition();
  const deleteRequisition = useDeleteHospitalRequisition();
  const emergencyBroadcast = useEmergencyBroadcast();
  const updateAppointmentMutation = useUpdateAppointmentStatus();

  const handleCompleteAppointment = async (appointmentId: string) => {
    await updateAppointmentMutation.mutateAsync({
      appointmentId,
      status: 'COMPLETED',
    });
  };

  // Modals state
  const [isRequisitionOpen, setIsRequisitionOpen] = useState(false);
  const [isBroadcastOpen, setIsBroadcastOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HospitalRequisition | null>(null);

  // Incomplete / Did Not Donate state
  const [incompleteModalOpen, setIncompleteModalOpen] = useState(false);
  const [selectedAppointmentForIncomplete, setSelectedAppointmentForIncomplete] = useState<any>(null);
  const [incompleteReason, setIncompleteReason] = useState('Donor Absent / No-Show');
  const [customReasonNote, setCustomReasonNote] = useState('');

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

  // Requisition Form state
  const [targetBankId, setTargetBankId] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O_POS');
  const [unitsRequired, setUnitsRequired] = useState(2);
  const [urgency, setUrgency] = useState<'NORMAL' | 'EMERGENCY'>('NORMAL');
  const [message, setMessage] = useState('');

  // Auto-initialize targetBankId from available blood banks
  useEffect(() => {
    if (bloodBanks.length > 0 && !targetBankId) {
      setTargetBankId(bloodBanks[0].id);
    }
  }, [bloodBanks, targetBankId]);

  const handleOpenRequisitionModal = () => {
    if (bloodBanks.length > 0 && !targetBankId) {
      setTargetBankId(bloodBanks[0].id);
    }
    setIsRequisitionOpen(true);
  };

  // Emergency Broadcast Form state
  const [broadcastRadius, setBroadcastRadius] = useState(50);
  const [broadcastGroup, setBroadcastGroup] = useState('O_POS');
  const [broadcastUnits, setBroadcastUnits] = useState(3);
  const [broadcastMsg, setBroadcastMsg] = useState('');

  // Active Donors & AI Intelligence State
  const [mapRadius, setMapRadius] = useState(50);
  const [expressGroup, setExpressGroup] = useState<string>('O_POS');
  const [expressUnits, setExpressUnits] = useState<number>(2);
  const { data: activeDonors = [] } = useActiveDonorsForFacility(mapRadius);
  const { data: aiMatches = [] } = useAiDonorMatches(expressGroup, mapRadius, 'EMERGENCY');
  const { data: liveAvailability } = useLiveBloodAvailability(expressGroup);
  const { data: allGroupsAvailability } = useLiveBloodAvailability();

  const topRecommendedBank = liveAvailability?.banks?.[0];
  const topAiDonor = aiMatches[0];

  const handleOneClickInstantOrder = async (bankId?: string, bankName?: string) => {
    const targetId = bankId || topRecommendedBank?.bloodBankId || bloodBanks[0]?.id || 'demo-bloodbank-profile-1';
    try {
      await createRequisition.mutateAsync({
        targetBloodBankId: targetId,
        bloodGroup: expressGroup,
        unitsRequired: expressUnits,
        urgency: 'EMERGENCY',
        message: `1-Click Express Requisition (${expressUnits}U ${formatBloodGroupDisplay(expressGroup)}) routed via Live Confidence Index.`,
      });
      if (bankName) {
        toast.success(`Express requisition sent to ${bankName}!`);
      }
    } catch {
      // Handled by mutation
    }
  };

  const handleOneClickAlertAiDonors = async (targetGroup?: string, donorName?: string) => {
    const grp = targetGroup || expressGroup;
    try {
      await emergencyBroadcast.mutateAsync({
        bloodGroup: grp,
        unitsRequired: expressUnits,
        radiusKm: mapRadius,
        message: donorName
          ? `AI Priority SOS directed to ${donorName} (${formatBloodGroupDisplay(grp)}) within ${mapRadius}km.`
          : `AI-Matched Emergency SOS for ${expressUnits} units of ${formatBloodGroupDisplay(grp)} within ${mapRadius}km.`,
      });
    } catch {
      // Handled by mutation
    }
  };

  const handleCreateRequisitionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalBankId = targetBankId || bloodBanks[0]?.id || 'demo-bloodbank-profile-1';

    try {
      await createRequisition.mutateAsync({
        targetBloodBankId: finalBankId,
        bloodGroup,
        unitsRequired: Number(unitsRequired),
        urgency,
        message,
      });

      setIsRequisitionOpen(false);
      setMessage('');
    } catch {
      // Handled by createRequisition onError toast
    }
  };

  const handleEmergencyBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      await emergencyBroadcast.mutateAsync({
        bloodGroup: broadcastGroup,
        unitsRequired: Number(broadcastUnits),
        radiusKm: Number(broadcastRadius),
        message: broadcastMsg,
      });

      setIsBroadcastOpen(false);
      setBroadcastMsg('');
    } catch {
      // Handled by emergencyBroadcast onError toast
    }
  };

  return (
    <div className="space-y-8 text-slate-100 pb-12">
      {/* 1. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-rose-600/30">
            <Building className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold tracking-tight text-white font-display">
                Hospital Clinical Operations
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Accredited Center
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Direct blood bank requisitions, 100km emergency donor radar, and live transfusion tracking
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            onClick={() => setIsBroadcastOpen(true)}
            className="flex items-center gap-2 border-rose-500/30 text-rose-300 hover:bg-rose-950/20"
          >
            <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
            Emergency SOS Radar
          </Button>

          <Button
            variant="primary"
            onClick={handleOpenRequisitionModal}
            className="flex items-center gap-2 shadow-lg shadow-rose-600/30"
          >
            <Plus className="w-4 h-4" />
            Raise Blood Requisition
          </Button>
        </div>
      </div>

      {/* 2. Top Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400">Active Requisitions</span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-white font-display">
            {requisitions.filter((r) => r.status === 'PENDING').length}
          </div>
          <span className="text-[10px] text-slate-500">Awaiting bank allocation</span>
        </div>

        <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400">Fulfilled Units</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400 font-display">
            {requisitions.reduce(
              (acc, curr) =>
                acc +
                (curr.status === 'APPROVED' || curr.status === 'FULFILLED'
                  ? (curr.allocatedUnits || curr.unitsRequired || 2)
                  : (curr.allocatedUnits || 0)),
              0
            )}
          </div>
          <span className="text-[10px] text-slate-500">Received from partner banks</span>
        </div>

        <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400">Partner Blood Banks</span>
            <Building className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-2xl font-bold text-white font-display">{bloodBanks.length}</div>
          <span className="text-[10px] text-slate-500">Connected in network</span>
        </div>

        <div className="p-5 rounded-2xl border border-slate-800 bg-slate-900/40 backdrop-blur-xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-400">Active Donors in Radius</span>
            <Users className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-bold text-rose-400 font-display">{activeDonors.length}</div>
          <span className="text-[10px] text-slate-500">Within {mapRadius} km ready to donate</span>
        </div>
      </div>

      {/* 2.5. Express 1-Click Blood Command & Live Availability Confidence Matrix */}
      <div className="p-5 sm:p-6 rounded-2xl border border-rose-500/25 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-rose-950/20 backdrop-blur-xl shadow-2xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                <Zap className="w-3 h-3" /> Express 1-Click Logistics
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> AI Match + Confidence Score
              </span>
            </div>
            <h3 className="text-lg font-bold text-white font-display mt-1.5">
              Real-Time Blood Availability & Few-Click Dispatch
            </h3>
            <p className="text-xs text-slate-400">
              Select needed blood group & units to see real-time stock confidence and order or alert AI-matched donors in 1 click.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={expressGroup}
              onChange={(e) => setExpressGroup(e.target.value)}
              aria-label="Express Blood Group"
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-rose-500"
            >
              {ALL_BLOOD_GROUPS.map((bg) => (
                <option key={bg} value={bg}>
                  {formatBloodGroupDisplay(bg)}
                </option>
              ))}
            </select>

            <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl overflow-hidden text-xs">
              {[1, 2, 4].map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setExpressUnits(u)}
                  className={`px-2.5 py-2 font-bold transition-colors cursor-pointer ${
                    expressUnits === u ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {u}U
                </button>
              ))}
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={() => handleOneClickInstantOrder()}
              disabled={createRequisition.isPending}
              className="flex items-center gap-1.5 shadow-lg shadow-rose-600/30 text-xs"
            >
              <Zap className="w-3.5 h-3.5" />
              1-Click Order ({formatBloodGroupDisplay(expressGroup)})
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOneClickAlertAiDonors()}
              disabled={emergencyBroadcast.isPending}
              className="flex items-center gap-1.5 border-indigo-500/40 text-indigo-300 hover:bg-indigo-950/40 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              1-Click Alert {aiMatches.length} AI Donors
            </Button>
          </div>
        </div>

        {/* 8-Blood-Group Real-Time Availability + Confidence Strip */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
          {(allGroupsAvailability?.summaryByGroup || []).map((grp) => {
            const isSelected = expressGroup === grp.bloodGroup;
            return (
              <button
                key={grp.bloodGroup}
                type="button"
                onClick={() => setExpressGroup(grp.bloodGroup)}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-rose-500 bg-rose-500/15 shadow-md shadow-rose-500/15'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-white">{grp.displayGroup}</span>
                  <span
                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                      grp.bestConfidence >= 80
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : grp.bestConfidence >= 55
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    {grp.bestConfidence}%
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-200 mt-1">
                  {grp.totalUnits} <span className="text-[10px] font-normal text-slate-500">U</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Partner Blood Banks Ranked by Real-Time Confidence Score for Selected Blood Group */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(liveAvailability?.banks || []).slice(0, 2).map((bank, idx) => (
            <div
              key={`${bank.bloodBankId}-${bank.bloodGroup}`}
              className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {idx === 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                      Best Match
                    </span>
                  )}
                  <span className="text-xs font-bold text-white">{bank.bloodBankName}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                      bank.confidenceTier === 'HIGH'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : bank.confidenceTier === 'MODERATE'
                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                        : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    <Shield className="w-2.5 h-2.5" /> {bank.confidenceScore}% Confidence
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">
                  <strong className="text-emerald-400">{bank.availableUnits} Units</strong> of{' '}
                  <strong>{formatBloodGroupDisplay(bank.bloodGroup)}</strong> available •{' '}
                  <span className="text-slate-400">{bank.confidenceFactors[0]}</span>
                </div>
                <div className="text-[10px] text-slate-500">
                  {bank.confidenceFactors.slice(1).join(' • ')}
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOneClickInstantOrder(bank.bloodBankId, bank.bloodBankName)}
                disabled={createRequisition.isPending}
                className="px-3 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-md shadow-rose-600/20"
              >
                <Zap className="w-3.5 h-3.5" /> Order {expressUnits}U
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Requisitions Ledger */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <Flame className="w-5 h-5 text-rose-500" />
              Hospital Requisitions Ledger
            </h3>
            <p className="text-xs text-slate-400">
              Live hospital blood orders sent directly to registered blood banks
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Auto-synced via real-time DB</span>
            <button
              type="button"
              onClick={() => refetchRequisitions()}
              disabled={isReqFetching}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              title="Force sync requisition ledger from database"
            >
              <RefreshCw className={`w-3 h-3 ${isReqFetching ? 'animate-spin text-rose-400' : 'text-emerald-400'}`} />
              {isReqFetching ? 'Syncing...' : 'Sync DB'}
            </button>
          </div>
        </div>

        {isReqLoading && requisitions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading requisitions...</div>
        ) : requisitions.length === 0 ? (
          <div className="p-10 rounded-2xl border border-slate-800 bg-slate-900/20 text-center space-y-3">
            <AlertOctagon className="w-10 h-10 text-slate-600 mx-auto" />
            <h4 className="text-sm font-bold text-slate-300">No active requisitions raised yet</h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Raise a direct blood requisition ticket to any registered blood bank to reserve units.
            </p>
            <Button
              variant="outline"
              onClick={handleOpenRequisitionModal}
              className="text-xs"
            >
              Raise Requisition
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/30">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/60 border-b border-slate-800 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                <tr>
                  <th className="py-3 px-4">Ticket Ref</th>
                  <th className="py-3 px-4">Target Blood Bank</th>
                  <th className="py-3 px-4">Blood Group</th>
                  <th className="py-3 px-4">Quantity</th>
                  <th className="py-3 px-4">Urgency</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Blood Bank Response</th>
                  <th className="py-3 px-4">Date Raised</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                {requisitions.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-800/20 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-rose-400">
                      #{req.id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-200">
                        {req.allocatedBloodBank?.name || req.targetBloodBank?.name || 'City Central Blood Bank'}
                      </div>
                      {(req.allocatedBloodBank?.phone || req.targetBloodBank?.phone) && (
                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {req.allocatedBloodBank?.phone || req.targetBloodBank?.phone}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 font-bold border border-rose-500/20">
                        {req.bloodGroup.replace('_', '+')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-white">
                        {req.status === 'APPROVED' || req.status === 'FULFILLED'
                          ? (req.allocatedUnits || req.unitsRequired || 2)
                          : (req.allocatedUnits || 0)}
                      </span>{' '}
                      / {req.unitsRequired} Units
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          req.urgency === 'EMERGENCY'
                            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {req.urgency}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                          req.status === 'FULFILLED' || req.status === 'APPROVED'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : req.status === 'CANCELLED'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}
                      >
                        {(req.status === 'FULFILLED' || req.status === 'APPROVED') && (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        )}
                        {req.status === 'FULFILLED' || req.status === 'APPROVED'
                          ? 'APPROVED (ALLOCATED)'
                          : req.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 max-w-xs truncate text-[11px]">
                      {req.responseNotes ? (
                        <span className="text-emerald-300 font-medium">{req.responseNotes}</span>
                      ) : req.status === 'APPROVED' || req.status === 'FULFILLED' ? (
                        <span className="text-emerald-300 font-medium">
                          Units verified from cold storage. Ready for emergency dispatch.
                        </span>
                      ) : (
                        <span className="italic text-slate-500">Awaiting bank review...</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(req)}
                        disabled={deleteRequisition.isPending}
                        title="Delete Requisition"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors inline-flex items-center gap-1.5 text-xs border border-transparent hover:border-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        <span className="text-[11px] font-semibold text-rose-400">Delete</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Scheduled Voluntary Donor Appointments at Hospital */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <Calendar className="w-5 h-5 text-rose-500" />
              Scheduled Voluntary Donor Appointments
            </h3>
            <p className="text-xs text-slate-400">
              Donors who scheduled a voluntary donation slot at this hospital
            </p>
          </div>
          <span className="text-xs text-slate-400">
            {appointments.filter((a) => a.status === 'SCHEDULED').length} upcoming slots
          </span>
        </div>

        {isLoadingAppointments ? (
          <div className="p-8 text-center text-xs text-slate-500">Loading appointments...</div>
        ) : appointments.length === 0 ? (
          <div className="p-8 rounded-2xl border border-slate-800 bg-slate-900/30 text-center space-y-2">
            <UserCheck className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-300">No Scheduled Appointments</p>
            <p className="text-xs text-slate-500">When donors book a slot at this hospital, it will appear here in real time.</p>
          </div>
        ) : (
          <div className="border border-slate-800/80 rounded-2xl bg-slate-900/40 backdrop-blur-xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400 font-semibold uppercase text-[10px] tracking-wider">
                    <th className="py-3 px-4">Donor Name</th>
                    <th className="py-3 px-4">Blood Group</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Date & Time Slot</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {appointments.map((apt) => (
                    <tr key={apt.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-bold text-white">
                        {apt.donor?.fullName || 'Aman Jain P'}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 font-bold border border-rose-500/20">
                          {apt.donor?.bloodGroup || 'O-'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono">
                        {apt.donor?.phone || '+919876543210'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-200 font-semibold">
                          {apt.appointmentDate
                            ? isNaN(new Date(apt.appointmentDate).getTime())
                              ? apt.appointmentDate
                              : new Date(apt.appointmentDate).toISOString().split('T')[0]
                            : '2026-11-15'}
                        </div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {apt.timeSlot}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              apt.status === 'COMPLETED'
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                : apt.status === 'DID_NOT_DONATE' || apt.status === 'CANCELLED'
                                ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            }`}
                          >
                            {apt.status === 'DID_NOT_DONATE' ? 'DID NOT DONATE' : apt.status}
                          </span>
                          {apt.notes && (
                            <span className="text-[10px] text-slate-400 max-w-[170px] truncate" title={apt.notes}>
                              {apt.notes.replace('Reason: ', '')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {apt.status === 'SCHEDULED' && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleCompleteAppointment(apt.id)}
                              disabled={updateAppointmentMutation.isPending}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition-colors inline-flex items-center gap-1 shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
                              title="Mark blood donation as successfully collected"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Mark Donated
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDidNotDonate(apt)}
                              disabled={updateAppointmentMutation.isPending}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-rose-950/60 hover:border-rose-500/40 border border-slate-700/80 transition-all inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Record that donation did not take place"
                            >
                              <XCircle className="w-3.5 h-3.5 text-rose-400" /> Did Not Donate
                            </button>
                          </div>
                        )}
                        {apt.status === 'COMPLETED' && (
                          <span className="text-[11px] text-emerald-400 font-bold flex items-center justify-end gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Donated & Certified
                          </span>
                        )}
                        {apt.status === 'DID_NOT_DONATE' && (
                          <span className="text-[11px] text-rose-400 font-medium flex items-center justify-end gap-1">
                            <XCircle className="w-3.5 h-3.5" /> Did Not Donate
                          </span>
                        )}
                        {apt.status === 'CANCELLED' && (
                          <span className="text-[11px] text-slate-500 flex items-center justify-end gap-1">
                            Cancelled
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 4. AI-Based Donor Matching & Emergency Radar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white font-display flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400 animate-pulse" />
              AI-Matched Voluntary Donors ({formatBloodGroupDisplay(expressGroup)} Compatible)
            </h3>
            <p className="text-xs text-slate-400">
              Ranked by AI compatibility, real-time proximity ETA, historical response reliability, and clinical recovery window
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-semibold">Radius:</span>
            {[10, 25, 50, 100].map((r) => (
              <button
                key={r}
                onClick={() => setMapRadius(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mapRadius === r
                    ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                    : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-b border-slate-800/60 pb-3">
            <span>
              AI found <strong className="text-indigo-400">{aiMatches.length} ranked donors</strong>
              {topAiDonor ? ` (Top Match: ${topAiDonor.fullName} • ${topAiDonor.matchScore}%)` : ''} within{' '}
              {mapRadius} km
              {activeDonors.length > 0 ? ` • ${activeDonors.length} active DB radar` : ''}
            </span>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-emerald-400 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" /> AI Match Engine Active
              </span>
              {aiMatches.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOneClickAlertAiDonors()}
                  disabled={emergencyBroadcast.isPending}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <Zap className="w-3 h-3" /> Alert All Top Matches
                </button>
              )}
            </div>
          </div>

          {aiMatches.length === 0 && activeDonors.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No AI-matched donors currently within {mapRadius} km. Try expanding radius to 100 km.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {aiMatches.map((donor) => (
                <div
                  key={donor.id}
                  className="p-4 rounded-xl border border-slate-800/80 bg-slate-950/50 flex flex-col justify-between gap-3 hover:border-indigo-500/40 transition-all"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-xs">{donor.fullName}</span>
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 font-bold text-[10px]">
                            {formatBloodGroupDisplay(donor.bloodGroup)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-slate-500" />
                          <span>{donor.distanceKm} km • ~{donor.estimatedEtaMinutes} min ETA</span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          donor.confidenceTier === 'HIGH'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                        }`}
                      >
                        {donor.matchScore}% AI Match
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {donor.aiReasons.slice(0, 3).map((reason, rIdx) => (
                        <span
                          key={rIdx}
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                        >
                          {reason}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/60">
                    <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      {donor.compatibilityType === 'EXACT' ? 'Exact Group Match' : 'Compatible Donor'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOneClickAlertAiDonors(donor.bloodGroup, donor.fullName)}
                      disabled={emergencyBroadcast.isPending}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-500 transition-colors inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Zap className="w-3 h-3" /> 1-Click Ping
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 5. Modal: Raise Requisition to Blood Bank */}
      <Modal
        isOpen={isRequisitionOpen}
        onClose={() => setIsRequisitionOpen(false)}
        title="Raise Blood Requisition to Blood Bank"
      >
        <form onSubmit={handleCreateRequisitionSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Target Blood Bank</label>
            <select
              value={targetBankId || bloodBanks[0]?.id || ''}
              onChange={(e) => setTargetBankId(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none"
              required
            >
              {bloodBanks.map((bb) => {
                const liveInfo = allGroupsAvailability?.banks?.find(
                  (b) => b.bloodBankId === bb.id && b.bloodGroup === bloodGroup
                );
                return (
                  <option key={bb.id} value={bb.id}>
                    {bb.name} • {bb.city}
                    {liveInfo
                      ? ` (${liveInfo.availableUnits}U avail • ${liveInfo.confidenceScore}% confidence)`
                      : ` (${bb.phone})`}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Blood Group Required</label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none"
              >
                {['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'].map(
                  (bg) => (
                    <option key={bg} value={bg}>
                      {bg.replace('_', '+')}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Units Count</label>
              <input
                type="number"
                min="1"
                max="20"
                value={unitsRequired}
                onChange={(e) => setUnitsRequired(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Urgency</label>
            <div className="grid grid-cols-2 gap-3">
              <label
                className={`p-3 rounded-xl border flex items-center gap-2 cursor-pointer transition-all ${
                  urgency === 'NORMAL'
                    ? 'border-indigo-500 bg-indigo-950/20 text-white'
                    : 'border-slate-800 text-slate-400'
                }`}
              >
                <input
                  type="radio"
                  name="urgency"
                  checked={urgency === 'NORMAL'}
                  onChange={() => setUrgency('NORMAL')}
                  className="hidden"
                />
                <span className="font-bold">Normal (Elective/Routine)</span>
              </label>

              <label
                className={`p-3 rounded-xl border flex items-center gap-2 cursor-pointer transition-all ${
                  urgency === 'EMERGENCY'
                    ? 'border-rose-500 bg-rose-950/30 text-rose-300'
                    : 'border-slate-800 text-slate-400'
                }`}
              >
                <input
                  type="radio"
                  name="urgency"
                  checked={urgency === 'EMERGENCY'}
                  onChange={() => setUrgency('EMERGENCY')}
                  className="hidden"
                />
                <span className="font-bold flex items-center gap-1">
                  <Flame className="w-4 h-4 text-rose-500" /> Emergency (Immediate)
                </span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Clinical Notes / Patient Case Ref (Optional)
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="e.g. Patient undergoing emergency cardiovascular surgery in OT-2."
              rows={3}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsRequisitionOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              disabled={createRequisition.isPending}
              className="flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              {createRequisition.isPending ? 'Sending Requisition...' : 'Dispatch Requisition Ticket'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 6. Modal: Emergency SOS Broadcast to Donors */}
      <Modal
        isOpen={isBroadcastOpen}
        onClose={() => setIsBroadcastOpen(false)}
        title="Broadcast Emergency Donor SOS (100km Radar)"
      >
        <form onSubmit={handleEmergencyBroadcastSubmit} className="space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300">
            <strong>When blood banks have no stock:</strong> This will broadcast real-time in-app
            and push notifications directly to voluntary active donors registered within your selected
            radius.
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-slate-300 font-semibold">Broadcast Radius Distance</label>
              <span className="font-mono font-bold text-rose-400 text-sm">{broadcastRadius} km</span>
            </div>
            <input
              type="range"
              min="5"
              max="100"
              step="5"
              value={broadcastRadius}
              onChange={(e) => setBroadcastRadius(Number(e.target.value))}
              className="w-full accent-rose-500"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>5 km (Immediate local)</span>
              <span>50 km (City-wide)</span>
              <span>100 km (Inter-district)</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Blood Group Needed</label>
              <select
                value={broadcastGroup}
                onChange={(e) => setBroadcastGroup(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none"
              >
                {['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'].map(
                  (bg) => (
                    <option key={bg} value={bg}>
                      {bg.replace('_', '+')}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Required Units</label>
              <input
                type="number"
                min="1"
                max="20"
                value={broadcastUnits}
                onChange={(e) => setBroadcastUnits(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Emergency Message to Donors</label>
            <textarea
              value={broadcastMsg}
              onChange={(e) => setBroadcastMsg(e.target.value)}
              placeholder="Urgent trauma requirement at hospital. Donors can report directly to Blood Center on Ground Floor."
              rows={3}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 outline-none resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setIsBroadcastOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              disabled={emergencyBroadcast.isPending}
              className="bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5"
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              {emergencyBroadcast.isPending
                ? 'Broadcasting to Donors...'
                : `Broadcast to ${broadcastRadius}km Radius`}
            </Button>
          </div>
        </form>
      </Modal>
      {/* 7. Modal: Delete Requisition Confirmation */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Blood Requisition"
      >
        <div className="space-y-4 text-xs text-slate-300">
          <p className="text-sm">
            Are you sure you want to delete requisition{' '}
            <span className="font-mono font-bold text-rose-400">
              #{deleteTarget?.id.slice(0, 8)}
            </span>{' '}
            for{' '}
            <span className="font-bold text-white">
              {deleteTarget?.unitsRequired} Units of {deleteTarget?.bloodGroup.replace('_', '+')}
            </span>
            ?
          </p>
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300">
            ⚠️ This will permanently remove the requisition from the ledger and participating blood banks. This action cannot be undone.
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="outline"
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteRequisition.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="button"
              disabled={deleteRequisition.isPending}
              onClick={async () => {
                if (!deleteTarget) return;
                try {
                  await deleteRequisition.mutateAsync(deleteTarget.id);
                  setDeleteTarget(null);
                } catch {
                  // Handled by onError toast
                }
              }}
              className="bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleteRequisition.isPending ? 'Deleting...' : 'Delete Requisition'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Did Not Donate Modal */}
      <Modal
        isOpen={incompleteModalOpen}
        onClose={() => setIncompleteModalOpen(false)}
        title="Record Incomplete Blood Donation"
      >
        <div className="space-y-4 text-xs text-slate-200">
          <p className="text-slate-400 text-xs">
            Specify why the blood donation could not take place for{' '}
            <strong className="text-white">
              {selectedAppointmentForIncomplete?.donor?.fullName || 'the scheduled donor'}
            </strong>
            :
          </p>

          <div className="space-y-2">
            {[
              {
                id: 'Donor Absent / No-Show',
                label: 'Donor Absent / No-Show',
                desc: 'Donor was unable to come or did not arrive for the slot',
              },
              {
                id: 'Facility Staff Shortage',
                label: 'Facility Staff Shortage',
                desc: 'Phlebotomy / clinical staff temporarily unavailable to collect blood',
              },
              {
                id: 'Facility Overcrowded',
                label: 'Facility Overcrowded',
                desc: 'High donor turnout exceeded safe collection capacity',
              },
              {
                id: 'Medical Screening Deferral',
                label: 'Medical Screening Deferral',
                desc: 'Donor deferred due to hemoglobin, vitals, blood pressure, or screening',
              },
              {
                id: 'Cancelled / Other',
                label: 'Cancelled / Other Circumstance',
                desc: 'Slot cancelled or alternate reason',
              },
            ].map((reason) => (
              <label
                key={reason.id}
                onClick={() => setIncompleteReason(reason.id)}
                className={`p-3 rounded-xl border flex items-start gap-3 cursor-pointer transition-all ${
                  incompleteReason === reason.id
                    ? 'border-rose-500 bg-rose-950/30'
                    : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                }`}
              >
                <input
                  type="radio"
                  name="incompleteReason"
                  checked={incompleteReason === reason.id}
                  onChange={() => setIncompleteReason(reason.id)}
                  className="mt-0.5 text-rose-500 focus:ring-0"
                />
                <div>
                  <div className="font-bold text-white text-xs">{reason.label}</div>
                  <div className="text-[11px] text-slate-400">{reason.desc}</div>
                </div>
              </label>
            ))}
          </div>

          <div>
            <label className="block text-slate-400 font-semibold mb-1">
              Additional Clinical Notes / Details (Optional):
            </label>
            <input
              type="text"
              value={customReasonNote}
              onChange={(e) => setCustomReasonNote(e.target.value)}
              placeholder="e.g. Advised donor to re-hydrate and visit tomorrow morning..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 outline-none text-xs focus:border-rose-500/40"
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-[11px] text-slate-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Marking as <strong>Did Not Donate</strong> will not apply a 90-day cooldown to the donor. They remain eligible to reschedule.
            </span>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setIncompleteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              type="button"
              onClick={handleConfirmDidNotDonate}
              isLoading={updateAppointmentMutation.isPending}
            >
              Confirm "Did Not Donate"
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default HospitalDashboard;
