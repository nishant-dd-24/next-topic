import '../tokens/tokens.css';
import './ui/app.css';
import './ui/own.css';
import { start } from './ui/start.tsx';

const place = document.getElementById('root');
if (place === null) throw new Error('root');
start(place).catch(() => { document.documentElement.dataset['app'] = 'failed'; });
