import { useEffect, useState } from 'react';
import { patientsApi } from '@/api/patients';
import { appointmentsApi } from '@/api/appointments';
import { useGuestMode } from '@/context/GuestModeContext';
import { demoPatients } from '@/data/demoData';
import {
  Users,
  Plus,
  Search,
  Trash2,
  Loader2,
  X,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Ban,
  CheckCircle2,
} from 'lucide-react';

interface PatientRow {
  id: string;
  name: string;
  preferred_channel: string;
  has_whatsapp: boolean | null;
  language_preference: string | null;
  is_optout: boolean;
  created_at: string;
}

export default function Patients() {
  const { isGuest, requireAuth } = useGuestMode();
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Add patient modal
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [languagePreference, setLanguagePreference] = useState('english');
  const [visitDate, setVisitDate] = useState(new Date().toISOString().split('T')[0]);
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const fetchPatients = async () => {
    if (isGuest) {
      setPatients(demoPatients);
      setTotal(demoPatients.length);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await patientsApi.list(page, 20);
      setPatients(res.data?.patients ?? []);
      setTotal(res.data?.total ?? 0);
    } catch {
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
  }, [page, isGuest]);

  const handleOpenAdd = () => {
    requireAuth(() => {
      setFormError('');
      setModalOpen(true);
    });
  };

  const handleCreatePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const patientRes = await patientsApi.create({
        name: name.trim(),
        phone: phone.trim(),
        preferred_channel: 'whatsapp',
        language_preference: languagePreference,
      });

      const createdPatientId = patientRes.data?.id;
      if (createdPatientId && visitDate) {
        await appointmentsApi.create({
          patient_id: createdPatientId,
          visit_date: visitDate,
          next_visit_date: nextVisitDate || undefined,
          notes: notes.trim() || undefined,
          source: 'manual',
        });
      }

      setModalOpen(false);
      setName('');
      setPhone('');
      setNextVisitDate('');
      setNotes('');
      await fetchPatients();
    } catch (err: any) {
      setFormError(err.response?.data?.detail || 'Failed to save patient.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    requireAuth(async () => {
      if (!window.confirm('Delete this patient and their appointment history?')) return;
      setDeletingId(id);
      try {
        await patientsApi.delete(id);
        await fetchPatients();
      } finally {
        setDeletingId(null);
      }
    });
  };

  const filtered = search.trim()
    ? patients.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
    : patients;

  const totalPages = Math.max(1, Math.ceil(total / 20));

  return (
    <>
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <h2 className="text-sm font-semibold text-slate-800">Add Patient & Visit</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreatePatient} className="p-6 space-y-4">
              {formError && (
                <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ramesh Kumar"
                  className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp / Mobile</label>
                <input
                  type="tel"
                  required
                  minLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919876543210"
                  className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Language</label>
                  <select
                    value={languagePreference}
                    onChange={(e) => setLanguagePreference(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="english">English</option>
                    <option value="hindi">Hindi</option>
                    <option value="tamil">Tamil</option>
                    <option value="marathi">Marathi</option>
                    <option value="bengali">Bengali</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Visit Date</label>
                  <input
                    type="date"
                    required
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Next Follow-Up Date (optional)</label>
                <input
                  type="date"
                  value={nextVisitDate}
                  onChange={(e) => setNextVisitDate(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Notes (AES-256 encrypted)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional follow-up note"
                  className="w-full h-9 px-3 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 flex items-center gap-1.5"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Patient
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-lg font-semibold text-slate-800">Patients</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              {total} registered patient{total === 1 ? '' : 's'} · phone numbers encrypted at rest
            </p>
          </div>
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Patient
          </button>
        </div>

        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter patients by name..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="w-6 h-6 text-slate-400 animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Users className="w-10 h-10 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-500">No patients found</p>
              <p className="text-xs text-slate-400 mt-1">
                Upload an Excel/photo register or add a patient manually.
              </p>
            </div>
          ) : (
            <table className="w-full text-sm min-w-[600px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500">Name</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500">Channel</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500">Language</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500">Added</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => (
                  <tr key={p.id} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-800">{p.name}</td>
                    <td className="px-4 py-3 text-slate-600 capitalize">
                      <span className="inline-flex items-center gap-1 text-xs">
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                        {p.preferred_channel}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500 capitalize text-xs">
                      {p.language_preference || 'english'}
                    </td>
                    <td className="px-4 py-3">
                      {p.is_optout ? (
                        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-200">
                          <Ban className="w-3 h-3" />
                          Opted out
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap">
                      {new Date(p.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDelete(p.id)}
                        disabled={deletingId === p.id}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors disabled:opacity-50"
                        title="Delete patient"
                      >
                        {deletingId === p.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Page {page} of {totalPages}</span>
            <div className="flex gap-1">
              <button
                onClick={() => setPage(Math.max(1, page - 1))}
                disabled={page === 1}
                className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setPage(Math.min(totalPages, page + 1))}
                disabled={page === totalPages}
                className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
