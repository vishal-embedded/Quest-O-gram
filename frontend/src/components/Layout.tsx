import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Compass,
  Flower2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Sprout,
  UserCircle2,
  X,
} from "lucide-react";
import { useAuth } from "../auth-context";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/my-shared-quests", label: "My Shared Quests", icon: Compass, end: false },
  { to: "/joined-quests", label: "Joined Quests", icon: Sprout, end: false },
  { to: "/create", label: "Create Shared Quest", icon: PlusCircle, end: false },
  { to: "/join", label: "Join with Code", icon: KeyRound, end: false },
  { to: "/garden", label: "My Garden", icon: Flower2, end: false },
  { to: "/profile", label: "My Profile", icon: UserCircle2, end: false },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  function handleLogout() {
    logout();
    navigate("/auth");
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <NavLink
          to="/"
          onClick={() => setMobileOpen(false)}
          className="mb-7 flex items-center gap-2.5 px-2 py-1"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-700 text-cream-50 shadow-sm">
            <Sprout className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-lg font-semibold leading-none text-forest-900">
              Quest-o-gram
            </div>
            <div className="mt-0.5 text-[11px] font-medium text-forest-500">
              Shared Quests &amp; Gardens
            </div>
          </div>
        </NavLink>

        <nav className="space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-forest-700 text-white shadow-sm"
                    : "text-forest-700 hover:bg-cream-100 hover:text-forest-900"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="mt-6 border-t border-cream-200 pt-4">
        <div className="mb-3 flex items-center gap-3 px-2">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              className="h-9 w-9 rounded-full border border-cream-200 object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-forest-100 text-sm font-semibold text-forest-700">
              {user?.displayName?.slice(0, 2).toUpperCase() ?? "Q"}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-forest-900">
              {user?.displayName}
            </div>
            <div className="truncate text-xs text-forest-500">{user?.email}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-forest-600 transition hover:bg-cream-100 hover:text-forest-900"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-cream-50">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-cream-200 bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile header + drawer */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-cream-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest-700 text-cream-50">
              <Sprout className="h-4 w-4" />
            </div>
            <span className="font-display text-base font-semibold text-forest-900">
              Quest-o-gram
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="rounded-lg p-2 text-forest-700 hover:bg-cream-100"
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileOpen && (
          <div
            className="fixed inset-0 z-40 bg-forest-900/30 lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <div
              className="h-full w-64 bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              {sidebarContent}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
