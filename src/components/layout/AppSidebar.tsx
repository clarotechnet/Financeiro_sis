import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
    Activity, DollarSign, Wallet, BarChart3, PieChart, Layers, Table as TableIcon, Coins, ChevronDown, Settings, FileBarChart, TrendingUp, Gift, Fuel, PackagePlus, Zap, ArrowLeftRight, LogOut,
} from 'lucide-react';
import {
    Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
    SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton,
    SidebarMenuSubItem, SidebarHeader, SidebarFooter, useSidebar,
} from '@/components/ui/sidebar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useAuth } from '@/contexts/useAuth';
import { canAccessFinancialReports, canAccessEmployeeMonitoring, ROLE_FINANCE_ASSISTANT, ROLE_RH } from '@/lib/profileRoles';

interface SubItem { id: string; label: string; icon: React.ComponentType<{ className?: string }>; }

const RELATORIOS_TABS: SubItem[] = [
    { id: 'charts', label: 'KPIs', icon: PieChart },
    { id: 'table', label: 'Lançamentos', icon: TableIcon },
    { id: 'valores', label: 'Valores', icon: Coins },
];

const FOLHA_TABS: SubItem[] = [
    { id: 'kpis', label: 'KPIs', icon: BarChart3 },
    { id: 'charts', label: 'Gráficos', icon: PieChart },
    { id: 'frentes', label: 'Detalhe por centro de custo', icon: Layers },
    { id: 'table', label: 'Salários', icon: TableIcon },
];

const BENEFICIOS_TABS: SubItem[] = [
    { id: 'combustivel', label: 'Combustível', icon: Fuel },
    { id: 'agregamento', label: 'Agregamento', icon: PackagePlus },
    { id: 'flash', label: 'Flash', icon: Zap },
];


