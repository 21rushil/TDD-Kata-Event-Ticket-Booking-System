import { useEffect, useState } from "react";
import { apiFetch, decodeToken } from "./api";

const EMPTY_EVENT_FORM = {
  event_code: "",
  name: "",
  venue: "",
  category: "concert",
  date_time: "",
  ticket_price: "",
  seats_available: "",
};

const FILTER_FIELD_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100";

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const decoded = decodeToken(token);
  const isAdmin = decoded?.role === "admin";
  const isOrganizer = decoded?.role === "organizer" || isAdmin;
  const organizerStatus = decoded?.organizer_status;
  const canBook = !isOrganizer || isAdmin;
  const emailName = decoded?.email?.split("@")[0]
    ?.replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  const displayName = decoded?.name || emailName || "Account";
  const firstName = displayName.split(/\s+/)[0];
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: "",
    request_organizer: false,
  });

  const [activeTab, setActiveTab] = useState("events");
  const [banner, setBanner] = useState({ type: "", text: "" });
  const [loading, setLoading] = useState(false);

  const [events, setEvents] = useState([]);
  const [ticketCounts, setTicketCounts] = useState({});
  const [filters, setFilters] = useState({
    name: "",
    venue: "",
    category: "",
    start_date: "",
    end_date: "",
    min_price: "",
    max_price: "",
  });

  const [bookings, setBookings] = useState([]);
  const [adminUsers, setAdminUsers] = useState([]);
  const activeAdminCount = adminUsers.filter(
    (account) => account.role === "admin" && !account.is_blocked,
  ).length;

  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [eventForm, setEventForm] = useState(EMPTY_EVENT_FORM);

  const showMessage = (type, text) => {
    setBanner({ type, text });
    setTimeout(() => setBanner({ type: "", text: "" }), 4000);
  };

  const loadEvents = async (customFilters = null) => {
    setLoading(true);
    try {
      const active = customFilters || filters;
      const params = new URLSearchParams();
      if (active.name) params.set("name", active.name);
      if (active.venue) params.set("venue", active.venue);
      if (active.category) params.set("category", active.category);
      if (active.start_date) params.set("start_date", new Date(active.start_date).toISOString());
      if (active.end_date) params.set("end_date", new Date(active.end_date).toISOString());
      if (active.min_price) params.set("min_price", active.min_price);
      if (active.max_price) params.set("max_price", active.max_price);

      const queryString = params.toString();
      const endpoint = queryString ? `/api/events/search?${queryString}` : "/api/events";
      const data = await apiFetch(endpoint);
      setEvents(Array.isArray(data) ? data : []);
    } catch (err) {
      showMessage("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadBookings = async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/bookings/me");
      setBookings(Array.isArray(data) ? data : []);
    } catch (err) {
      showMessage("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadAdminUsers = async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/admin/users");
      setAdminUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      showMessage("error", err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    if (activeTab === "events") {
      loadEvents();
    } else if (activeTab === "bookings") {
      loadBookings();
    } else if (activeTab === "admin" && isAdmin) {
      loadAdminUsers();
    }
  }, [token, activeTab, isAdmin]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    try {
      if (authMode === "register") {
        await apiFetch("/api/auth/register", {
          method: "POST",
          body: JSON.stringify(authForm),
        });
        showMessage(
          "success",
          authForm.request_organizer
            ? "Account created. You can book events while organizer access is pending."
            : "Account created! Please sign in.",
        );
        setAuthMode("login");
        setAuthForm({ name: "", email: authForm.email, password: "", request_organizer: false });
      } else {
        const data = await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: authForm.email,
            password: authForm.password,
          }),
        });
        localStorage.setItem("token", data.access_token);
        setToken(data.access_token);
        setActiveTab("events");
      }
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    setToken(null);
    setEvents([]);
    setBookings([]);
    setAdminUsers([]);
  };

  const handleBookTickets = async (eventId) => {
    const qty = Number(ticketCounts[eventId] || 1);
    try {
      await apiFetch(`/api/events/${eventId}/book`, {
        method: "POST",
        body: JSON.stringify({ tickets: qty }),
      });
      showMessage("success", `Booked ${qty} ticket(s) successfully!`);
      loadEvents();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const handleCancelBooking = async (bookingId) => {
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
      });
      showMessage("success", "Booking cancelled and seats restored.");
      loadBookings();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const handleAdminUserAction = async (userId, action) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/${action}`, { method: "POST" });
      showMessage(
        "success",
        action === "approve-organizer"
          ? "Organizer approved. They need to sign in again to activate organizer controls."
          : action === "reject-organizer"
            ? "Organizer request rejected."
            : action === "block"
              ? "Account blocked; existing sessions are now invalid."
              : "Account unblocked.",
      );
      loadAdminUsers();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const openCreateModal = () => {
    setEditingEventId(null);
    setEventForm(EMPTY_EVENT_FORM);
    setShowEventModal(true);
  };

  const openEditModal = (ev) => {
    setEditingEventId(ev.id);
    setEventForm({
      event_code: ev.event_code,
      name: ev.name,
      venue: ev.venue,
      category: ev.category,
      date_time: ev.date_time ? ev.date_time.slice(0, 16) : "",
      ticket_price: ev.ticket_price,
      seats_available: ev.seats_available,
    });
    setShowEventModal(true);
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    const payload = {
      ...eventForm,
      date_time: new Date(eventForm.date_time).toISOString(),
      ticket_price: Number(eventForm.ticket_price),
      seats_available: Number(eventForm.seats_available),
    };

    try {
      if (editingEventId) {
        await apiFetch(`/api/events/${editingEventId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        showMessage("success", "Event updated!");
      } else {
        await apiFetch("/api/events", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showMessage("success", "Event created!");
      }
      setShowEventModal(false);
      loadEvents();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const handleDeleteEvent = async (eventId) => {
    try {
      await apiFetch(`/api/events/${eventId}`, { method: "DELETE" });
      showMessage("success", "Event deleted.");
      loadEvents();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  const handleAddSeats = async (eventId) => {
    const input = window.prompt("How many seats to add?", "10");
    const seats = Number(input);
    if (!seats || seats < 1) return;

    try {
      await apiFetch(`/api/events/${eventId}/add-seats`, {
        method: "POST",
        body: JSON.stringify({ seats }),
      });
      showMessage("success", `Added ${seats} seats.`);
      loadEvents();
    } catch (err) {
      showMessage("error", err.message);
    }
  };

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f3f5fa] p-4 sm:p-8">
        <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10 md:grid-cols-2">
          <aside className="relative hidden min-h-[600px] flex-col justify-between overflow-hidden bg-slate-950 p-10 text-white md:flex">
            <div
              aria-hidden="true"
              className="absolute -right-24 -top-20 h-80 w-80 rounded-full border-[36px] border-indigo-400/10"
            />
            <div
              aria-hidden="true"
              className="absolute bottom-28 right-10 h-24 w-24 rounded-full bg-amber-300/10 blur-xl"
            />
            <div className="relative z-10 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-lg font-bold">
                E
              </span>
              <span className="text-lg font-semibold tracking-tight">EventPass</span>
            </div>

            <div className="relative z-10 max-w-md">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium tracking-wide text-indigo-100">
                <span className="h-2 w-2 rounded-full bg-amber-300" />
                YOUR PLANS, ALL IN ONE PLACE
              </p>
              <h2 className="text-4xl font-semibold leading-tight tracking-tight">
                Make room for{" "}
                <span className="text-amber-300">memories.</span>
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-6 text-slate-300">
                Find live music, comedy, and new ideas to share with your people.
              </p>
            </div>

            <p className="relative z-10 text-xs text-slate-400">
              Discover something good. Make a night of it.
            </p>
          </aside>

          <section className="flex items-center px-6 py-10 sm:px-10 md:px-12">
            <div className="mx-auto w-full max-w-sm">
              <div className="mb-8 md:hidden">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-lg font-bold text-white">
                    E
                  </span>
                  <span className="text-lg font-semibold text-slate-900">EventPass</span>
                </div>
              </div>
              <p className="text-sm font-semibold text-indigo-600">
                {authMode === "login" ? "Welcome back" : "Get started"}
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
                {authMode === "login" ? "Sign in to EventPass" : "Create your account"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {authMode === "login"
                  ? "Pick up where you left off and see what’s happening."
                  : "A few details and you’re ready to find your next event."}
              </p>

              {banner.text && (
                <div
                  className={`mt-6 rounded-xl border p-3 text-sm ${
                    banner.type === "error"
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {banner.text}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="mt-7 space-y-5">
                {authMode === "register" && (
                  <div>
                    <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700">
                      Full name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={authForm.name}
                      onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                      className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700">
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={authForm.email}
                    onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  />
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    value={authForm.password}
                    onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                  />
                </div>

                {authMode === "register" && (
                  <div>
                    <label htmlFor="auth-organizer-request" className="block text-sm font-medium text-slate-700">
                      Account type
                    </label>
                    <select
                      id="auth-organizer-request"
                      value={authForm.request_organizer ? "organizer" : "attendee"}
                      onChange={(e) =>
                        setAuthForm({
                          ...authForm,
                          request_organizer: e.target.value === "organizer",
                        })
                      }
                      className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                    >
                      <option value="attendee">Attendee</option>
                      <option value="organizer">Request organizer access (approval required)</option>
                    </select>
                    {authForm.request_organizer && (
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        You can book events while an admin reviews your request.
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-200"
                >
                  {authMode === "login" ? "Sign in" : "Create account"}
                </button>
              </form>

              <div className="mt-6 border-t border-slate-100 pt-5 text-center">
                {authMode === "login" ? (
                  <p className="text-sm text-slate-500">
                    New to EventPass?{" "}
                    <button
                      type="button"
                      onClick={() => setAuthMode("register")}
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Create an account
                    </button>
                  </p>
                ) : (
                  <p className="text-sm text-slate-500">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => setAuthMode("login")}
                      className="font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Sign in
                    </button>
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-3 px-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-7">
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-base font-bold text-white shadow-sm shadow-indigo-200 sm:h-10 sm:w-10 sm:rounded-xl sm:text-lg">
                E
              </span>
              <span className="text-base font-semibold tracking-tight text-slate-950 sm:text-lg">
                EventPass
              </span>
            </div>
            <nav className="flex shrink-0 items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("events")}
                className={`rounded-full px-2.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm ${
                  activeTab === "events"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                Events
              </button>
              {canBook && (
                <button
                  type="button"
                  onClick={() => setActiveTab("bookings")}
                  className={`rounded-full px-2.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm ${
                    activeTab === "bookings"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="sm:hidden">Bookings</span>
                  <span className="hidden sm:inline">My Bookings</span>
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab("admin")}
                  className={`rounded-full px-2.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm ${
                    activeTab === "admin"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  Admin
                </button>
              )}
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            <span className="max-w-14 truncate text-xs font-semibold text-slate-700 sm:hidden">
              {firstName}
            </span>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                {initials}
              </span>
              <div className="max-w-36">
                <p className="truncate text-sm font-semibold leading-4 text-slate-900">
                  {displayName}
                </p>
                <p className="mt-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  {isAdmin
                    ? "Admin"
                    : isOrganizer
                      ? "Organizer"
                      : decoded?.organizer_status === "pending"
                        ? "Organizer request pending"
                        : "Attendee"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="text-xs font-medium text-slate-500 transition hover:text-slate-950 sm:text-sm"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-10">
        {organizerStatus === "pending" && (
          <div
            role="status"
            className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          >
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
            <div>
              <p className="font-semibold">Waiting for admin approval</p>
              <p className="mt-1 text-amber-700">
                Your organizer access request is pending. You can continue booking events.
              </p>
            </div>
          </div>
        )}
        {banner.text && (
          <div
            className={`mb-6 p-3.5 rounded-xl text-sm font-medium ${
              banner.type === "error"
                ? "bg-rose-50 text-rose-700 border border-rose-200"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
            }`}
          >
            {banner.text}
          </div>
        )}

        {activeTab === "events" && (
          <div>
            <section className="relative isolate mb-7 overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-indigo-800 px-6 py-8 text-white shadow-lg shadow-indigo-950/10 sm:px-9 sm:py-10">
              <div
                aria-hidden="true"
                className="absolute -right-16 -top-24 h-72 w-72 rounded-full border-[34px] border-white/5"
              />
              <div
                aria-hidden="true"
                className="absolute bottom-[-5rem] right-40 h-40 w-40 rounded-full bg-indigo-400/10 blur-2xl"
              />
              <div className="relative flex flex-wrap items-end justify-between gap-6">
                <div className="max-w-2xl">
                  <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-indigo-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                    GOOD PLANS START HERE
                  </p>
                  <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
                    Upcoming Events
                  </h1>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100/80 sm:text-base">
                    Find your next live show, big idea, or night out with friends.
                  </p>
                </div>
                {isOrganizer && (
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-950 shadow-sm transition hover:bg-indigo-50 focus:outline-none focus:ring-4 focus:ring-white/20"
                  >
                    + Create event
                  </button>
                )}
              </div>
            </section>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadEvents();
              }}
              className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm mb-6 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
            >
              <div className="col-span-full border-b border-slate-100 pb-3">
                <h2 className="text-sm font-semibold text-slate-900">Find an event</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Filter by details, dates, or ticket price.
                </p>
              </div>
              <input
                type="text"
                placeholder="Event name..."
                aria-label="Search name"
                value={filters.name}
                onChange={(e) => setFilters({ ...filters, name: e.target.value })}
                className={FILTER_FIELD_CLASS}
              />
              <input
                type="text"
                placeholder="Venue..."
                aria-label="Search venue"
                value={filters.venue}
                onChange={(e) => setFilters({ ...filters, venue: e.target.value })}
                className={FILTER_FIELD_CLASS}
              />
              <select
                aria-label="Filter category"
                value={filters.category}
                onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                className={FILTER_FIELD_CLASS}
              >
                <option value="">All Categories</option>
                <option value="concert">Concert</option>
                <option value="conference">Conference</option>
                <option value="sports">Sports</option>
                <option value="theatre">Theatre</option>
                <option value="comedy">Comedy</option>
              </select>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">From date</span>
                <input
                  type="datetime-local"
                  aria-label="Start date"
                  value={filters.start_date}
                  onChange={(e) => setFilters({ ...filters, start_date: e.target.value })}
                  className={FILTER_FIELD_CLASS}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">To date</span>
                <input
                  type="datetime-local"
                  aria-label="End date"
                  value={filters.end_date}
                  onChange={(e) => setFilters({ ...filters, end_date: e.target.value })}
                  className={FILTER_FIELD_CLASS}
                />
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Min price"
                aria-label="Min price"
                value={filters.min_price}
                onChange={(e) => setFilters({ ...filters, min_price: e.target.value })}
                className={FILTER_FIELD_CLASS}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="Max price"
                aria-label="Max price"
                value={filters.max_price}
                onChange={(e) => setFilters({ ...filters, max_price: e.target.value })}
                className={FILTER_FIELD_CLASS}
              />
              <button
                type="submit"
                className="min-h-10 rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-semibold transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => {
                  const cleared = {
                    name: "",
                    venue: "",
                    category: "",
                    start_date: "",
                    end_date: "",
                    min_price: "",
                    max_price: "",
                  };
                  setFilters(cleared);
                  loadEvents(cleared);
                }}
                className="min-h-10 rounded-lg border border-slate-300 bg-white text-slate-700 px-4 py-2 text-sm font-medium transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-200"
              >
                Reset
              </button>
            </form>

            {loading ? (
              <p className="text-sm text-slate-500">Loading events...</p>
            ) : events.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
                No matching events found.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {events.map((ev) => {
                  const hasStarted = new Date(ev.date_time) <= new Date();
                  const isSoldOut = ev.seats_available <= 0;
                  const isDisabled = hasStarted || isSoldOut;
                  const eventDate = new Date(ev.date_time);

                  return (
                    <div
                      key={ev.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-lg hover:shadow-slate-900/5"
                    >
                      <div>
                        <div className="mb-5 flex items-center justify-between gap-2">
                          <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                            {ev.category}
                          </span>
                          <span className="font-mono text-[11px] tracking-wide text-slate-400">
                            {ev.event_code}
                          </span>
                        </div>

                        <div className="flex gap-4">
                          <div className="flex h-[70px] w-[66px] shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-100 text-slate-800">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-600">
                              {eventDate.toLocaleDateString(undefined, { month: "short" })}
                            </span>
                            <span className="mt-0.5 text-2xl font-semibold leading-none">
                              {eventDate.getDate()}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-lg font-semibold leading-snug text-slate-950">
                              {ev.name}
                            </h2>
                            <p className="mt-1 truncate text-sm text-slate-600">{ev.venue}</p>
                            <p className="mt-1 text-xs font-medium text-slate-500">
                              {eventDate.toLocaleTimeString([], {
                                hour: "numeric",
                                minute: "2-digit",
                              })}
                            </p>
                          </div>
                        </div>

                        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                          <span className="text-lg font-semibold text-slate-950">
                            ₹{ev.ticket_price}
                          </span>
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              isSoldOut
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {isSoldOut ? "Sold Out" : `${ev.seats_available} seats left`}
                          </span>
                        </div>
                      </div>

                      {canBook && (
                        <div className="mt-4 border-t border-slate-100 pt-4">
                            <div className="flex items-center gap-2">
                              <label htmlFor={`qty-${ev.id}`} className="sr-only">
                                Tickets for {ev.name}
                              </label>
                              <input
                                id={`qty-${ev.id}`}
                                aria-label="Tickets"
                                type="number"
                                min="1"
                                max={Math.max(1, ev.seats_available)}
                                disabled={isDisabled}
                                value={ticketCounts[ev.id] ?? 1}
                                onChange={(e) =>
                                  setTicketCounts({ ...ticketCounts, [ev.id]: e.target.value })
                                }
                                className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm disabled:bg-slate-100"
                              />
                              <button
                                type="button"
                                disabled={isDisabled}
                                onClick={() => handleBookTickets(ev.id)}
                                className="flex-1 rounded-lg bg-indigo-600 text-white py-1.5 text-sm font-semibold hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition"
                              >
                                Book
                              </button>
                            </div>
                          </div>
                        )}

                        {isOrganizer && (
                          <div className="mt-3 pt-3 border-t border-dashed border-slate-200 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleAddSeats(ev.id)}
                              className="flex-1 rounded-md bg-emerald-50 text-emerald-700 py-1 text-xs font-semibold hover:bg-emerald-100"
                            >
                              + Seats
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(ev)}
                              className="flex-1 rounded-md bg-amber-50 text-amber-700 py-1 text-xs font-semibold hover:bg-amber-100"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteEvent(ev.id)}
                              className="flex-1 rounded-md bg-rose-50 text-rose-700 py-1 text-xs font-semibold hover:bg-rose-100"
                            >
                              Delete
                            </button>
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "bookings" && canBook && (
          <div>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">My Bookings</h1>
            <p className="text-sm text-slate-500 mb-6">
              View confirmed tickets or cancel prior to event start
            </p>

            {loading ? (
              <p className="text-sm text-slate-500">Loading bookings...</p>
            ) : bookings.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-slate-500">
                You have not booked any tickets yet.
              </div>
            ) : (
              <div className="space-y-4">
                {bookings.map((bk) => {
                  const eventStarted = bk.event?.date_time
                    ? new Date(bk.event.date_time) <= new Date()
                    : false;
                  const canCancel = bk.status === "confirmed" && !eventStarted;

                  return (
                    <div
                      key={bk.id}
                      className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-bold text-slate-900">
                            {bk.event?.name || `Event #${bk.event_id}`}
                          </h2>
                          <span
                            className={`text-xs font-semibold uppercase px-2 py-0.5 rounded-full ${
                              bk.status === "confirmed"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {bk.status}
                          </span>
                        </div>
                        <p className="text-sm text-slate-600 mt-1">
                          {bk.event?.venue} • {bk.tickets} ticket(s) • Total: ₹{bk.total_price}
                        </p>
                      </div>

                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(bk.id)}
                          className="rounded-lg border border-rose-200 bg-rose-50 text-rose-700 px-4 py-1.5 text-sm font-semibold hover:bg-rose-100 transition"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "admin" && isAdmin && (
          <section>
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">
                Administration
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
                People & access
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Review organizer requests and manage account access.
              </p>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">Loading accounts...</p>
            ) : adminUsers.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No accounts found.
              </div>
            ) : (
              <div className="space-y-3">
                {adminUsers.map((account) => {
                  const isCurrentAdmin = String(account.id) === decoded?.sub;
                  const isLastActiveAdmin =
                    account.role === "admin" &&
                    !account.is_blocked &&
                    activeAdminCount <= 1;
                  const cannotBlock = isCurrentAdmin || isLastActiveAdmin;
                  const accountRole =
                    account.role === "admin"
                      ? "Admin"
                      : account.role === "organizer"
                        ? "Organizer"
                        : "Attendee";

                  return (
                    <article
                      key={account.id}
                      className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold text-slate-950">{account.name}</h2>
                          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                            {accountRole}
                          </span>
                          {account.organizer_status === "pending" && (
                            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                              Organizer request
                            </span>
                          )}
                          {account.is_blocked && (
                            <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                              Blocked
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-sm text-slate-500">{account.email}</p>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {account.organizer_status === "pending" && (
                          <>
                            <button
                              type="button"
                              disabled={account.is_blocked}
                              onClick={() =>
                                handleAdminUserAction(account.id, "approve-organizer")
                              }
                              className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Approve organizer
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleAdminUserAction(account.id, "reject-organizer")
                              }
                              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={!account.is_blocked && cannotBlock}
                          title={
                            isCurrentAdmin
                              ? "You cannot block your own account"
                              : isLastActiveAdmin
                                ? "The last active admin cannot be blocked"
                                : undefined
                          }
                          onClick={() =>
                            handleAdminUserAction(
                              account.id,
                              account.is_blocked ? "unblock" : "block",
                            )
                          }
                          className={`rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                            account.is_blocked
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                          }`}
                        >
                          {account.is_blocked ? "Unblock" : "Block"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {showEventModal && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">
              {editingEventId ? "Update Event" : "Create New Event"}
            </h2>
            <form onSubmit={handleSaveEvent} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Event Code (e.g., CON-101)"
                value={eventForm.event_code}
                onChange={(e) => setEventForm({ ...eventForm, event_code: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Event Name"
                value={eventForm.name}
                onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Venue"
                value={eventForm.venue}
                onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={eventForm.category}
                onChange={(e) => setEventForm({ ...eventForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="concert">Concert</option>
                <option value="conference">Conference</option>
                <option value="sports">Sports</option>
                <option value="theatre">Theatre</option>
                <option value="comedy">Comedy</option>
              </select>
              <input
                type="datetime-local"
                required
                value={eventForm.date_time}
                onChange={(e) => setEventForm({ ...eventForm, date_time: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="Ticket Price"
                  value={eventForm.ticket_price}
                  onChange={(e) => setEventForm({ ...eventForm, ticket_price: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="Seats Available"
                  value={eventForm.seats_available}
                  onChange={(e) =>
                    setEventForm({ ...eventForm, seats_available: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Save Event
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
