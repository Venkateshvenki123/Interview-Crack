import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { PrivateNotesApp } from './components/PrivateNotesApp';
import './index.css';

const isNotesWindow = window.location.hash === '#notes';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isNotesWindow ? <PrivateNotesApp /> : <App />}</React.StrictMode>
);
