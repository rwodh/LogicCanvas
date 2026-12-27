import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { AppRouter } from './ui/react-app';

const root = document.getElementById('root');
if (!root) throw new Error('Missing app root.');
createRoot(root).render(<StrictMode><BrowserRouter><AppRouter /></BrowserRouter></StrictMode>);
