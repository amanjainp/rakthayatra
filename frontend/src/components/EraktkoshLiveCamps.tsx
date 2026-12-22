import React, { useState, useMemo } from 'react';
import {
  Calendar,
  MapPin,
  Phone,
  Clock,
  RefreshCw,
  ExternalLink,
  Search,
  Building2,
  User,
  Globe,
  AlertCircle,
  LayoutGrid,
  Table as TableIcon,
} from 'lucide-react';
import {
  useEraktkoshStates,
  useEraktkoshDistricts,
  useEraktkoshLiveCamps,
} from '../hooks/useEraktkoshCamps';
import { Button } from './ui/Button';
import { Loader } from './Loader';

const formatLocalDateOffset = (daysOffset = 0): string => {
  const d = new Date(Date.now() + daysOffset * 86400000);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const EraktkoshLiveCamps: React.FC = () => {
  const [stateCode, setStateCode] = useState<string>('29'); // Default: Karnataka
  const [districtCode, setDistrictCode] = useState<string>('-1'); // Default: All Districts
  const [campDate, setCampDate] = useState<string>(() => formatLocalDateOffset(0));
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const { data: states = [] } = useEraktkoshStates();
  const { data: districts = [], isLoading: isLoadingDistricts } = useEraktkoshDistricts(stateCode);
  const {
    data: liveData,
    isLoading,
    isFetching,
    isError,
  } = useEraktkoshLiveCamps(stateCode, districtCode, campDate, refreshNonce);

  const handleStateChange = (newState: string) => {
    setStateCode(newState);
    setDistrictCode('-1');
  };

  const camps = liveData?.camps || [];

  const filteredCamps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return camps;
    return camps.filter(
      (c) =>
        c.campName.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.district.toLowerCase().includes(q) ||
        c.organizedBy.toLowerCase().includes(q) ||
        c.conductedBy.toLowerCase().includes(q) ||
        c.contact.toLowerCase().includes(q)
    );
  }, [camps, searchQuery]);

  const selectedStateName =
    states.find((s) => s.code === stateCode)?.name || 'Selected State';

  const todayIso = formatLocalDateOffset(0);
  const tomorrowIso = formatLocalDateOffset(1);
  const dayAfterIso = formatLocalDateOffset(2);

  return (
    <div className="space-y-5">
      {/* Official Source & Live Sync Banner */}
      <div className="p-4 rounded-2xl border border-emerald-500/25 bg-emerald-950/15 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-white font-display">
                Live e-RaktKosh National Camp Schedule
              </h3>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Feed
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Real-time blood donation camps fetched directly from{' '}
              <a
                href="https://eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/campSchedule.cnt"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
              >
                eraktkosh.mohfw.gov.in
              </a>{' '}
              (Ministry of Health & Family Welfare, Govt. of India)
              {liveData?.fetchedAt && (
                <>
                  {' '}
                  • Updated{' '}
                  <span className="text-slate-300 font-medium">
                    {new Date(liveData.fetchedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <div className="inline-flex p-0.5 rounded-xl bg-slate-900 border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'cards' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Card View"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === 'table' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
              title="Official Table View"
            >
              <TableIcon className="w-3.5 h-3.5" />
              Table
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setRefreshNonce((n) => n + 1)}
            disabled={isFetching}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin text-emerald-400' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filter Bar — Mirrors Official e-RaktKosh State / District / Date Controls */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-800/80 bg-slate-900/30 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* State Selector */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              State / UT
            </label>
            <select
              value={stateCode}
              onChange={(e) => handleStateChange(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/60 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none cursor-pointer"
            >
              {states.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          {/* District Selector */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              District {isLoadingDistricts ? '(Loading...)' : ''}
            </label>
            <select
              value={districtCode}
              onChange={(e) => setDistrictCode(e.target.value)}
              disabled={isLoadingDistricts}
              className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/60 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none cursor-pointer disabled:opacity-60"
            >
              <option value="-1">All Districts ({districts.length})</option>
              {districts.map((dist) => (
                <option key={dist.code} value={dist.code}>
                  {dist.name}
                </option>
              ))}
            </select>
          </div>

          {/* Camp Date Picker */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Camp Date
            </label>
            <input
              type="date"
              value={campDate}
              onChange={(e) => setCampDate(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/60 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none cursor-pointer"
            />
          </div>

          {/* Live Search */}
          <div className="space-y-1">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Filter Results
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Camp name, venue, city..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-rose-500/60 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Quick Date Presets + Results Counter */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Quick Date:
            </span>
            {[
              { label: 'Today', value: todayIso },
              { label: 'Tomorrow', value: tomorrowIso },
              { label: '+2 Days', value: dayAfterIso },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setCampDate(preset.value)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                  campDate === preset.value
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <span className="text-xs font-semibold text-slate-300">
            Showing <strong className="text-rose-400">{filteredCamps.length}</strong> live camp
            {filteredCamps.length === 1 ? '' : 's'} in{' '}
            <span className="text-white">{selectedStateName}</span>
          </span>
        </div>
      </div>

      {/* Warning / Fallback Banner if Upstream Unavailable */}
      {(isError || liveData?.unavailable) && (
        <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-200 leading-relaxed">
              {liveData?.message ||
                'Unable to reach the e-RaktKosh portal right now. Please click Refresh to try again.'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setRefreshNonce((n) => n + 1)}>
            Retry
          </Button>
        </div>
      )}

      {/* Loading State */}
      {isLoading && filteredCamps.length === 0 ? (
        <div className="py-16 rounded-2xl border border-slate-800/80 bg-slate-900/20 flex flex-col items-center justify-center gap-3">
          <Loader size="md" />
          <p className="text-xs text-slate-400">
            Fetching live camp schedules from e-RaktKosh ({selectedStateName})...
          </p>
        </div>
      ) : filteredCamps.length === 0 ? (
        <div className="py-14 px-6 rounded-2xl border border-dashed border-slate-800 bg-slate-900/20 text-center space-y-2.5">
          <Calendar className="w-8 h-8 text-slate-600 mx-auto" />
          <p className="text-sm font-bold text-white font-display">
            No Camps Scheduled on {campDate}
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            e-RaktKosh returned 0 blood donation camps for this State, District, and Date. Try
            selecting <strong>All Districts</strong>, another State (e.g., Karnataka, Maharashtra,
            Delhi, Tamil Nadu), or a different date.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2">
            {districtCode !== '-1' && (
              <Button variant="outline" size="sm" onClick={() => setDistrictCode('-1')}>
                Show All Districts
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setCampDate(tomorrowIso)}>
              Check Tomorrow
            </Button>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        /* Official Table Layout — Mirrors e-RaktKosh campSchedule.cnt Columns */
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/80 border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-3.5 font-bold">#</th>
                  <th className="py-3 px-3.5 font-bold">Date & Time</th>
                  <th className="py-3 px-3.5 font-bold">Camp Name</th>
                  <th className="py-3 px-3.5 font-bold">Address</th>
                  <th className="py-3 px-3.5 font-bold">District / State</th>
                  <th className="py-3 px-3.5 font-bold">Conducted / Organized By</th>
                  <th className="py-3 px-3.5 font-bold">Contact</th>
                  <th className="py-3 px-3.5 font-bold text-right">Register</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredCamps.map((camp) => (
                  <tr key={camp.id} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3 px-3.5 font-mono text-slate-500">{camp.serialNo}</td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="block font-semibold text-white">{camp.date}</span>
                      <span className="block text-[10px] text-emerald-400 font-mono mt-0.5">
                        {camp.time}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 font-bold text-white max-w-[200px]">
                      {camp.campName}
                    </td>
                    <td className="py-3 px-3.5 text-slate-300 max-w-[220px]">{camp.address}</td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span className="block font-semibold text-slate-200">{camp.district}</span>
                      <span className="block text-[10px] text-slate-500">{camp.state}</span>
                    </td>
                    <td className="py-3 px-3.5 max-w-[200px]">
                      {camp.conductedBy && (
                        <span className="block text-slate-200 font-medium">{camp.conductedBy}</span>
                      )}
                      {camp.organizedBy && (
                        <span className="block text-[10px] text-slate-400">
                          Org: {camp.organizedBy}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap font-mono">
                      {camp.contact ? (
                        <a
                          href={`tel:${camp.contact.replace(/[^+\d]/g, '')}`}
                          className="text-sky-400 hover:text-sky-300"
                        >
                          {camp.contact}
                        </a>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <a
                        href={camp.registerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors"
                      >
                        Register <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Clean Responsive Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCamps.map((camp) => (
            <div
              key={camp.id}
              className="p-5 rounded-2xl border border-slate-800/80 bg-slate-900/35 hover:border-slate-700/90 transition-all flex flex-col justify-between gap-4 shadow-lg"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                        e-RaktKosh Live
                      </span>
                      {camp.district && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {camp.district}
                        </span>
                      )}
                    </div>
                    <h4 className="text-base font-bold text-white font-display leading-snug">
                      {camp.campName}
                    </h4>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="block text-xs font-bold text-rose-400">{camp.date}</span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 mt-0.5">
                      <Clock className="w-3 h-3" />
                      {camp.time}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-300">
                  <p className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                    <span className="leading-snug">
                      {camp.address}
                      {camp.state ? `, ${camp.state}` : ''}
                    </span>
                  </p>

                  {camp.conductedBy && (
                    <p className="flex items-start gap-2 text-slate-400">
                      <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-300">Conducted by:</strong> {camp.conductedBy}
                      </span>
                    </p>
                  )}

                  {camp.organizedBy && (
                    <p className="flex items-start gap-2 text-slate-400">
                      <User className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-300">Organized by:</strong> {camp.organizedBy}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  {camp.contact && (
                    <a
                      href={`tel:${camp.contact.replace(/[^+\d]/g, '')}`}
                      className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-sky-400 hover:text-sky-300"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {camp.contact}
                    </a>
                  )}
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${camp.address} ${camp.district} ${camp.state}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    <MapPin className="w-3 h-3" />
                    Directions
                  </a>
                </div>

                <a
                  href={camp.registerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/20 transition-colors"
                >
                  Register on e-RaktKosh
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default EraktkoshLiveCamps;