export const AppSidebar: React.FC = () => {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const { isAdmin, profile, signOut } = useAuth();
    const { state, isMobile, setOpenMobile } = useSidebar();
    const collapsed = !isMobile && state === 'collapsed';

    React.useEffect(() => {
        setOpenMobile(false);
    }, [pathname, search, setOpenMobile]);

    const currentTab = new URLSearchParams(search).get('tab') || (pathname === '/folha-pagamento' ? 'kpis' : 'frentes');
    const isRh = profile?.role === ROLE_RH;
    const canAccessSettings = isAdmin || profile?.role === ROLE_RH || profile?.role === ROLE_FINANCE_ASSISTANT;
    const canViewFinancialReports = canAccessFinancialReports(profile?.role);

    const renderModule = (
        basePath: string,
        label: string,
        Icon: React.ComponentType<{ className?: string }>,
        tabs: SubItem[],
    ) => {
        const isOnRoute = pathname === basePath && tabs.some(tab => tab.id === currentTab);
        return (
            <Collapsible defaultOpen={isOnRoute} className="group/collapsible">
                <SidebarMenuItem>
                    <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                            isActive={isOnRoute}
                            className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground h-auto min-h-9 py-2"
                        >
                            <Icon className="h-4 w-4 flex-shrink-0" />
                            {!collapsed && (
                                <>
                                    <span className="flex-1 text-left text-[13px] leading-tight whitespace-normal break-words">{label}</span>
                                    <ChevronDown className="h-4 w-4 flex-shrink-0 transition-transform group-data-[state=open]/collapsible:rotate-180" />
                                </>
                            )}
                        </SidebarMenuButton>
                    </CollapsibleTrigger>
                    {!collapsed && (
                        <CollapsibleContent>
                            <SidebarMenuSub>
                                {tabs.map(t => {
                                    const active = isOnRoute && currentTab === t.id;
                                    return (
                                        <SidebarMenuSubItem key={t.id}>
                                            <SidebarMenuSubButton asChild isActive={active}>
                                                <NavLink
                                                    to={`${basePath}?tab=${t.id}`}
                                                    className={active ? 'bg-primary/15 text-primary font-semibold' : ''}
                                                >
                                                    <t.icon className="h-3.5 w-3.5" />
                                                    <span>{t.label}</span>
                                                </NavLink>
                                            </SidebarMenuSubButton>
                                        </SidebarMenuSubItem>
                                    );
                                })}
                            </SidebarMenuSub>
                        </CollapsibleContent>
                    )}
                </SidebarMenuItem>
            </Collapsible>
        );
    };

    return (
        <Sidebar collapsible="icon" onClickCapture={event => {
            if (isMobile && (event.target as HTMLElement).closest('a[href]')) {
                setOpenMobile(false);
            }
        }}>
            <SidebarHeader className="border-b border-sidebar-border">
                <div className={`flex items-center gap-3 ${collapsed ? 'justify-center py-2' : 'py-3 pl-2 pr-14 md:pr-2'}`}>
                    <div
                        className={`shrink-0 rounded-lg bg-white p-1 shadow-sm ${collapsed ? 'h-8 w-8' : 'h-10 w-10'}`}
                    >
                        <img
                            src={`${import.meta.env.BASE_URL}assets/brands/technet-rings.svg`}
                            alt={collapsed ? 'TechNET' : ''}
                            className="w-full h-full object-contain"
                        />
                    </div>
                    {!collapsed && (
                        <div>
                            <div className="text-sm font-extrabold text-sidebar-foreground leading-tight"><strong>TechNET</strong></div>
                            <div className="text-[11px] text-muted-foreground"><strong>Financeiro</strong></div>
                        </div>
                    )}
                </div>
            </SidebarHeader>

            <SidebarContent>
                <SidebarGroup>
                    {!collapsed && <SidebarGroupLabel>Módulos</SidebarGroupLabel>}
                    <SidebarGroupContent>
                        <SidebarMenu>
                            {!isRh && (
                                <>
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={pathname === '/comissionamento' && currentTab === 'frentes'}
                                            className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                                        >
                                            <NavLink to="/comissionamento?tab=frentes">
                                                <Layers className="h-4 w-4 flex-shrink-0" />
                                                {!collapsed && <span className="text-[13px]">Dashboard</span>}
                                            </NavLink>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={pathname === '/receitas'}
                                            className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                                        >
                                            <NavLink to="/receitas">
                                                <TrendingUp className="h-4 w-4 flex-shrink-0" />
                                                {!collapsed && <span className="text-[13px]">Receitas</span>}
                                            </NavLink>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                </>
                            )}
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    asChild
                                    isActive={pathname === '/comissionamento' && currentTab === 'kpis'}
                                    className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground h-auto min-h-9 py-2"
                                >
                                    <NavLink to="/comissionamento?tab=kpis">
                                        <DollarSign className="h-4 w-4 flex-shrink-0" />
                                        {!collapsed && <span className="text-[13px] leading-tight whitespace-normal break-words">Pagamentos</span>}
                                    </NavLink>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                            {!isRh && renderModule('/comissionamento', 'Relatórios de Pagamentos', FileBarChart, RELATORIOS_TABS)}
                            {canViewFinancialReports && renderModule('/beneficios', 'Benefícios', Gift, BENEFICIOS_TABS)}
                            {canViewFinancialReports && renderModule('/folha-pagamento', 'Folha de Pagamento', Wallet, FOLHA_TABS)}
                            {canViewFinancialReports && !isRh && (
                                <SidebarMenuItem>
                                    <SidebarMenuButton
                                        asChild
                                        isActive={pathname === '/dre-consolidado'}
                                        className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                                    >
                                        <NavLink to="/dre-consolidado">
                                            <FileBarChart className="h-4 w-4 flex-shrink-0" />
                                            {!collapsed && <span className="text-[13px]">DRE Consolidado</span>}
                                        </NavLink>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            )}
                            {canViewFinancialReports && !isRh && (
                                <SidebarMenuItem>
                                    <SidebarMenuButton
                                        asChild
                                        isActive={pathname === '/fluxo-caixa'}
                                        className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                                    >
                                        <NavLink to="/fluxo-caixa">
                                            <ArrowLeftRight className="h-4 w-4 flex-shrink-0" />
                                            {!collapsed && <span className="text-[13px]">Fluxo de Caixa</span>}
                                        </NavLink>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            )}
                            {canAccessEmployeeMonitoring(profile?.role) && (
                                <SidebarMenuItem>
                                    <SidebarMenuButton
                                        asChild
                                        isActive={pathname === '/monitoramento-colaboradores'}
                                        className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground h-auto min-h-9 py-2"
                                    >
                                        <NavLink to="/monitoramento-colaboradores">
                                            <Activity className="h-4 w-4 flex-shrink-0" />
                                            {!collapsed && (
                                                <span className="text-[13px] leading-tight whitespace-normal break-words">
                                                    Monitoramento
                                                </span>
                                            )}
                                        </NavLink>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            )}
                            {(isAdmin || isRh) && (
                                <SidebarMenuItem>
                                    <SidebarMenuButton asChild isActive={pathname === '/aprovacoes'}>
                                        <NavLink to="/aprovacoes"><FileBarChart className="h-4 w-4 shrink-0" />{!collapsed && <span className="text-[13px]">{isAdmin ? 'Aprovações' : 'Meus envios'}</span>}</NavLink>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            )}
                            {canAccessSettings && (
                                <SidebarMenuItem>
                                    <SidebarMenuButton
                                        asChild
                                        isActive={pathname.startsWith('/configuracoes')}
                                        className="data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                                    >
                                        <NavLink to="/configuracoes">
                                            <Settings className="h-4 w-4 flex-shrink-0" />
                                            {!collapsed && <span className="text-[13px]">Configurações</span>}
                                        </NavLink>
                                    </SidebarMenuButton>
                                </SidebarMenuItem>
                            )}
                        </SidebarMenu>
                    </SidebarGroupContent>
                </SidebarGroup>
            </SidebarContent>
            <SidebarFooter className="shrink-0 border-t border-sidebar-border bg-sidebar">
                <svg aria-hidden="true" focusable="false" width={0} height={0} className="absolute">
                    <defs>
                        <filter id="claro-wordmark-ink" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
                            <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 .118  0 0 0 0 .118  0 -1.133 0 1.133 0" />
                        </filter>
                    </defs>
                </svg>
                <div className={`flex items-center py-1.5 ${collapsed ? 'justify-center' : 'px-2'}`}>
                    <img
                        src={`${import.meta.env.BASE_URL}assets/brands/claro-wordmark.png`}
                        width={369}
                        height={139}
                        alt="Claro"
                        className={`side-brand-claro brand-asset w-auto shrink-0 object-contain ${collapsed ? 'h-3 max-w-full' : 'h-[18px] max-w-[76px]'}`}
                    />
                </div>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            tooltip="Sair do sistema"
                            aria-label="Sair do sistema"
                            className="min-h-9 border border-sidebar-border transition-colors hover:bg-destructive/10 hover:text-destructive"
                            onClick={async () => {
                                await signOut();
                                navigate('/login', { replace: true });
                            }}
                        >
                            <LogOut className="h-4 w-4 shrink-0" />
                            {!collapsed && <span>Sair do sistema</span>}
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarFooter>
        </Sidebar>
    );
};

export default AppSidebar;
