import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Video, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';

const toErrMsg = (e, fb) => {
  const v =
    e?.response?.data?.error ??
    e?.response?.data?.detail ??
    e?.response?.data?.message ??
    e?.message ??
    e;
  if (!v) return fb;
  if (typeof v === 'string') return v;
  if (typeof v === 'object') return v.message || v.detail || v.code || fb;
  return String(v);
};

const SignupPage = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const { signup } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      await signup(username, email, password);
      navigate('/');
    } catch (err) {
      setError(toErrMsg(err, 'Registration failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-black flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-sm">
        {/* Brand header */}
        <div className="text-center mb-8">
          <div className="w-10 h-10 mx-auto rounded border border-[#2a2a2a] bg-[#0c0c0c] flex items-center justify-center mb-3">
            <Video className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-lg font-mono font-semibold uppercase tracking-wider text-white">
            VSR Studio
          </h1>
          <p className="text-xs text-[#71717a] mt-1 font-mono">
            Initialize an isolated user workspace
          </p>
        </div>

        {/* Card */}
        <div className="border border-[#222222] bg-[#0a0a0a] p-6 shadow-2xl">
          {error && (
            <div className="p-3 mb-4 border border-red-900/60 bg-red-950/20 text-red-400 text-xs font-mono flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-mono text-[#a1a1aa] mb-1.5 uppercase">
                Username / Workspace Name
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                placeholder="studio_operator"
                className="w-full bg-[#121212] border border-[#262626] text-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-white transition-colors placeholder:text-[#3f3f46]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-[#a1a1aa] mb-1.5 uppercase">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="operator@vsr-studio.internal"
                className="w-full bg-[#121212] border border-[#262626] text-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-white transition-colors placeholder:text-[#3f3f46]"
              />
            </div>

            <div>
              <label className="block text-xs font-mono text-[#a1a1aa] mb-1.5 uppercase">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[#121212] border border-[#262626] text-white px-3 py-2 text-xs font-mono focus:outline-none focus:border-white transition-colors placeholder:text-[#3f3f46]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 bg-white hover:bg-neutral-200 text-black text-xs font-mono font-semibold uppercase tracking-wider transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Provisioning Workspace...</span>
                </>
              ) : (
                <>
                  <span>Create Account</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="text-center mt-6 text-xs font-mono text-[#71717a]">
          Already registered?{' '}
          <Link to="/login" className="text-white hover:underline">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
};

export default SignupPage;