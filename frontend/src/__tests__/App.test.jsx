import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import App from "../App";

function createFakeJwt(payload) {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.signature`;
}

describe("Event Ticket Booking SPA", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders Login and Register forms when logged out and logs in successfully", async () => {
    const user = userEvent.setup();
    const userToken = createFakeJwt({ sub: "1", role: "user", email: "user@test.com" });

    global.fetch = vi.fn((url) => {
      if (url.endsWith("/api/auth/login")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ access_token: userToken, token_type: "bearer" }),
        });
      }
      if (url.endsWith("/api/events")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [],
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();

    // Toggle to Register and back to Login
    await user.click(screen.getByRole("button", { name: /create an account/i }));
    expect(screen.getByRole("heading", { name: /create account/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /already have an account/i }));
    await user.type(screen.getByLabelText(/email/i), "user@test.com");
    await user.type(screen.getByLabelText(/password/i), "Password123");
    await user.click(screen.getByRole("button", { name: /login/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /upcoming events/i })).toBeInTheDocument();
    });
  });

  it("disables Book button for sold-out and already-started events, and books tickets for valid events", async () => {
    const user = userEvent.setup();
    const userToken = createFakeJwt({ sub: "1", role: "user" });
    localStorage.setItem("token", userToken);

    const futureDate = new Date(Date.now() + 86400000 * 3).toISOString();
    const pastDate = new Date(Date.now() - 86400000).toISOString();

    const events = [
      {
        id: 1,
        event_code: "CON-01",
        name: "Jaipur Indie Fest",
        venue: "Birla Auditorium",
        category: "concert",
        date_time: futureDate,
        ticket_price: 500,
        seats_available: 10,
      },
      {
        id: 2,
        event_code: "SOLD-02",
        name: "Sold Out Comedy",
        venue: "City Hall",
        category: "comedy",
        date_time: futureDate,
        ticket_price: 300,
        seats_available: 0,
      },
      {
        id: 3,
        event_code: "PAST-03",
        name: "Started Workshop",
        venue: "Tech Park",
        category: "conference",
        date_time: pastDate,
        ticket_price: 200,
        seats_available: 15,
      },
    ];

    global.fetch = vi.fn((url, options) => {
      if (url.endsWith("/api/events")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => events });
      }
      if (url.endsWith("/api/events/1/book") && options?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 201,
          json: async () => ({ id: 99, event_id: 1, tickets: 2, total_price: 1000, status: "confirmed" }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Jaipur Indie Fest")).toBeInTheDocument();
    });

    const bookButtons = screen.getAllByRole("button", { name: /^book$/i });
    expect(bookButtons[0]).not.toBeDisabled(); // Available & future
    expect(bookButtons[1]).toBeDisabled();     // Sold out (0 seats)
    expect(bookButtons[2]).toBeDisabled();     // Already started

    // Book 2 tickets for Jaipur Indie Fest
    const qtyInputs = screen.getAllByLabelText(/tickets/i);
    await user.clear(qtyInputs[0]);
    await user.type(qtyInputs[0], "2");
    await user.click(bookButtons[0]);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/events/1/book",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ tickets: 2 }),
        })
      );
    });
  });

  it("displays My Bookings and allows cancelling an active upcoming booking", async () => {
    const user = userEvent.setup();
    const userToken = createFakeJwt({ sub: "1", role: "user" });
    localStorage.setItem("token", userToken);

    const futureDate = new Date(Date.now() + 86400000 * 4).toISOString();

    global.fetch = vi.fn((url, options) => {
      if (url.endsWith("/api/events")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      if (url.endsWith("/api/bookings/me")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 55,
              tickets: 2,
              total_price: 1000,
              status: "confirmed",
              event: { name: "Jaipur Indie Fest", venue: "Birla Auditorium", date_time: futureDate },
            },
            {
              id: 56,
              tickets: 1,
              total_price: 400,
              status: "cancelled",
              event: { name: "Old Show", venue: "JECC", date_time: futureDate },
            },
          ],
        });
      }
      if (url.endsWith("/api/bookings/55/cancel") && options?.method === "POST") {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ id: 55, status: "cancelled" }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);

    await user.click(screen.getByRole("button", { name: /my bookings/i }));

    await waitFor(() => {
      expect(screen.getByText("Jaipur Indie Fest")).toBeInTheDocument();
    });

    const cancelButtons = screen.getAllByRole("button", { name: /^cancel$/i });
    expect(cancelButtons).toHaveLength(1);

    await user.click(cancelButtons[0]);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/bookings/55/cancel",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("shows Admin event management controls only for admin role", async () => {
    const adminToken = createFakeJwt({ sub: "2", role: "admin" });
    localStorage.setItem("token", adminToken);

    const futureDate = new Date(Date.now() + 86400000 * 5).toISOString();

    global.fetch = vi.fn((url) => {
      if (url.endsWith("/api/events")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 10,
              event_code: "ADM-10",
              name: "AI Summit",
              venue: "JECC",
              category: "conference",
              date_time: futureDate,
              ticket_price: 900,
              seats_available: 40,
            },
          ],
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /\+ create event/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /\+ seats/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
    });
  });
});
