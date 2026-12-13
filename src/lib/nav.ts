import {
  BarChart3, Boxes, FileText, Printer, Receipt, Settings, ShieldCheck, ShoppingCart, Users, Wrench,
  LucideIcon,
} from 'lucide-react';
import type { Role } from './types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  grupo: 'Principal' | 'Comercial' | 'Técnico' | 'Gestão' | 'Sistema';
  atalho?: string;
}

const ALL: Role[] = ['admin', 'gerente', 'vendedor', 'tecnico'];

export const NAV: NavItem[] = [
  { to: '/pdv', label: 'Vender (PDV)', icon: ShoppingCart, roles: ['admin', 'gerente', 'vendedor'], grupo: 'Principal', atalho: 'F2' },
  { to: '/os', label: 'Ordens de serviço', icon: Wrench, roles: ALL, grupo: 'Principal', atalho: 'F3' },
  { to: '/vendas', label: 'Vendas', icon: Receipt, roles: ['admin', 'gerente', 'vendedor'], grupo: 'Comercial' },
  { to: '/clientes', label: 'Clientes & CRM', icon: Users, roles: ALL, grupo: 'Comercial' },
  { to: '/estoque', label: 'Estoque', icon: Boxes, roles: ALL, grupo: 'Comercial' },
  { to: '/garantias', label: 'Garantias', icon: ShieldCheck, roles: ALL, grupo: 'Técnico' },
  { to: '/notas-fiscais', label: 'Notas fiscais', icon: FileText, roles: ['admin', 'gerente'], grupo: 'Gestão' },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3, roles: ['admin', 'gerente'], grupo: 'Gestão' },
  { to: '/impressoras', label: 'Impressoras', icon: Printer, roles: ['admin', 'gerente'], grupo: 'Sistema' },
  { to: '/configuracoes', label: 'Configurações', icon: Settings, roles: ['admin'], grupo: 'Sistema' },
];
