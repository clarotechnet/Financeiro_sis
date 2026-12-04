import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ChevronRight, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useNotifications } from '@/hooks/useNotifications';
import { useToast } from '@/hooks/use-toast';

export function HeaderNotifications() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { items, totalUnread, isLoading, isMarkingSeen, error, markAsSeen } = useNotifications();

  const goTo = (href: string) => {
    setOpen(false);
    navigate(href);
  };

  const clearUpdates = async () => {
    try {
      await markAsSeen();
    } catch (cause) {
      toast({
        title: 'Não foi possível marcar as notificações como lidas',
        description: (cause as { message?: string })?.message,
        variant: 'destructive',
      });
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" title="Notificações" aria-label="Notificações" className="relative shrink-0">
          <Bell className="h-4 w-4" />
          {totalUnread > 0 && (
            <span aria-label={`${totalUnread} notificações pendentes`} className="absolute -right-1 -top-1 h-5 min-w-5 rounded-full bg-destructive px-1 text-[10px] font-bold leading-5 text-destructive-foreground">
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} collisionPadding={12} aria-labelledby="header-notifications-title" className="w-96 max-w-[calc(100vw-1.5rem)] rounded-lg p-0">
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <h2 id="header-notifications-title" className="text-sm font-semibold">Notificações</h2>
            <p className="text-xs text-muted-foreground" aria-live="polite">{totalUnread} aviso(s)</p>
          </div>
          <Button variant="ghost" size="icon" title="Fechar notificações" aria-label="Fechar notificações" onClick={() => setOpen(false)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-[min(24rem,48svh)] overflow-y-auto">
          {error && <p role="alert" className="px-4 py-2 text-xs text-destructive">{error}</p>}
          {items.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              {isLoading ? 'Carregando notificações...' : 'Nenhuma notificação nova.'}
            </p>
          ) : (
            <ul className="divide-y">
              {items.map(item => (
                <li key={item.id}>
                  <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60" onClick={() => goTo(item.href)}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1 border-t p-2">
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={clearUpdates} disabled={!items.some(item => item.since) || isMarkingSeen}>
            {isMarkingSeen ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
            Marcar como lidas
          </Button>
          <Button variant="ghost" size="sm" onClick={() => goTo('/perfil?tab=notif')}>Central de Notificações</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
