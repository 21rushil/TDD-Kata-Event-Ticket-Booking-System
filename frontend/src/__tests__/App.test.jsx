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
    const userToken = createFakeJwt({
      sub: "1",
      role: "user",
      email: "user@test.com",
      name: "Taylor Reed",
    });

    globalThis.fetch = vi.fn((url) => {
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
    expect(screen.getByRole("heading", { name: /create your account/i })).toBeInTheDocument();
    expect(screen.getByLabelText("Account type")).toHaveValue("attendee");

    await user.click(screen.getByRole("button", { name: /^sign in$/i }));
    await user.type(screen.getByLabelText(/email/i), "user@test.com");
    await user.type(screen.getByLabelText(/password/i), "Password123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /upcoming events/i })).toBeInTheDocument();
    });
    expect(screen.getByText("Taylor Reed")).toBeInTheDocument();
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

    globalThis.fetch = vi.fn((url, options) => {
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
    expect(screen.getByLabelText("Start date")).toBeInTheDocument();
    expect(screen.getByLabelText("End date")).toBeInTheDocument();
    expect(screen.getByLabelText("Min price")).toBeInTheDocument();
    expect(screen.getByLabelText("Max price")).toBeInTheDocument();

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
      expect(globalThis.fetch).toHaveBeenCalledWith(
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

    globalThis.fetch = vi.fn((url, options) => {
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
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/bookings/55/cancel",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("shows event management controls for organizer role", async () => {
    const organizerToken = createFakeJwt({
      sub: "2",
      role: "organizer",
      name: "Morgan Lee",
    });
    localStorage.setItem("token", organizerToken);

    const futureDate = new Date(Date.now() + 86400000 * 5).toISOString();

    globalThis.fetch = vi.fn((url) => {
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
    expect(screen.getByText("Morgan Lee")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /my bookings/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^book$/i })).not.toBeInTheDocument();
  });

  it("shows pending admin approval for an organizer applicant", async () => {
    const pendingToken = createFakeJwt({
      sub: "3",
      role: "user",
      name: "Jordan Applicant",
      organizer_status: "pending",
    });
    localStorage.setItem("token", pendingToken);

    globalThis.fetch = vi.fn((url) => {
      if (url.endsWith("/api/events")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Waiting for admin approval",
    );
    expect(screen.getByText(/organizer access request is pending/i)).toBeInTheDocument();
  });

  it("submits organizer signup as an approval request, not a privileged role", async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, status: 201, json: async () => ({}) }),
    );

    render(<App />);
    await user.click(screen.getByRole("button", { name: /create an account/i }));
    await user.type(screen.getByLabelText(/full name/i), "Jordan Organizer");
    await user.type(screen.getByLabelText(/email address/i), "jordan@example.com");
    await user.type(screen.getByLabelText(/password/i), "StrongPassword123");
    await user.selectOptions(screen.getByLabelText("Account type"), "organizer");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/auth/register",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            name: "Jordan Organizer",
            email: "jordan@example.com",
            password: "StrongPassword123",
            request_organizer: true,
          }),
        }),
      );
    });
    expect(
      await screen.findByText(/organizer access is pending/i),
    ).toBeInTheDocument();
  });

  it("gives admins attendee booking and organizer controls plus account management", async () => {
    const user = userEvent.setup();
    const adminToken = createFakeJwt({
      sub: "1",
      role: "admin",
      name: "Alex Admin",
    });
    localStorage.setItem("token", adminToken);
    const futureDate = new Date(Date.now() + 86400000 * 3).toISOString();
    const accounts = [
      {
        id: 1,
        name: "Alex Admin",
        email: "alex@example.com",
        role: "admin",
        organizer_status: "approved",
        is_blocked: false,
      },
      {
        id: 2,
        name: "Jordan Organizer",
        email: "jordan@example.com",
        role: "user",
        organizer_status: "pending",
        is_blocked: false,
      },
    ];

    globalThis.fetch = vi.fn((url, options) => {
      if (url.endsWith("/api/events")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            {
              id: 10,
              event_code: "ADMIN-10",
              name: "Admin Event",
              venue: "JECC",
              category: "concert",
              date_time: futureDate,
              ticket_price: 500,
              seats_available: 10,
            },
          ],
        });
      }
      if (String(url).includes("/api/admin/users/") && options?.method === "POST") {
        if (String(url).endsWith("/approve-organizer")) {
          accounts[1].role = "organizer";
          accounts[1].organizer_status = "approved";
        } else if (String(url).endsWith("/block")) {
          accounts[1].is_blocked = true;
        } else if (String(url).endsWith("/unblock")) {
          accounts[1].is_blocked = false;
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => accounts[1],
        });
      }
      if (url.endsWith("/api/admin/users")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => accounts });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^book$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /\+ create event/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /my bookings/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Admin" }));
    expect(await screen.findByRole("heading", { name: /people & access/i })).toBeInTheDocument();
    expect(screen.getByText("jordan@example.com")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /approve organizer/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /approve organizer/i }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/admin/users/2/approve-organizer",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(screen.getAllByRole("button", { name: "Block" })[0]).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "Block" })[1]).toBeEnabled();
    await user.click(screen.getAllByRole("button", { name: "Block" })[1]);
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/admin/users/2/block",
        expect.objectContaining({ method: "POST" }),
      );
    });
    await user.click(await screen.findByRole("button", { name: "Unblock" }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/api/admin/users/2/unblock",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });
});
