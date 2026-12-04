import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/useAuth';
import { externalSupabase } from '@/integrations/supabase/externalClient';
import { useFinancialSubmission } from '@/hooks/useFinancialSubmission';
import type { FolhaFilters } from '@/hooks/useFolhaPagamento';
import {
  DECIMO_TERCEIRO_SOURCE, parseDecimoTerceiroWorkbook,
  type DecimoTerceiroImportacao, type DecimoTerceiroRegistro,
} from '@/lib/folhaDecimoTerceiro';

type CadastroFolha = {
  [Key in Exclude<keyof DecimoTerceiroImportacao, 'data' | 'valor'>]: string | null;
};

export async function previewDecimoTerceiro(file: File, date: string): Promise<DecimoTerceiroImportacao[]> {
  const linhas = parseDecimoTerceiroWorkbook(await file.arrayBuffer());
  const cadastros = new Map<string, CadastroFolha>();
  for (let i = 0; i < linhas.length; i += 100) {
    const { data, error } = await externalSupabase
      .from('vw_registros_dados_unidades')
      .select('cpf,nome,unidade_codigo,unidade_nome,setor_codigo,setor_nome')
      .in('cpf', linhas.slice(i, i + 100).map(row => row.cpf));
    if (error) throw error;
    for (const cadastro of (data || []) as CadastroFolha[]) {
      if (cadastro.cpf) cadastros.set(cadastro.cpf, cadastro);
    }
  }

  const errors: string[] = [];
  const records = linhas.flatMap(row => {
    const cadastro = cadastros.get(row.cpf);
    if (!cadastro) {
      errors.push(`Linha ${row.linha}: CPF não encontrado no Departamento Pessoal.`);
      return [];
    }
    const { nome, unidade_codigo, unidade_nome, setor_codigo, setor_nome } = cadastro;
    if (!nome?.trim() || !unidade_codigo || !unidade_nome || !setor_codigo || !setor_nome) {
      errors.push(`Linha ${row.linha}: confira o vínculo de nome, unidade e setor em Departamento Pessoal.`);
      return [];
    }
    return [{ data: date, cpf: row.cpf, valor: row.valor, nome, unidade_codigo, unidade_nome, setor_codigo, setor_nome }];
  });
  if (errors.length) throw new Error(errors.slice(0, 8).join('\n') + (errors.length > 8 ? `\nMais ${errors.length - 8} linha(s) com vínculo pendente.` : ''));
  return records;
}

const EMPTY_ROWS: DecimoTerceiroRegistro[] = [];

export function useFolhaDecimoTerceiro(enabled: boolean, filters: FolhaFilters) {
  const { user } = useAuth();
  const { requiresApproval, submitForApproval } = useFinancialSubmission();
  const queryClient = useQueryClient();
  const queryKey = [DECIMO_TERCEIRO_SOURCE, user?.id] as const;
  const { dataInicio, dataFim, unidade, centroCusto, nome } = filters;
  const [isDeleting, setIsDeleting] = useState(false);
  const query = useQuery({
    queryKey: [...queryKey, dataInicio, dataFim],
    enabled: enabled && Boolean(user?.id),
    queryFn: async ({ signal }) => {
      const records: DecimoTerceiroRegistro[] = [];
      const size = 1000;
      for (let offset = 0; ; offset += size) {
        let request = externalSupabase.from(DECIMO_TERCEIRO_SOURCE)
          .select('id,data,cpf,nome,unidade_codigo,unidade_nome,setor_codigo,setor_nome,valor');
        if (dataInicio) request = request.gte('data', dataInicio);
        if (dataFim) request = request.lte('data', dataFim);
        const { data, error } = await request
          .order('data', { ascending: false }).order('cpf')
          .range(offset, offset + size - 1).abortSignal(signal);
        if (error) throw error;
        records.push(...(data ?? []) as DecimoTerceiroRegistro[]);
        if (!data || data.length < size) return records;
      }
    },
    retry: false,
  });
  const allRows = query.data ?? EMPTY_ROWS;
  const reportRows = useMemo(() => allRows.filter(row =>
    (!unidade.length || unidade.includes(row.unidade_nome))
    && (!centroCusto.length || centroCusto.includes(row.setor_nome))
  ), [allRows, unidade, centroCusto]);
  const rows = useMemo(
    () => nome.length ? reportRows.filter(row => nome.includes(row.nome)) : reportRows,
    [reportRows, nome],
  );

  const refreshAfterWrite = async () => {
    await queryClient.invalidateQueries({ queryKey });
    window.dispatchEvent(new Event('technet:notifications-refresh'));
  };

  const importRows = async (records: DecimoTerceiroImportacao[], fileName: string) => {
    if (requiresApproval) {
      const pendingApproval = await submitForApproval(DECIMO_TERCEIRO_SOURCE, records.map(record => ({ ...record })), fileName);
      return { inserted: 0, skipped: 0, errors: [], pendingApproval };
    }
    const { count, error } = await externalSupabase.from(DECIMO_TERCEIRO_SOURCE).upsert(records, {
      onConflict: 'data,cpf', ignoreDuplicates: true, count: 'exact', defaultToNull: false,
    });
    if (error) throw error;
    await refreshAfterWrite();
    const inserted = count ?? records.length;
    return { inserted, skipped: records.length - inserted, errors: [] };
  };

  const deleteSelected = async (ids: string[]) => {
    setIsDeleting(true);
    let deleted = 0;
    try {
      for (let start = 0; start < ids.length; start += 100) {
        const { error, count } = await externalSupabase.from(DECIMO_TERCEIRO_SOURCE)
          .delete({ count: 'exact' }).in('id', ids.slice(start, start + 100));
        if (error) throw error;
        deleted += count ?? 0;
      }
      return deleted;
    } finally {
      await refreshAfterWrite();
      setIsDeleting(false);
    }
  };

  return { ...query, allRows, rows, requiresApproval, importRows, isDeleting, deleteSelected };
}
