import { Route, Routes } from "react-router-dom";

import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { BarbersPage } from "@/pages/BarbersPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { ShopPage } from "@/pages/ShopPage";
import { ShopBookingsPage } from "@/pages/ShopBookingsPage";

// Routes: /, /login, /barbers (customer landing), /shop + /shop/bookings (shop dashboard).
// Signed-in pages guard themselves (useProfile redirects to /login; role mismatches bounce to their home).
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/barbers" element={<BarbersPage />} />
      <Route path="/shop" element={<ShopPage />} />
      <Route path="/shop/bookings" element={<ShopBookingsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
