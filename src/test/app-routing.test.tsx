import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// No network in tests: a signed-out Supabase client.
// Any query chain (from().select().eq()…) resolves to an empty result.
function emptyQuery(): unknown {
  const result = Promise.resolve({ data: [], error: null });
  return new Proxy(() => {}, {
    get: (_t, key) => (key === "then" ? result.then.bind(result) : () => emptyQuery()),
    apply: () => emptyQuery(),
  });
}
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => emptyQuery(),
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      signOut: () => Promise.resolve({ error: null }),
    },
  },
}));

import { App } from "@/App";
import { AuthProvider } from "@/components/AuthProvider";

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("App routing (Vite SPA)", () => {
  it("renders the landing page at /", () => {
    renderAt("/");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Style withConfident Hair");
    expect(screen.getByText("© 2026 Barberly")).toBeInTheDocument();
  });

  it("renders the sign-in page at /login", () => {
    renderAt("/login");
    expect(screen.getByRole("tab", { name: "Sign Up" })).toBeInTheDocument();
  });

  it("shows the public barber browse page at /barbers when signed out", async () => {
    renderAt("/barbers");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find your barber.");
    await waitFor(() => expect(screen.getByText("No barbers match your search.")).toBeInTheDocument());
  });

  it("redirects a signed-out visitor from /bookings to /login", async () => {
    renderAt("/bookings");
    await waitFor(() => expect(screen.getByRole("tab", { name: "Sign In" })).toBeInTheDocument());
  });

  it("shows the 404 page for a non-uuid barber id", () => {
    renderAt("/barbers/not-a-uuid");
    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });

  it("shows the 404 page for unknown paths", () => {
    renderAt("/dashboard");
    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });
});
