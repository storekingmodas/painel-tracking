import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard,
  Megaphone,
  ShoppingCart,
  Link2,
  DollarSign,
  Settings,
  Shield,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Zap,
  Users,
  Package,
  FlaskConical,
  Radar,
  Gauge,
  Route as RouteIcon,
  Flame,
} from 'lucide-react';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { WorkspaceSwitcher } from '@/components/WorkspaceSwitcher';

/**
 * Menu em três grupos: o que se olha todo dia, o rastreio, e a configuração.
 * Com 12 itens numa lista só, o fim (Configurações, Sair) saía da tela.
 */
const navGroups = [
  {
    title: 'Análise',
    items: [
      { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/campaigns', icon: Megaphone, label: 'Campanhas' },
      { to: '/sales', icon: ShoppingCart, label: 'Vendas' },
      { to: '/financial', icon: DollarSign, label: 'Financeiro' },
    ],
  },
  {
    title: 'Rastreio',
    items: [
      { to: '/tracking', icon: Users, label: 'Eventos' },
      { to: '/journey', icon: RouteIcon, label: 'Jornada do cliente' },
      { to: '/heatmap', icon: Flame, label: 'Mapa de calor' },
      { to: '/pixels', icon: Radar, label: 'Pixels e páginas' },
      { to: '/ab-test', icon: FlaskConical, label: 'Teste A/B' },
    ],
  },
  {
    title: 'Configuração',
    items: [
      { to: '/integrations', icon: Link2, label: 'Integrações' },
      { to: '/products', icon: Package, label: 'Produtos' },
      { to: '/rules', icon: Zap, label: 'Regras' },
      { to: '/usage', icon: Gauge, label: 'Uso e limites' },
      { to: '/settings', icon: Settings, label: 'Configurações' },
    ],
  },
];

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-all duration-200',
    isActive
      ? 'bg-foreground/8 text-foreground font-medium'
      : 'text-muted-foreground/80 hover:text-foreground hover:bg-foreground/5'
  );

export function Sidebar({ onNavClick, onCollapsedChange }: { onNavClick?: () => void; onCollapsedChange?: (collapsed: boolean) => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const { user, logout } = useAuth();
  const location = useLocation();

  const toggleCollapsed = (val: boolean) => {
    setCollapsed(val);
    onCollapsedChange?.(val);
  };

  return (
    <aside
      className={cn(
        'h-full glass-sidebar transition-all duration-300',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      <div className="flex h-full flex-col">
        {/* Logo */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-foreground/5 px-4">
          {!collapsed && (
            <Logo />
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => toggleCollapsed(!collapsed)}
            className="text-muted-foreground/70 hover:text-foreground hover:bg-foreground/5"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {/* Área ativa: trocar, criar, renomear. O componente existia sem estar
            em tela nenhuma, e sem ele não havia como sair da primeira área. */}
        <div className="shrink-0 border-b border-foreground/5 py-1">
          <WorkspaceSwitcher collapsed={collapsed} />
        </div>


        {/* Navigation: rola sozinha quando a tela é baixa */}
        <nav className="min-h-0 flex-1 overflow-y-auto p-3 pt-3">
          {navGroups.map((group) => (
            <div key={group.title} className="mb-3">
              {collapsed ? (
                <div className="mx-3 mb-1.5 border-t border-foreground/5" />
              ) : (
                <p className="mb-1 px-3 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/50">
                  {group.title}
                </p>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => (
                  <NavLink key={item.to} to={item.to} onClick={onNavClick} className={linkClass} title={collapsed ? item.label : undefined}>
                    <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
                    {!collapsed && <span>{item.label}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}

          {/* Admin Link */}
          {user?.role === 'admin' && (
            <NavLink to="/admin" onClick={onNavClick} className={linkClass}>
              <Shield className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
              {!collapsed && <span>Admin</span>}
            </NavLink>
          )}
        </nav>

        {/* E-mail, tema e Sair numa faixa só, para sobrar altura ao menu */}
        <div className="border-t border-foreground/5 px-3 py-2">
          {!collapsed && user && (
            <p className="mb-1 truncate px-3 text-[11px] text-muted-foreground/70" title={user.email}>
              {user.email}
            </p>
          )}
          <div className={cn('flex items-center gap-1', collapsed ? 'flex-col' : 'justify-between')}>
            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className={cn(
                'gap-2 text-muted-foreground/80 hover:text-foreground hover:bg-foreground/5 rounded-lg',
                collapsed ? 'w-full justify-center px-0' : 'justify-start'
              )}
            >
              <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
              {!collapsed && <span className="text-sm">Sair</span>}
            </Button>
            <ThemeToggle collapsed={collapsed} />
          </div>
        </div>
      </div>
    </aside>
  );
}
