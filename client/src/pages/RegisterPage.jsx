import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Eye, EyeOff, Info, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { fetchDepartments } from '../api/departmentsApi';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';
import AlertBanner from '../components/ui/AlertBanner';
import Button from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';

const REG_NUM_REGEX = /^\d{16}$/;

export default function RegisterPage() {
  const { user, register } = useAuth();
  const toast = useToast();
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({
    role: 'student',
    registerNumber: '',
    name: '',
    email: '',
    password: '',
    departmentId: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [loadingDepts, setLoadingDepts] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchDepartments()
      .then((list) => {
        setDepartments(list);
        if (list.length > 0) {
          setForm((prev) => ({ ...prev, departmentId: prev.departmentId || list[0]._id }));
        }
      })
      .catch(() => setError('Failed to load departments.'))
      .finally(() => setLoadingDepts(false));
  }, []);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const isStudent = form.role === 'student';

  const validateClient = () => {
    const errs = {};
    if (isStudent) {
      if (!REG_NUM_REGEX.test(form.registerNumber.trim())) {
        errs.registerNumber = 'Register number must be exactly 16 digits (numbers only).';
      }
    } else {
      if (!form.email.includes('@')) errs.email = 'Enter a valid email address.';
    }
    if (form.name.trim().length < 2) errs.name = 'Enter at least 2 characters.';
    if (form.password.length < 10) {
      errs.password = 'Must be at least 10 characters with upper, lower, number, and symbol.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!validateClient()) return;

    const payload = isStudent
      ? {
          role: 'student',
          registerNumber: form.registerNumber.trim(),
          name: form.name.trim(),
          departmentId: form.departmentId,
          password: form.password,
        }
      : {
          role: 'faculty',
          name: form.name.trim(),
          email: form.email.trim(),
          departmentId: form.departmentId,
          password: form.password,
        };

    setSubmitting(true);
    try {
      const data = await register(payload);
      setSuccess(data.message);
      toast.success(data.message);
      setForm((prev) => ({ ...prev, registerNumber: '', name: '', email: '', password: '' }));
      setFieldErrors({});
    } catch (err) {
      const apiErr = err.response?.data;
      const msg = apiErr?.details?.[0]?.message || apiErr?.error || 'Registration failed.';
      setError(msg);
      toast.error(msg, 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Create an account"
      subtitle="Students register with their 16-digit register number; faculty use college email."
    >
      <div className="mb-4 space-y-2">
        <AlertBanner type="error" message={error} />
        <AlertBanner type="success" message={success} />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            id="reg-role"
            label="Role"
            value={form.role}
            onChange={(e) => {
              setFieldErrors({});
              setForm({ ...form, role: e.target.value });
            }}
          >
            <option value="student">Student</option>
            <option value="faculty">Faculty</option>
          </Select>

          <Select
            id="reg-dept"
            label="Department"
            required
            disabled={loadingDepts || departments.length === 0}
            value={form.departmentId}
            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
          >
            {departments.map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.code} — {dept.name}
              </option>
            ))}
          </Select>
        </div>

        {isStudent ? (
          <>
            <div className="flex items-start gap-2 rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/10 p-3 text-xs text-secondary">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0891B2] dark:text-[#22D3EE]" />
              <span>
                No email needed. If your register number is in your department roster, your name, department, and batch will be linked and activated automatically.
              </span>
            </div>

            <Input
              id="reg-register-number"
              label="16-Digit Register Number"
              type="text"
              inputMode="numeric"
              maxLength={16}
              required
              value={form.registerNumber}
              onChange={(e) =>
                setForm({ ...form, registerNumber: e.target.value.replace(/\D/g, '').slice(0, 16) })
              }
              error={fieldErrors.registerNumber}
              helperText={`${form.registerNumber.length}/16 digits`}
              placeholder="2403123456782053"
            />
          </>
        ) : (
          <Input
            id="reg-email"
            label="College Email"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            error={fieldErrors.email}
            placeholder="faculty@college.edu"
          />
        )}

        <Input
          id="reg-name"
          label="Full Name"
          type="text"
          required
          minLength={2}
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          error={fieldErrors.name}
          placeholder="Aarav Sharma"
        />

        <Input
          id="reg-password"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          required
          minLength={10}
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          error={fieldErrors.password}
          helperText="Min 10 chars with uppercase, lowercase, number, and special symbol."
          placeholder="Create a strong password"
          rightSlot={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="rounded-lg p-1 text-[#64748B] transition hover:text-[#0F172A] dark:text-[#AAB4CC] dark:hover:text-[#F1F5F9]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />

        <Button
          type="submit"
          loading={submitting}
          disabled={loadingDepts}
          className="w-full"
          size="lg"
        >
          <UserPlus className="h-4 w-4" />
          {submitting ? 'Submitting...' : 'Create Account'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-secondary">
        Already registered?{' '}
        <Link
          to="/login"
          className="font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
        >
          Sign in
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
