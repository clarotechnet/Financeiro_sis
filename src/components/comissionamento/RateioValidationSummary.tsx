import { AlertCircle } from 'lucide-react';
import type { validarRateios } from '@/lib/validacaoRateios';

interface Props {
  validacao: ReturnType<typeof validarRateios>;
}

export const RateioValidationSummary = ({ validacao }: Props) => (
  <div
    role="status"
    aria-live="polite"
    className={validacao.valido
      ? 'sr-only'
      : 'min-w-0 space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm'}
  >
    {validacao.valido ? 'Todos os rateios estão válidos.' : (
      <>
        <p className="flex items-center gap-2 font-semibold text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          Pendências nos rateios
        </p>
        <ul className="space-y-1.5 break-words text-foreground">
          {validacao.pendencias.map(({ numero, mensagens }) => (
            <li key={numero}>
              <strong>Rateio {numero}:</strong> {mensagens.join('; ')}.
            </li>
          ))}
          {validacao.errosGerais.map(mensagem => (
            <li key={mensagem} className="text-destructive">{mensagem}</li>
          ))}
        </ul>
      </>
    )}
  </div>
);
