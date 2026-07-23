import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const nav = [
  { to: '/', label: 'Dashboard', icon: '🏠', end: true },
  { to: '/insurance', label: 'Insurance AI', icon: '🛡️', highlight: true },
  { to: '/chat', label: 'Ask MediAssist', icon: '💬', highlight: true },
  { to: '/find-care', label: 'Find Care', icon: '🏥' },
  { to: '/records', label: 'Medical Records', icon: '📁' },
  { to: '/family', label: 'Family Vault', icon: '👪' },
  { to: '/monitoring', label: 'Monitoring', icon: '📈' }
];

export default function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      <aside className="md:w-64 bg-ink-800 border-b md:border-b-0 md:border-r border-white/5 p-4 md:min-h-screen">
        <div className="flex items-center gap-2 px-2 py-3">
          <span className="text-2xl">🩺</span>
          <span className="font-bold text-lg tracking-tight">MediAssist <span className="text-brand-400">AI</span></span>
        </div>
        <nav className="mt-6 flex md:flex-col gap-1 overflow-x-auto">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2 px-3 py-2 rounded-xl text-sm whitespace-nowrap transition ${
                  isActive
                    ? item.highlight ? 'bg-brand-500 text-ink-900 font-semibold' : 'bg-white/10 text-white'
                    : 'text-slate-300 hover:bg-white/5'
                }`
              }
            >
              <span>{item.icon}</span> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-8 px-2 hidden md:block">
          <div className="text-xs text-slate-400">Signed in as</div>
          <div className="text-sm font-medium truncate">{user?.name}</div>
          <button onClick={logout} className="btn-secondary text-xs mt-3 w-full">Log out</button>
        </div>
      </aside>
      <main className="flex-1 p-4 md:p-8 max-w-6xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
}
