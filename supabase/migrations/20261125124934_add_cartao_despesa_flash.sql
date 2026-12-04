-- Cadastre a conta e seu vinculo a DRE juntos, sem sobrescrever cadastros.
do $$
declare
  v_conta_id uuid;
  v_linha_id uuid;
begin
  insert into public.plano_contas (codigo, descricao, natureza, ordem)
  values ('03-06-048', 'CARTAO DESPESA FLASH', 'Despesa', 264)
  on conflict (codigo) do nothing;

  select pc.conta_id into v_conta_id
  from public.vw_plano_contas_relatorio pc
  where pc.conta_codigo = '03-06-048'
    and pc.conta_descricao = 'CARTAO DESPESA FLASH'
    and pc.conta_natureza = 'Despesa'
    and pc.subgrupo_codigo = '03-06-000';

  select dl.id into v_linha_id
  from public.dre_linhas dl
  where dl.codigo = '03.01' and dl.ativo and dl.tipo = 'contas';

  if v_conta_id is null or v_linha_id is null then
    raise exception 'Conta 03-06-048 ou linha 03.01 da DRE indisponivel ou incompativel.';
  end if;

  insert into public.dre_linha_contas (dre_linha_id, plano_conta_id)
  values (v_linha_id, v_conta_id)
  on conflict (plano_conta_id) do nothing;

  if not exists (
    select 1 from public.dre_linha_contas dc
    where dc.plano_conta_id = v_conta_id and dc.dre_linha_id = v_linha_id
  ) then
    raise exception 'Conta 03-06-048 ja vinculada a outra linha da DRE.';
  end if;
end;
$$;
