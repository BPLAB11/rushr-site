import { createRoot } from 'react-dom/client';
import RenamePricing from './RenamePricing';
import './pricing.css';

// Grille des tarifs de la page RENAME (shadcn/ui + Tailwind, build séparé : « npm run build:rename »).
// Le HTML de secours de #renamePricing (référencement, sans JavaScript) est remplacé au chargement.
const el = document.getElementById('renamePricing');
if (el) createRoot(el).render(<RenamePricing data={el.dataset} />);
