import React, { useState } from 'react';
import { useCamps, getAttendedCampIds } from '../hooks/useCamps';
import { useAuth } from '../hooks/useAuth';
import {
  Calendar,
  Plus,
  MapPin,
  Sparkles,
  Megaphone,
  UserPlus,
  Users,
  CheckCircle2,
  Map as MapIcon,
  ExternalLink,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { LocationMapPicker, forwardGeocodeAddress, SelectedMapLocation } from '../components/LocationMapPicker';
import { EraktkoshLiveCamps } from '../components/EraktkoshLiveCamps';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';

export const DonationCamps: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'eraktkosh' | 'community'>('eraktkosh');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [isGeocodingSubmit, setIsGeocodingSubmit] = useState(false);
  const [volunteerTargetId, setVolunteerTargetId] = useState<string | null>(null);

  const defaultLat = user?.bloodBankProfile?.latitude || 12.9716;
  const defaultLng = user?.bloodBankProfile?.longitude || 77.5946;
  const defaultCity = user?.bloodBankProfile?.city || 'Bengaluru';

  const [selectedCoords, setSelectedCoords] = useState<{
    latitude: number;
    longitude: number;
    city: string;
    pinned: boolean;
  }>({
    latitude: defaultLat,
    longitude: defaultLng,
    city: defaultCity,
    pinned: false,
  });

  const {
    data: camps = [],
    sync,
    createCamp,
    registerDonor,
    registerVolunteer,
    associateHospital,
    isCreatingCamp,
  } = useCamps();
  const attendedCampIds = getAttendedCampIds();

  const {
    register: regCamp,
    handleSubmit: handleCamp,
    reset: resetCamp,
    setValue: setCampValue,
    watch: watchCamp,
    formState: { errors: campErrors },
  } = useForm({
    defaultValues: {
      name: '',
      startDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      endDate: new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0],
      location: '',
    },
  });

  const watchedLocation = watchCamp('location');

  const { register: regVol, handleSubmit: handleVol, reset: resetVol } = useForm({
    defaultValues: {
      name: user?.fullName || '',
      email: user?.email || '',
      phone: '',
    },
  });

  const handleOpenHostModal = () => {
    setSelectedCoords({
      latitude: user?.bloodBankProfile?.latitude || 12.9716,
      longitude: user?.bloodBankProfile?.longitude || 77.5946,
      city: user?.bloodBankProfile?.city || 'Bengaluru',
      pinned: false,
    });
    setIsMapOpen(false);
    setIsAddOpen(true);
  };

  const handleMapLocationSelected = (loc: SelectedMapLocation) => {
    setCampValue('location', loc.address, { shouldValidate: true, shouldDirty: true });
    setSelectedCoords({
      latitude: loc.latitude,
      longitude: loc.longitude,
      city: loc.city || defaultCity,
      pinned: true,
    });
  };

  const onCampSubmit = async (values: any) => {
    const startMs = new Date(`${values.startDate}T00:00:00`).getTime();
    const endMs = new Date(`${values.endDate}T23:59:59`).getTime();
    if (startMs > endMs) {
      toast.error('End date must be on or after the start date.');
      return;
    }

    let finalLat = selectedCoords.latitude;
    let finalLng = selectedCoords.longitude;
    let finalCity = selectedCoords.city || defaultCity;

    // Automatically geocode typed address via OpenStreetMap if user didn't pin via the map picker
    if (!selectedCoords.pinned && values.location?.trim()) {
      setIsGeocodingSubmit(true);
      const resolved = await forwardGeocodeAddress(values.location);
      setIsGeocodingSubmit(false);
      if (resolved) {
        finalLat = resolved.latitude;
        finalLng = resolved.longitude;
        finalCity = resolved.city || finalCity;
      }
    }

    try {
      const startIso = new Date(`${values.startDate}T09:00:00`).toISOString();
      const endIso = new Date(`${values.endDate}T23:59:59`).toISOString();
      await createCamp({
        name: values.name,
        organizer: user?.bloodBankProfile?.name || user?.fullName || 'City Central Blood Bank',
        location: values.location,
        city: finalCity,
        startDate: startIso,
        endDate: endIso,
        bloodBankId: user?.bloodBankProfile?.id || '',
        latitude: finalLat,
        longitude: finalLng,
      });
      setIsAddOpen(false);
      setIsMapOpen(false);
      setActiveTab('community');
      resetCamp();
    } catch {
      // handled in mutation
    }
  };

  const onVolSubmit = async (values: any) => {
    try {
      if (!volunteerTargetId) return;
      await registerVolunteer({
        campId: volunteerTargetId,
        name: values.name,
        email: values.email,
        phone: values.phone,
      });
      setVolunteerTargetId(null);
      resetVol();
    } catch {
      // handled in mutation
    }
  };

  const handleAttend = async (campId: string) => {
    await registerDonor(campId);
  };

  const handleHospitalAssociate = async (campId: string) => {
    if (!user) return;
    await associateHospital({ campId, hospitalId: user.id });
  };

  const isDonor = user?.role === 'DONOR';
  const isHospital = user?.role === 'HOSPITAL';
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'BLOOD_BANK';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center">
            <Megaphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white font-display">Blood Donation Camps</h2>
            <p className="text-xs text-slate-400">
              {isAdmin
                ? 'Host and manage blood donation drives — published camps reflect immediately in Donor Camps'
                : 'Browse upcoming blood donation camps, register to donate, or sign up as a volunteer helper'}
            </p>
            {sync?.lastSyncAt && (
              <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                <span>Source: {sync.source || 'eRaktKosh Portal & Authorized Facilities'}</span>
                <span className="text-slate-600">•</span>
                <span>Verified: {new Date(sync.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            )}
          </div>
        </div>

        {isAdmin && (
          <Button
            variant="primary"
            onClick={handleOpenHostModal}
            className="flex items-center gap-2 shadow-lg shadow-rose-600/20"
          >
            <Plus className="w-4 h-4" /> Host Donation Camp
          </Button>
        )}
      </div>

      {/* Source Tabs: Live Govt e-RaktKosh Schedule vs Rakthayatra Community Camps */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('eraktkosh')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'eraktkosh'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          Live e-RaktKosh Camps (Govt. of India)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('community')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'community'
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/20'
              : 'bg-slate-900/60 text-slate-400 hover:text-white border border-slate-800'
            }`}
        >
          <Megaphone className="w-3.5 h-3.5" />
          Rakthayatra Community Camps ({camps.length})
        </button>
      </div>

      {/* Tab 1: Live Scraped e-RaktKosh Camp Schedule */}
      {activeTab === 'eraktkosh' && <EraktkoshLiveCamps />}

      {/* Tab 2: Locally Hosted Rakthayatra Community Camps */}
      {activeTab === 'community' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {camps.map((camp) => {
            const now = new Date();
            const isOngoing = new Date(camp.startDate) <= now && new Date(camp.endDate) >= now;
            const hasValidCoords = Boolean(camp.latitude && camp.longitude);

            return (
              <div key={camp.id} className="p-6 bg-slate-900/30 backdrop-blur-xl border border-slate-800/80 rounded-2xl shadow-xl flex flex-col justify-between hover:border-slate-800 transition-all space-y-5">
                <div className="space-y-3">
                  <div className="flex justify-between items-start gap-4">
                    <h3 className="text-lg font-bold text-white font-display leading-tight">{camp.name}</h3>
                    <Badge variant={isOngoing ? 'success' : 'info'}>
                      {isOngoing ? 'Ongoing' : 'Upcoming'}
                    </Badge>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-slate-400 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>{camp.location}</span>
                    </p>
                    {hasValidCoords && (
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${camp.latitude}&mlon=${camp.longitude}#map=16/${camp.latitude}/${camp.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-semibold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 shrink-0"
                        title="Open venue pin on OpenStreetMap"
                      >
                        Map <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-500" />
                    {new Date(camp.startDate).toLocaleDateString()} - {new Date(camp.endDate).toLocaleDateString()}
                  </p>
                  <span className="block text-[10px] font-bold text-rose-500 uppercase tracking-wider">
                    Organized by: {camp.bloodBankName || 'Verified Healthcare Center'}
                  </span>
                </div>

                <div className="flex flex-col gap-2 pt-2 border-t border-slate-800/60">
                  <div className="flex flex-wrap gap-2">
                    {(isDonor || isAdmin) && (
                      <>
                        {!camp.externalRegistrationUrl ? (
                          <>
                            {attendedCampIds.includes(camp.id) ? (
                              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Registered to Attend
                              </span>
                            ) : (
                              <Button variant="primary" size="sm" onClick={() => handleAttend(camp.id)} className="flex items-center gap-1">
                                <Sparkles className="w-3.5 h-3.5" /> Attend Camp
                              </Button>
                            )}
                            <Button variant="outline" size="sm" onClick={() => setVolunteerTargetId(camp.id)} className="flex items-center gap-1">
                              <UserPlus className="w-3.5 h-3.5" /> Volunteer
                            </Button>
                          </>
                        ) : (
                          <a
                            href={camp.externalRegistrationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center rounded-xl text-xs font-semibold h-9 px-3 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/20 transition-all gap-1.5"
                          >
                            Register on Official Website
                          </a>
                        )}
                      </>
                    )}
                    {isHospital && (
                      <Button variant="outline" size="sm" onClick={() => handleHospitalAssociate(camp.id)} className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> Associate Facility
                      </Button>
                    )}
                    {!user && (
                      <p className="text-xs text-slate-500 italic">Sign in to interact with camps</p>
                    )}
                  </div>
                  {camp.externalRegistrationUrl && (
                    <p className="text-[10px] text-slate-500 italic mt-1 leading-normal">
                      * Note: Registration will be completed on the official external website of {camp.bloodBankName || 'the organizer'}, not through Rakthayatra/LifeLink.
                    </p>
                  )}
                </div>
              </div>
            );
          })}
          {camps.length === 0 && (
            <div className="md:col-span-2 text-center py-16 px-6 text-slate-400 border border-slate-800/80 border-dashed rounded-3xl space-y-3 bg-slate-900/20">
              <Megaphone className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-base font-semibold text-white font-display">No Verified Upcoming Donation Camps</p>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                There are currently no active or upcoming blood donation camps scheduled in this region.
                Authorized blood banks and hospitals can host new verified camp listings using the "Host Donation Camp" button.
              </p>
              <div className="pt-2">
                <a
                  href="https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/campSchedule.cnt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-rose-400 hover:text-rose-300 underline underline-offset-4 inline-flex items-center gap-1"
                >
                  Check National eRaktKosh Camp Schedule Portal &rarr;
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Host Donation Camp Modal: 1. Camp Name -> 2. Dates -> 3. Location + Locate on Map */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => {
          setIsAddOpen(false);
          setIsMapOpen(false);
        }}
        title="Host Blood Donation Camp"
        size="lg"
      >
        <form onSubmit={handleCamp(onCampSubmit)} className="space-y-5">
          {/* 1. Camp Name */}
          <Input
            label="Camp Name *"
            placeholder="e.g. City Central Mega Blood Donation Drive"
            {...regCamp('name', { required: 'Camp name is required' })}
            error={campErrors.name?.message as string}
          />

          {/* 2. Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Start Date *"
              type="date"
              {...regCamp('startDate', { required: 'Start date is required' })}
              error={campErrors.startDate?.message as string}
            />
            <Input
              label="End Date *"
              type="date"
              {...regCamp('endDate', { required: 'End date is required' })}
              error={campErrors.endDate?.message as string}
            />
          </div>

          {/* 3. Location + Locate on Map (OpenStreetMap) */}
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1">
                <Input
                  label="Location *"
                  placeholder="Enter venue address or click 'Locate on Map'"
                  {...regCamp('location', { required: 'Location is required' })}
                  error={campErrors.location?.message as string}
                />
              </div>
              <button
                type="button"
                onClick={() => setIsMapOpen((prev) => !prev)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-all inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${isMapOpen
                    ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                    : 'bg-slate-900 border-slate-700 hover:border-rose-500/50 text-slate-200 hover:text-white'
                  }`}
              >
                <MapIcon className="w-4 h-4 text-rose-400" />
                {isMapOpen ? 'Hide Map' : 'Locate on Map'}
              </button>
            </div>

            {selectedCoords.pinned && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Map pin captured automatically ({selectedCoords.city}) — donors will see exact map directions.
                </span>
              </div>
            )}

            {isMapOpen && (
              <LocationMapPicker
                initialLat={selectedCoords.latitude}
                initialLng={selectedCoords.longitude}
                initialAddress={watchedLocation}
                onSelectLocation={handleMapLocationSelected}
              />
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-800/60">
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                setIsAddOpen(false);
                setIsMapOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              isLoading={isCreatingCamp || isGeocodingSubmit}
            >
              Publish Donation Camp
            </Button>
          </div>
        </form>
      </Modal>

      {/* Volunteer Registration Modal */}
      <Modal isOpen={volunteerTargetId !== null} onClose={() => setVolunteerTargetId(null)} title="Sign Up as Camp Volunteer">
        <form onSubmit={handleVol(onVolSubmit)} className="space-y-5">
          <Input
            label="Full Name"
            placeholder="Your full name"
            {...regVol('name', { required: 'Full name is required' })}
          />

          <Input
            label="Email Address"
            type="email"
            placeholder="your.email@example.com"
            {...regVol('email', { required: 'Email is required' })}
          />

          <Input
            label="Phone Number"
            type="tel"
            placeholder="+91 9876543210"
            {...regVol('phone', { required: 'Phone number is mandatory' })}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setVolunteerTargetId(null)}>Cancel</Button>
            <Button variant="primary" type="submit">Verify & Register</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
export default DonationCamps;
