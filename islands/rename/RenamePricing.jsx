import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import useLang from '@/useLang';

// Grille des tarifs RENAME (shadcn/ui). Remplace le HTML de secours posé dans #renamePricing.
// - Mensuel est l'offre mise en avant ; l'offre À vie n'existe plus (les anciens liens ?plan=lifetime mènent à Mensuel).
// - Les boutons d'achat ne sont actifs que si l'offre est en vente (billing_plans.on_sale), ou avec ?preview=1.
// - Depuis l'app : ?plan=monthly|yearly entoure l'offre choisie.

const T = {
  fr: {
    soon: 'Bientôt disponible', download: 'Télécharger', recommended: 'Recommandé',
    soonNote: 'Les offres Premium arrivent très bientôt. La version gratuite est déjà complète.',
  },
  en: {
    soon: 'Coming soon', download: 'Download', recommended: 'Recommended',
    soonNote: 'Premium plans are coming very soon. The free version is already complete.',
  },
};

const PLANS = [
  {
    key: 'free', name: { fr: 'Gratuit', en: 'Free' }, price: '0 €', per: { fr: 'pour toujours', en: 'forever' },
    features: [
      { fr: '5 fichiers par lot', en: '5 files per batch' },
      { fr: 'Toutes les actions', en: 'Every action' },
      { fr: 'Annulation du dernier renommage', en: 'Undo the last rename' },
      { fr: 'Compte The Backpack Lab gratuit', en: 'Free The Backpack Lab account', dim: true },
    ],
  },
  {
    key: 'monthly', buy: 'rename_monthly', featured: true,
    name: { fr: 'Mensuel', en: 'Monthly' }, price: '4,99 €', per: { fr: 'par mois, sans engagement', en: 'per month, cancel anytime' },
    cta: { fr: 'Choisir Mensuel', en: 'Choose Monthly' },
    features: [
      { fr: 'Fichiers illimités', en: 'Unlimited files' },
      { fr: 'Toutes les mises à jour', en: 'Every update' },
      { fr: 'Support par e-mail', en: 'Email support' },
      { fr: '1 PC', en: '1 PC' },
    ],
  },
  {
    key: 'yearly', buy: 'rename_annual',
    name: { fr: 'Annuel', en: 'Yearly' }, price: '14,99 €', per: { fr: 'par an, soit 1,25 € par mois', en: "per year, that's €1.25 a month" },
    cta: { fr: 'Choisir Annuel', en: 'Choose Yearly' },
    features: [
      { fr: 'Fichiers illimités', en: 'Unlimited files' },
      { fr: 'Toutes les mises à jour', en: 'Every update' },
      { fr: 'Support par e-mail', en: 'Email support' },
      { fr: '2 PC', en: '2 PCs' },
    ],
  },
];

function useOnSale(preview) {
  // null = en cours de lecture, [] = rien en vente, sinon les id des offres en vente.
  const [ids, setIds] = useState(preview ? ['rename_monthly', 'rename_annual'] : null);
  useEffect(() => {
    if (preview) return;
    const sb = window.SB;
    if (!sb) { setIds([]); return; }
    sb.from('billing_plans').select('id').eq('product', 'RENAME').eq('on_sale', true)
      .then(r => setIds(((r && r.data) || []).map(p => p.id)), () => setIds([]));
  }, [preview]);
  return ids;
}

export default function RenamePricing({ data }) {
  const lang = useLang();
  const t = T[lang];
  const q = new URLSearchParams(location.search);
  const preview = q.get('preview') === '1';
  let picked = (q.get('plan') || '').replace(/[^a-z]/g, '');
  if (picked === 'lifetime') picked = 'monthly';
  const onSale = useOnSale(preview);
  const downloadUrl = data.download || '';
  const nothingOnSale = Array.isArray(onSale) && onSale.length === 0;

  return (
    <div className="bpl-ui">
      <div className="grid gap-4 md:grid-cols-3 items-stretch">
        {PLANS.map(plan => {
          const forSale = !plan.buy || (onSale && onSale.includes(plan.buy));
          const href = plan.buy
            ? (forSale ? `account?subscribe=${plan.buy}&mode=signup` : null)
            : (downloadUrl || null);
          const label = plan.buy ? (forSale ? plan.cta[lang] : t.soon) : (downloadUrl ? t.download : t.soon);
          return (
            <Card
              key={plan.key}
              className={cn(
                'relative flex flex-col rounded-2xl text-left transition-shadow',
                plan.featured && 'border-2 border-primary bg-[linear-gradient(160deg,var(--color-card),rgba(209,2,2,.10))]',
                picked === plan.key && 'ring-[3px] ring-ring/40'
              )}
            >
              {plan.featured && (
                <Badge className="absolute -top-3 left-5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
                  {t.recommended}
                </Badge>
              )}
              <CardHeader className="p-6 pb-2">
                <CardTitle className="text-[15px] font-bold">{plan.name[lang]}</CardTitle>
                <div className="mt-2 text-4xl font-extrabold leading-none tracking-tight">{plan.price}</div>
                <CardDescription>{plan.per[lang]}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 px-6 pb-6 pt-4">
                <ul className="grid gap-2.5 text-sm">
                  {plan.features.map(f => (
                    <li key={f.fr} className={cn('flex items-start gap-2.5', f.dim ? 'text-muted-foreground' : 'text-foreground/90')}>
                      <Check className={cn('mt-0.5 size-4 shrink-0', f.dim ? 'text-muted-foreground' : 'text-primary')} />
                      {f[lang]}
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter className="px-6 pb-6">
                <a
                  href={href || undefined}
                  aria-disabled={href ? undefined : 'true'}
                  data-track={plan.buy ? 'select_plan' : 'download'}
                  data-track-label={plan.buy || 'rename_free'}
                  className={cn(
                    buttonVariants({ variant: plan.featured ? 'default' : 'outline' }),
                    'h-11 w-full rounded-lg text-sm font-semibold no-underline',
                    !href && 'pointer-events-none opacity-55'
                  )}
                >
                  {label}
                </a>
              </CardFooter>
            </Card>
          );
        })}
      </div>
      {nothingOnSale && <p className="mt-5 text-center text-sm text-primary-soft">{t.soonNote}</p>}
    </div>
  );
}
