-- Run against the application schema. All test entries are rolled back.
begin;
do $$
declare
  actor uuid;
  assistant_id uuid;
  income uuid;
  tax uuid;
  unit_code text;
  sector_code text;
  marker text := 'test-deducao-sem-receita-' || gen_random_uuid();
  payload jsonb;
  invalid jsonb;
  batch_payload jsonb;
  expected jsonb;
  root_id uuid;
  deduction_id uuid;
  copy_id uuid;
  batch_id uuid;
  first_id uuid;
  second_id uuid;
  other_batch uuid;
  other_id uuid;
  before_count integer;
  rejected boolean;
  actual numeric;
begin
  select id into strict actor from public.profiles where approved and role='admin' limit 1;
  select id into assistant_id from public.profiles where approved and role='assistente_financeiro' limit 1;
  select id into strict income from public.plano_contas where ativo and e_analitica and natureza='Receita' order by codigo limit 1;
  select id into strict tax from public.plano_contas where ativo and e_analitica and natureza='Dedução' order by codigo limit 1;
  select codigo into strict unit_code from public.unidades where ativo order by codigo limit 1;
  select codigo into strict sector_code from public.setor where ativo order by codigo limit 1;
  if has_function_privilege('anon','public.excluir_receita(uuid,boolean,jsonb)','execute')
    or (select prosecdef from pg_proc where oid='public.excluir_receita(uuid,boolean,jsonb)'::regprocedure) then
    raise exception 'Deletion must be authenticated and respect RLS';
  end if;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform set_config('role','authenticated',true);

  payload := jsonb_build_object('data_recebimento','2028-01-24','nome','Teste transacional','cliente','Cliente teste',
    'documento',marker,'valor',0,'unidade_codigo',unit_code,'setor_codigo',sector_code,'plano_conta_id',income,
    'deducoes',jsonb_build_array(jsonb_build_object('plano_conta_id',tax,'valor',65918.41)));
  perform public.salvar_receita_com_rateios(payload);
  select id into strict root_id from public.receitas where documento=marker and receita_pai_id is null and valor=0;
  select id into strict deduction_id from public.receitas where receita_pai_id=root_id and valor=65918.41;
  select sum(valor) into actual from public.vw_movimentos_dre where origem_id in (root_id::text,deduction_id::text);
  if actual is distinct from -65918.41 then raise exception 'Expected negative DRE amount, got %',actual; end if;
  if exists(select 1 from public.vw_movimentos_dre where origem_id=root_id::text) then raise exception 'Zero gross should not produce a DRE movement'; end if;

  -- A previously recorded gross amount can be corrected to zero without losing the deduction.
  perform public.salvar_receita_com_rateios(payload || jsonb_build_object('documento',marker || '-edit','valor',65918.41));
  select id into strict first_id from public.receitas where documento=marker || '-edit' and receita_pai_id is null;
  perform public.salvar_receita_com_rateios(payload || jsonb_build_object('documento',marker || '-edit'),first_id,false);
  if (select valor from public.receitas where id=first_id) <> 0 then raise exception 'Zero-gross edit failed'; end if;
  if (select sum(valor) from public.receitas where receita_pai_id=first_id) <> 65918.41 then raise exception 'Editing lost a deduction'; end if;

  -- A copy made with a new date and deduction never updates the source record.
  perform public.salvar_receita_com_rateios(payload || jsonb_build_object('documento',marker || '-copy','data_recebimento','2028-02-24',
    'deducoes',jsonb_build_array(jsonb_build_object('plano_conta_id',tax,'valor',10.25))));
  select id into strict copy_id from public.receitas where documento=marker || '-copy' and receita_pai_id is null;
  if copy_id=root_id or (select valor from public.receitas where id=deduction_id) <> 65918.41 then raise exception 'Copy modified original'; end if;

  select count(*) into before_count from public.receitas where documento like marker || '%';
  for invalid in select value from jsonb_array_elements(jsonb_build_array(
    payload - 'deducoes',
    payload - 'valor',
    payload || jsonb_build_object('valor',-1),
    payload || jsonb_build_object('valor',1),
    payload || jsonb_build_object('deducoes',jsonb_build_array(jsonb_build_object('plano_conta_id',tax,'valor',0))),
    payload || jsonb_build_object('deducoes',jsonb_build_array(jsonb_build_object('plano_conta_id',income,'valor',10))),
    payload || jsonb_build_object('rateios',jsonb_build_array(payload - 'deducoes',payload - 'deducoes'))
  )) loop
    rejected := false;
    begin perform public.salvar_receita_com_rateios(invalid); exception when others then rejected := true; end;
    if not rejected then raise exception 'Invalid zero-gross or deduction request accepted'; end if;
  end loop;
  if (select count(*) from public.receitas where documento like marker || '%') <> before_count then raise exception 'Invalid request changed data'; end if;

  -- A single zero-valued split provides an unambiguous classification destination.
  perform public.salvar_receita_com_rateios(payload || jsonb_build_object('documento',marker || '-one-split',
    'rateios',jsonb_build_array(payload - 'deducoes'), 'deducoes',jsonb_build_array(
      jsonb_build_object('plano_conta_id',tax,'valor',12.34),jsonb_build_object('plano_conta_id',tax,'valor',0.01))));
  select id into strict first_id from public.receitas where documento=marker || '-one-split' and receita_pai_id is null;
  if (select sum(valor) from public.receitas where receita_pai_id=first_id) <> 12.35 then raise exception 'Deduction-only split lost cents'; end if;

  -- The last deduction of a zero gross cannot be removed without its parent.
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas where id=deduction_id;
  rejected := false;
  begin perform public.excluir_receita(deduction_id,false,expected); exception when others then rejected := true; end;
  if not rejected or not exists(select 1 from public.receitas where id=deduction_id) then raise exception 'Last deduction removed from zero gross'; end if;

  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas where id=root_id;
  rejected := false;
  begin perform public.excluir_receita(root_id,false,expected); exception when others then rejected := true; end;
  if not rejected then raise exception 'Deletion without confirmation of linked deductions accepted'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at - interval '1 second')) into expected from public.receitas where id=root_id or receita_pai_id=root_id;
  rejected := false;
  begin perform public.excluir_receita(root_id,false,expected); exception when others then rejected := true; end;
  if not rejected then raise exception 'Stale deletion accepted'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas where id=root_id or receita_pai_id=root_id;
  if public.excluir_receita(root_id,false,expected) <> 2 then raise exception 'Incorrect deletion count'; end if;
  if exists(select 1 from public.receitas where id in (root_id,deduction_id)) then raise exception 'Parent or deduction remained'; end if;
  if not exists(select 1 from public.receitas where id=copy_id) then raise exception 'Deleting source removed its copy'; end if;

  -- Delete an individual rate and then a whole monthly batch, without touching other months.
  batch_payload := payload || jsonb_build_object('documento',marker || '-batch','valor',1000,'quantidade_receitas',2,
    'rateios',jsonb_build_array(
      jsonb_build_object('cliente','Item A','valor',600,'unidade_codigo',unit_code,'setor_codigo',sector_code,'plano_conta_id',income),
      jsonb_build_object('cliente','Item B','valor',400,'unidade_codigo',unit_code,'setor_codigo',sector_code,'plano_conta_id',income)),
    'deducoes',jsonb_build_array(jsonb_build_object('plano_conta_id',tax,'valor',200)));
  perform public.salvar_receita_com_rateios(batch_payload);
  select id,rateio_lote_id into strict first_id,batch_id from public.receitas where documento=marker || '-batch' and parcela_numero=1 and rateio_item_ordem=1;
  select id into strict second_id from public.receitas where rateio_lote_id=batch_id and rateio_item_ordem=2;
  select id,rateio_lote_id into strict other_id,other_batch from public.receitas where documento=marker || '-batch' and parcela_numero=2 and rateio_item_ordem=1;
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas where id=first_id or receita_pai_id=first_id;
  if public.excluir_receita(first_id,false,expected) <> 2 then raise exception 'Single-rate deletion count differs'; end if;
  if not exists(select 1 from public.receitas where id=second_id) then raise exception 'Single-rate deletion changed another rate'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas where id=second_id or receita_pai_id=second_id;
  if public.excluir_receita(second_id,true,expected) <> 2 then raise exception 'Batch deletion count differs'; end if;
  if (select count(*) from public.receitas where rateio_lote_id=other_batch) <> 2 then raise exception 'Another month was changed'; end if;
  select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) into expected from public.receitas
    where rateio_lote_id=other_batch or receita_pai_id in (select id from public.receitas where rateio_lote_id=other_batch);
  if assistant_id is not null then
    perform set_config('request.jwt.claim.sub',assistant_id::text,true);
    rejected := false;
    begin perform public.excluir_receita(other_id,true,expected); exception when insufficient_privilege then rejected := true; end;
    if not rejected then raise exception 'Financial assistant deleted existing receipts'; end if;
    perform set_config('request.jwt.claim.sub',actor::text,true);
  end if;
  if public.excluir_receita(other_id,true,expected) <> 4 then raise exception 'Complete batch deletion count differs'; end if;
  if exists(select 1 from public.receitas where documento=marker || '-batch') then raise exception 'Deleted monthly batch or taxes remained'; end if;
end;
$$;
rollback;
select 'PASS: deduction-only receipts, DRE, corrections, copy, deletion scopes, stale confirmation and permissions' as result;
