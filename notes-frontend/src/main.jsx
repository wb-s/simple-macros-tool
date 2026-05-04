import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { AuthProvider } from './auth/AuthContext.jsx';
import PublicView from './public/PublicView.jsx';
import "./utils/analytics.js";

const shareMatch = window.location.pathname.match(/^\/share\/([^/]+)$/);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {shareMatch ? (
      <PublicView shareToken={shareMatch[1]} />
    ) : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </StrictMode>
);
