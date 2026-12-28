import React from 'react';
import { BrowserRouter, HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import BusinessShell from './components/BusinessShell';
import Home from './pages/Home';
import BookingPage from './pages/user/BookingPage';
import SuccessPage from './pages/user/SuccessPage';
import MyBookingsPage from './pages/user/MyBookingsPage';
import AdminLogin from './pages/admin/AdminLogin';
import AdminDashboard from './pages/admin/AdminDashboard';
import ResetPasswordForm from './pages/admin/AdminResetPassword';
import AboutProject from './pages/AboutProject';
import TourHome from './pages/tours/TourHome';
import TourBookingPage from './pages/tours/TourBookingPage';
import { isTours } from './services/categories';
import Welcome from './pages/Welcome';
import ConectarIA from './pages/ConectarIA';
import NotFound, { BusinessNotFound } from './pages/NotFound';
import { LanguageProvider } from './services/LanguageContext';
import { useBusiness } from './services/BusinessContext';
import { DEFAULT_BUSINESS_SLUG, USE_HASH_ROUTER } from './constants';

// .../<negocio>/admin entra directo al panel
const AdminRedirect: React.FC = () => {
  const { path } = useBusiness();
  return <Navigate to={path('/admin/dashboard')} replace />;
};

// Nueva contraseña desde el enlace del correo, dentro del negocio (con su nombre y de ahí al panel)
const BusinessResetPassword: React.FC = () => {
  const { business, path } = useBusiness();
  return <ResetPasswordForm business={business} loginPath={path('/admin/login')} panelPath={path('/admin/dashboard')} />;
};

// Reservar, el ticket y "Mis reservas" solo existen con el plan Completa; en la Básica se regresa al inicio
const AgendaOnly: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { hasAgenda, path } = useBusiness();
  return hasAgenda ? children : <Navigate to={path('/')} replace />;
};

// Los negocios de tours (con agenda) tienen su propia portada y su propia forma de reservar (por salidas y boletos)
const HomeSwitch: React.FC = () => {
  const { business, hasAgenda } = useBusiness();
  return hasAgenda && isTours(business.category) ? <TourHome /> : <Home />;
};
const BookingSwitch: React.FC = () => {
  const { business } = useBusiness();
  return isTours(business.category) ? <TourBookingPage /> : <BookingPage />;
};

// Con dirección limpia (dominio propio) o con # (GitHub Pages), según VITE_ROUTER.
// useTransitions={false}: react-router 7 cambia de pantalla como transición de React, y al reservar el botón
// se puede desbloquear un instante antes de que salga el ticket (un segundo toque guardaría otra cita).
const AppRouter: React.FC<{ children: React.ReactNode }> = ({ children }) =>
  USE_HASH_ROUTER ? (
    <HashRouter useTransitions={false}>{children}</HashRouter>
  ) : (
    <BrowserRouter useTransitions={false} basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>{children}</BrowserRouter>
  );

const App: React.FC = () => {
  return (
    <LanguageProvider>
      <AppRouter>
        <Routes>
          <Route
            path="/"
            element={DEFAULT_BUSINESS_SLUG ? <Navigate to={`/${DEFAULT_BUSINESS_SLUG}`} replace /> : <Welcome />}
          />
          {/* Autorizar a la IA de una dueña (#39). Es una dirección fija: ningún negocio puede llamarse así */}
          <Route path="/conectar-ia" element={<ConectarIA />} />
          {/* Cada negocio vive en su propia dirección: .../<nombre-del-negocio> */}
          <Route path="/:slug" element={<BusinessShell />}>
            <Route index element={<HomeSwitch />} />
            <Route path="booking" element={<AgendaOnly><BookingSwitch /></AgendaOnly>} />
            <Route path="success" element={<AgendaOnly><SuccessPage /></AgendaOnly>} />
            <Route path="mis-reservas" element={<AgendaOnly><MyBookingsPage /></AgendaOnly>} />
            <Route path="about" element={<AboutProject />} />
            <Route path="admin/login" element={<AdminLogin />} />
            <Route path="admin/dashboard" element={<AdminDashboard />} />
            <Route path="admin/restablecer" element={<BusinessResetPassword />} />
            <Route path="admin" element={<AdminRedirect />} />
            <Route path="*" element={<BusinessNotFound />} />
          </Route>
          <Route path="/restablecer" element={<ResetPasswordForm business={null} loginPath="/" panelPath="/" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AppRouter>
    </LanguageProvider>
  );
};

export default App;
