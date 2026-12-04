-- Adiciona a conta analitica sem alterar funcoes, permissoes ou contas existentes.
-- O trigger do plano de contas resolve o subgrupo 03-06-000 pelo codigo.
insert into public.plano_contas (codigo, descricao, natureza, ordem)
values ('03-06-047', 'OBRAS E REFORMAS', 'Despesa', 263)
on conflict (codigo) do update
set descricao = excluded.descricao,
    natureza = excluded.natureza,
    ordem = excluded.ordem,
    ativo = true;

insert into public.dre_linha_contas (dre_linha_id, plano_conta_id)
select dl.id, pc.id
from public.plano_contas pc
join public.dre_linhas dl on dl.codigo = '03.01' and dl.ativo = true
where pc.codigo = '03-06-047' and pc.e_analitica = true
on conflict (plano_conta_id) do update
set dre_linha_id = excluded.dre_linha_id;

do $$
begin
  if not exists (
    select 1
    from public.vw_plano_contas_relatorio pc
    join public.dre_linha_contas dc on dc.plano_conta_id = pc.conta_id
    join public.dre_linhas dl on dl.id = dc.dre_linha_id
    where pc.conta_codigo = '03-06-047'
      and pc.conta_descricao = 'OBRAS E REFORMAS'
      and pc.conta_natureza = 'Despesa'
      and pc.subgrupo_codigo = '03-06-000'
      and dl.codigo = '03.01'
  ) then
    raise exception 'Nao foi possivel cadastrar a conta 03-06-047 e seu vinculo com a DRE.';
  end if;
end;
$$;
