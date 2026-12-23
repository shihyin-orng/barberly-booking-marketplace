import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

// No network in tests: a signed-out Supabase client.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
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

  it("redirects a signed-out visitor from /barbers to /login", async () => {
    renderAt("/barbers");
    await waitFor(() => expect(screen.getByRole("tab", { name: "Sign In" })).toBeInTheDocument());
  });

  it("shows the 404 page for unknown paths", () => {
    renderAt("/dashboard");
    expect(screen.getByText("Page not found")).toBeInTheDocument();
  });
});
