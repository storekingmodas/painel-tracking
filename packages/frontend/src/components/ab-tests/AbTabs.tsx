import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';

/**
 * As duas formas de teste A/B na mesma aba do menu: o de checkout
 * (Hotmart × Kiwify, o que já existia) e o de página (variantes da página de
 * vendas, sorteadas pelo código de rastreio).
 */
export function AbTabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    cn(
      'rounded-full px-4 py-1.5 text-sm transition-colors',
      isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
    );
  return (
    <div className="inline-flex gap-1 rounded-full border border-foreground/10 p-1">
      <NavLink to="/ab-test" end className={tab}>
        Checkout
      </NavLink>
      <NavLink to="/ab-test/pagina" className={tab}>
        Página
      </NavLink>
    </div>
  );
}
