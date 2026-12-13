import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { forgetStoredAadhaar } from './pendingValues';
import './styles.css';

/* An Aadhaar number an earlier portal version kept in this browser (unsaved form values) is removed. */
forgetStoredAadhaar();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
