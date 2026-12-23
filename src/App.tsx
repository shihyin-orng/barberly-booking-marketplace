import { Route, Routes } from "react-router-dom";

import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { BarbersPage } from "@/pages/BarbersPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

// v1 routes: only /, /login and /barbers. /barbers guards itself (redirects to /login when signed out).
export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/barbers" element={<BarbersPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
