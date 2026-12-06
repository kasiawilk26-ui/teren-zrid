import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { blockPageZoom } from './lib/noPageZoom.js';

blockPageZoom();

createRoot(document.getElementById('root')).render(<App />);
