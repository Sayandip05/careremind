import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi } from '@/api/auth';
import { clinicsApi } from '@/api/clinics';
import { useAuthStore } from '@/store/authStore';
import {
  ArrowRight,
  BellRing,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  Sparkles,
  Upload,
  UserCheck,
} from 'lucide-react';

type Step = 1 | 2 | 3;

const SPECIALTIES = [
  { value: 'general', label: 'General Medicine' },
  { value: 'dental', label: 'Dental' },
  { value: 'eye', label: 'Eye / Ophthalmology' },
  { value: 'orthopedic', label: 'Orthopedic' },
  { value: 'pediatric', label: 'Pediatric / Child' },
  { value: 'skin', label: 'Skin / Dermatology' },
  { value: 'diagnosis', label: 'Diagnosis / Lab' },
];

const LANGUAGES = [
  { value: 'english', label: 'English' },
  { value: 'hindi', label: 'Hindi' },
  { value: 'tamil', label: 'Tamil' },
  { value: 'marathi', label: 'Marathi' },
  { value: 'bengali', label: 'Bengali' },
];

export default function Onboarding() {
  const navigate = useNavigate();
  const { isAuthenticated, user, login, setUser } = useAuthStore();

  const [step, setStep] = useState<Step>(isAuthenticated ? 2 : 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Doctor account / profile
  const [doctorName, setDoctorName] = useState(user?.doctor_name || '');
  const [clinicName, setClinicName] = useState(user?.clinic_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');
  const [specialty, setSpecialty] = useState(user?.specialty || 'general');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [languagePreference, setLanguagePreference] = useState('english');

  // Step 2: Primary clinic location
  const [locationName, setLocationName] = useState(
    user?.clinic_name ? `${user.clinic_name} - Main` : '',
  );
  const [addressLine, setAddressLine] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [stateName, setStateName] = useState('');
  const [clinicPhone, setClinicPhone] = useState('');

  const inputClass =
    'w-full h-10 px-3 text-sm border border-slate-200 rounded-lg bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E5F3A] focus:border-transparent transition-shadow';

  const handleAccountStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (!isAuthenticated) {
        const regRes = await authApi.register({
          doctor_name: doctorName.trim(),
          clinic_name: clinicName.trim(),
          email: email.trim(),
          password,
          specialty,
          whatsapp_number: whatsappNumber.trim() || undefined,
          language_preference: languagePreference,
        });
        const {
          access_token,
          tenant_id,
          doctor_name,
          clinic_name,
          email: userEmail,
          specialty: userSpecialty,
          plan,
        } = regRes.data;
        login(access_token, {
          id: tenant_id,
          doctor_name,
          clinic_name,
          email: userEmail,
          specialty: userSpecialty || specialty,
          plan: plan || 'free',
        });
      } else {
        const updateRes = await authApi.updateProfile({
          doctor_name: doctorName.trim(),
          clinic_name: clinicName.trim(),
          specialty,
          whatsapp_number: whatsappNumber.trim() || undefined,
        });
        if (user) {
          setUser({
            ...user,
            doctor_name: updateRes.data.doctor_name,
            clinic_name: updateRes.data.clinic_name,
            specialty: updateRes.data.specialty,
          });
        }
      }
      if (!locationName) {
        setLocationName(`${clinicName.trim()} - Main`);
      }
      setStep(2);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Could not save account details.');
    } finally {
      setLoading(false);
    }
  };

  const handleClinicStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await clinicsApi.create({
        clinic_name: locationName.trim(),
        address_line: addressLine.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
        state: stateName.trim() || undefined,
        phone: clinicPhone.trim() || undefined,
      });
      setStep(3);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to add clinic location.');
    } finally {
      setLoading(false);
    }
  };

  const stepsMeta = [
    { id: 1, title: 'Clinic Profile', icon: UserCheck },
    { id: 2, title: 'Clinic Location', icon: MapPin },
    { id: 3, title: 'Ready to Go', icon: Sparkles },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        {/* Brand */}
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-left"
          >
            <div className="w-8 h-8 bg-[#1E5F3A] rounded-lg flex items-center justify-center text-white">
              <BellRing className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold text-slate-800">CareRemind</span>
          </button>
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/dashboard' : '/login')}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {isAuthenticated ? 'Go to Dashboard' : 'Already registered? Sign in'}
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          {stepsMeta.map((item) => {
            const Icon = item.icon;
            const active = step === item.id;
            const completed = step > item.id;
            return (
              <div
                key={item.id}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white border-[#1E5F3A] text-[#1E5F3A] shadow-sm'
                    : completed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-white/60 border-slate-200 text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.title}</span>
              </div>
            );
          })}
        </div>

        {/* Card */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
          {error && (
            <div className="mb-5 rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleAccountStep} className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  Set up your clinic profile
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Tell us about your practice so CareRemind can tailor reminder schedules and templates.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Doctor Name
                  </label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="Dr. Arjun Mehta"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Clinic Name
                  </label>
                  <input
                    type="text"
                    required
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder="City Health Clinic"
                    className={inputClass}
                  />
                </div>
              </div>

              {!isAuthenticated && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="doctor@clinic.com"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Specialty
                  </label>
                  <select
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    className={inputClass}
                  >
                    {SPECIALTIES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Reminder Language
                  </label>
                  <select
                    value={languagePreference}
                    onChange={(e) => setLanguagePreference(e.target.value)}
                    className={inputClass}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  WhatsApp Number (optional)
                </label>
                <input
                  type="tel"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-[#1E5F3A] hover:bg-[#15472B] text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    Continue to Clinic Location
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleClinicStep} className="space-y-4">
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  Add your primary clinic location
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Patients use this address when booking slots and receiving appointment reminders.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location Label
                </label>
                <input
                  type="text"
                  required
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="Main Clinic - MG Road"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Street Address
                </label>
                <input
                  type="text"
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder="123 MG Road, Near City Mall"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Mumbai"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pincode
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="400001"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    State
                  </label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="Maharashtra"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reception Phone (optional)
                </label>
                <input
                  type="tel"
                  value={clinicPhone}
                  onChange={(e) => setClinicPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className={inputClass}
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-4 h-10 border border-slate-200 text-slate-600 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Skip for now
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 h-10 bg-[#1E5F3A] hover:bg-[#15472B] text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Building2 className="w-4 h-4" />
                      Save Clinic & Finish
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <div className="text-center py-4 space-y-5">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  Your clinic is ready!
                </h1>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  Start by uploading an Excel patient sheet or register photo, or explore your live clinic dashboard.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/upload')}
                  className="flex-1 h-10 bg-[#1E5F3A] hover:bg-[#15472B] text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Upload Patient Register
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="flex-1 h-10 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg flex items-center justify-center gap-2 transition-colors"
                >
                  Open Dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
