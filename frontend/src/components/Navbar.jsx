
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LogOut, Video } from 'lucide-react';

const Navbar = () => {
  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="border-b border-[#1f1f1f] bg-black sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">

        <Link
          to="/"
          replace
          className="flex items-center gap-3 group"
        >
          <div className="w-8 h-8 rounded border border-[#2a2a2a] bg-[#0c0c0c] flex items-center justify-center">
            <Video className="w-4 h-4 text-white" />
          </div>

          <div>
            <div className="text-sm font-semibold tracking-wider uppercase text-white font-mono">
              VSR Studio
            </div>
            <div className="text-[10px] text-[#737373] tracking-widest uppercase">
              Video Super Resolution & Enhancement
            </div>
          </div>
        </Link>

        {isAuthenticated && (
          <div className="flex items-center gap-4">

            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded border border-[#222222] bg-[#0a0a0a] text-xs font-mono text-[#a1a1aa]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Workspace:</span>
              <span className="text-white font-medium truncate max-w-[140px]">
                {user?.username}
              </span>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded border border-[#262626] bg-[#0f0f0f] hover:bg-[#1a1a1a] text-xs font-medium text-[#d4d4d4] hover:text-white transition-colors"
              title="Sign out of current workspace"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

          </div>
        )}

      </div>
    </header>
  );
};

export default Navbar;
