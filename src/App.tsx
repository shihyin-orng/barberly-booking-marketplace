import { Route, Routes } from "react-router-dom";

import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { BarbersPage } from "@/pages/BarbersPage";
import { BarberDetailPage } from "@/pages/BarberDetailPage";
import { MyBookingsPage } from "@/pages/MyBookingsPage";
import { BookingSuccessPage } from "@/pages/BookingSuccessPage";
import { AdminPayoutsPage } from "@/pages/AdminPayoutsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { ShopPage } from "@/pages/ShopPage";
import { ShopBookingsPage } from "@/pages/ShopBookingsPage";
import { ShopEarningsPage } from "@/pages/ShopEarningsPage";

// Routes: /, /login, /barbers + /barbers/:id (public browse + Book dialog), /bookings (my bookings),
// /shop + /shop/bookings + /shop/earnings (shop dashboard), /admin/payouts (admin only).
// Signed-in pages guard themselves (useProfile redirects to /login; role mismatches bounce to their home).
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/barbers" element={<BarbersPage />} />
      <Route path="/barbers/:id" element={<BarberDetailPage />} />
      <Route path="/bookings" element={<MyBookingsPage />} />
      <Route path="/bookings/success" element={<BookingSuccessPage />} />
      <Route path="/shop" element={<ShopPage />} />
      <Route path="/shop/bookings" element={<ShopBookingsPage />} />
      <Route path="/shop/earnings" element={<ShopEarningsPage />} />
      <Route path="/admin/payouts" element={<AdminPayoutsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
