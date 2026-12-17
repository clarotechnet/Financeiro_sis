import React, { useId, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { OpcaoSelect } from '@/types/comissionamento';

interface SearchableSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: OpcaoSelect[];
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  label,
  value,
  onChange,
  options,
  required = true,
  disabled = false,
  placeholder = 'Selecione...',
}) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selectedOption = options.find(option => option.id === value);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch('');
  };

  const select = (id: string) => {
    onChange(id);
    changeOpen(false);
  };

  const filteredOptions = options.filter(option =>
    option.nome.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id} className="text-sm font-medium">{label} {required && '*'}</Label>
      <Popover modal open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <button
            id={id}
            type="button"
            disabled={disabled}
            className={`w-full bg-card border rounded-lg px-3 py-2 text-left text-sm text-foreground flex items-center justify-between gap-2 disabled:cursor-not-allowed disabled:opacity-60 ${open ? 'border-primary' : 'border-border'}`}
          >
            <span className={selectedOption ? 'truncate' : 'text-muted-foreground truncate'}>
              {selectedOption?.nome || placeholder}
            </span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          collisionPadding={8}
          aria-label={`Opções de ${label}`}
          className="z-[60] flex max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] max-w-[var(--radix-popover-content-available-width)] flex-col overflow-hidden p-0"
        >
          <div className="relative shrink-0 border-b border-border">
            <Input
              aria-label={`Buscar em ${label}`}
              className="h-9 rounded-none border-0 pr-9 focus-visible:ring-0 focus-visible:ring-offset-0"
              placeholder="Buscar..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="min-h-0 max-h-56 overflow-y-auto overscroll-contain py-1">
            {selectedOption && (
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm text-muted-foreground hover:bg-accent flex items-center gap-2"
                onClick={() => select('')}
              >
                <X className="w-4 h-4" />
                Limpar seleção
              </button>
            )}

            {filteredOptions.map(option => (
              <button
                key={option.id}
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-accent flex items-center gap-2"
                onClick={() => select(option.id)}
              >
                <span className={`h-4 w-4 shrink-0 rounded border border-border ${value === option.id ? 'bg-primary border-primary' : ''}`} aria-hidden="true" />
                <span className="min-w-0 break-words">{option.nome}</span>
              </button>
            ))}

            {filteredOptions.length === 0 && (
              <div className="px-3 py-2 text-sm text-muted-foreground">Nenhum resultado</div>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
};
