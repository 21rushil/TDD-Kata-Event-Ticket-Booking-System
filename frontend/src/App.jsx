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

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const decoded = decodeToken(token);
  const isAdmin = decoded?.role === "admin";

  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "user",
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

  useEffect(() => {
    if (!token) return;
    if (activeTab === "events") {
      loadEvents();
    } else if (activeTab === "bookings") {
      loadBookings();
    }
  }, [token, activeTab]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    try {
      if (authMode === "register") {
        await apiFetch("/api/auth/register", {
          method: "POST",
          body: JSON.stringify(authForm),
        });
        showMessage("success", "Account created! Please sign in.");
        setAuthMode("login");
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-8">
          <div className="mb-6 text-center">
            <span className="inline-block px-3 py-1 text-xs font-semibold tracking-wider uppercase bg-indigo-50 text-indigo-600 rounded-full">
              EventPass
            </span>
            <h1 className="mt-3 text-2xl font-bold text-slate-900">
              {authMode === "login" ? "Sign In" : "Create Account"}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {authMode === "login"
                ? "Access upcoming events and manage your tickets"
                : "Register to book concerts, conferences, and shows"}
            </p>
          </div>

          {banner.text && (
            <div
              className={`mb-4 p-3 rounded-lg text-sm ${
                banner.type === "error"
                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
              }`}
            >
              {banner.text}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {authMode === "register" && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={authForm.name}
                  onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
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
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {authMode === "register" && (
              <div>
                <label htmlFor="auth-role" className="block text-sm font-medium text-slate-700">
                  Account Role
                </label>
                <select
                  id="auth-role"
                  value={authForm.role}
                  onChange={(e) => setAuthForm({ ...authForm, role: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="user">User (Attendee)</option>
                  <option value="admin">Admin (Organizer)</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
            >
              {authMode === "login" ? "Login" : "Register"}
            </button>
          </form>

          <div className="mt-5 text-center">
            {authMode === "login" ? (
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className="text-sm font-medium text-indigo-600 hover:underline"
              >
                Create an account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthMode("login")}
                className="text-sm font-medium text-indigo-600 hover:underline"
              >
                Already have an account? Sign in
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-6">
            <span className="text-lg font-bold text-indigo-600 tracking-tight">EventPass</span>
            <nav className="flex gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("events")}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "events"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                Events
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("bookings")}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                  activeTab === "bookings"
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                My Bookings
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 uppercase">
              {decoded?.role || "user"}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="text-sm font-medium text-slate-600 hover:text-rose-600 transition"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8">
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
            <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Upcoming Events</h1>
                <p className="text-sm text-slate-500">
                  Browse, filter, and reserve seats in real time
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition"
                >
                  + Create Event
                </button>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadEvents();
              }}
              className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3"
            >
              <input
                type="text"
                placeholder="Event name..."
                aria-label="Search name"
                value={filters.name}
                onChange={(e) => setFilters({ ...filters, name: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Venue..."
                aria-label="Search venue"
                value={filters.venue}
                onChange={(e) => setFilters({ ...filters, venue: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                aria-label="Filter category"
                value={filters.category}
                onChange={(e) => setFilters({ ...filters, category: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">All Categories</option>
                <option value="concert">Concert</option>
                <option value="conference">Conference</option>
                <option value="sports">Sports</option>
                <option value="theatre">Theatre</option>
                <option value="comedy">Comedy</option>
              </select>
              <input
                type="number"
                placeholder="Max price"
                aria-label="Max price"
                value={filters.max_price}
                onChange={(e) => setFilters({ ...filters, max_price: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium hover:bg-slate-800"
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
                className="rounded-lg border border-slate-300 text-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100"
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
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map((ev) => {
                  const hasStarted = new Date(ev.date_time) <= new Date();
                  const isSoldOut = ev.seats_available <= 0;
                  const isDisabled = hasStarted || isSoldOut;

                  return (
                    <div
                      key={ev.id}
                      className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-xs font-semibold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                            {ev.category}
                          </span>
                          <span className="text-xs font-mono text-slate-400">{ev.event_code}</span>
                        </div>

                        <h2 className="text-lg font-bold text-slate-900">{ev.name}</h2>
                        <p className="text-sm text-slate-600 mt-1">{ev.venue}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {new Date(ev.date_time).toLocaleString()}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                          <span className="text-lg font-bold text-slate-900">
                            ₹{ev.ticket_price}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2 py-1 rounded ${
                              isSoldOut
                                ? "bg-rose-50 text-rose-600"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                          >
                            {isSoldOut ? "Sold Out" : `${ev.seats_available} seats left`}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-slate-100">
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

                        {isAdmin && (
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === "bookings" && (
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
