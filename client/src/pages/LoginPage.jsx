import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, GraduationCap, Lock, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';
import AlertBanner from '../components/ui/AlertBanner';
import Button from '../components/ui/Button';
import { Input } from '../components/ui/Input';

const REG_NUM_REGEX = /^\d{16}$/;

export default function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState('student'); // 'student' | 'staff'
  const [registerNumber, setRegisterNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldError('');

    if (mode === 'student' && !REG_NUM_REGEX.test(registerNumber.trim())) {
      setFieldError('Register number must be exactly 16 digits (numbers only).');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        mode === 'student'
          ? { registerNumber: registerNumber.trim(), password }
          : { email: email.trim(), password };
      const signedIn = await login(payload);
      toast.success(`Welcome back, ${signedIn.name}!`);
      navigate('/dashboard');
    } catch (err) {
      const msg = err.response?.data?.error || 'Unable to sign in. Please try again.';
      setError(msg);
      toast.error(msg, 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Welcome back"
      subtitle="Students sign in with their 16-digit register number; faculty and admins use email."
    >
      {/* Mode Switcher */}
      <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-subtle bg-page/70 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('student');
            setError('');
            setFieldError('');
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            mode === 'student'
              ? 'brand-gradient text-white shadow-sm'
              : 'text-secondary hover:text-primary'
          }`}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          Student
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('staff');
            setError('');
            setFieldError('');
          }}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
            mode === 'staff'
              ? 'brand-gradient text-white shadow-sm'
              : 'text-secondary hover:text-primary'
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          Faculty / Admin
        </button>
      </div>

      <div className="mb-4">
        <AlertBanner type="error" message={error} />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'student' ? (
          <Input
            id="login-register-number"
            label="16-Digit Register Number"
            type="text"
            inputMode="numeric"
            maxLength={16}
            required
            value={registerNumber}
            onChange={(e) => setRegisterNumber(e.target.value.replace(/\D/g, '').slice(0, 16))}
            error={fieldError}
            helperText="Exactly 16 numeric digits (no spaces or letters)."
            placeholder="2403123456782053"
          />
        ) : (
          <Input
            id="login-email"
            label="College Email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@college.edu"
          />
        )}

        <Input
          id="login-password"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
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

        <Button type="submit" loading={submitting} className="w-full" size="lg">
          <Lock className="h-4 w-4" />
          {submitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-secondary">
        Need an account?{' '}
        <Link
          to="/register"
          className="font-semibold text-[#4F46E5] hover:underline dark:text-[#22D3EE]"
        >
          Register here
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
