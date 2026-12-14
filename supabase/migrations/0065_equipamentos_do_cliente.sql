-- O operador vê o nome dos equipamentos alugados no nome dele
drop policy if exists equipamentos_select_cliente on public.equipamentos;
create policy equipamentos_select_cliente on public.equipamentos for select to authenticated
  using (exists (select 1 from public.emprestimos m where m.equipamento_id = equipamentos.id and m.cliente_id = (select auth.uid())));
