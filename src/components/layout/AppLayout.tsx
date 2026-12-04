import React from 'react';
import { Outlet } from 'react-router-dom';
import { SidebarProvider } from '@/components/ui/sidebar';
import AppSidebar from './AppSidebar';
import AppHeader from './AppHeader';

export const AppLayout: React.FC = () => (
    <SidebarProvider>
        <div className="min-h-svh flex w-full min-w-0 bg-background">
            <AppSidebar />
            <div className="app-workspace flex min-w-0 max-w-full flex-1 flex-col overflow-x-clip">
                <AppHeader />
                <main className="app-main relative isolate min-w-0 max-w-full flex-1 overflow-x-clip">
                    <div className="app-brand-layer" aria-hidden="true">
                        <div className="app-brand-backdrop">
                            <div className="app-brand-orbits">
                                <span className="app-brand-orbit app-brand-orbit-outer" />
                                <span className="app-brand-orbit app-brand-orbit-inner" />
                                <div className="app-brand-orbit app-brand-orbit-logo">
                                    <img src={`${import.meta.env.BASE_URL}assets/brands/technet-rings.svg`} alt="" width={72} height={72} />
                                </div>
                            </div>
                        </div>
                    </div>
                    <Outlet />
                </main>
            </div>
        </div>
    </SidebarProvider>
);

export default AppLayout;
