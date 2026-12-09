-- DEMONSTRAÇÃO — rodar SOMENTE no banco de TESTE (oqtxyetuuptpgdmkhemk).
-- Povoa campos, jogos, operadores, equipes, resultados, financeiro, lojas e fidelidade
-- para as telas do vídeo de apresentação. Todos os e-mails terminam em @demo.test.
create temp table if not exists seed_log (etapa text, ok boolean, msg text);
truncate seed_log;

do $$
declare
  v_admin uuid := '72efc29a-d9c1-4db2-96a2-9c5ef942422c';
  v_cmd   uuid := '2ae53296-ef3e-4497-8c9e-f7aecb8980cd';
  c1 uuid := 'a993fe2c-2395-45ee-bcc7-b2035c582bb5';
  c2 uuid := 'c2000000-0000-4000-8000-000000000002';
  c3 uuid := 'c3000000-0000-4000-8000-000000000003';
  nicks text[] := array['Falcao','Lobo','Sombra','Raptor','Viper','Tatico','Ghost','Bravo7','Coruja','Kraken','Jaguar','Trovao','Cobra','Escorpiao','Atlas','Fenix','Puma','Gaviao','Titan','Zulu','Nomade','Spectre','Onca','Recon'];
  nomes text[] := array['Rafael Moura','Diego Lopes','Bruno Sales','Thiago Reis','Lucas Viana','Marcos Teixeira','Gabriel Costa','André Prado','Felipe Duarte','Caio Monteiro','Renato Alves','Vitor Hugo Lima','Paulo Cesar Nunes','Eduardo Rocha','Leandro Freitas','Juliana Matos','Patrícia Gomes','Henrique Barros','Rodrigo Pires','Samuel Dias','Igor Campos','Mateus Ribeiro','Carla Siqueira','Fábio Martins'];
  classes text[] := array['assalto','fuzileiro','suporte','medico','engenheiro','dmr','sniper','reconhecimento','comunicacoes','logistica'];
  cidades text[] := array['Uberlândia','Uberlândia','Uberaba','Araguari','Belo Horizonte','Campinas','Ribeirão Preto','Uberlândia'];
  ufs text[] := array['MG','MG','MG','MG','MG','SP','SP','MG'];
  u uuid[] := '{}';
  v uuid; i int; j int; e uuid; lt uuid; past uuid[] := '{}'; fut uuid[] := '{}';
  t1 uuid := 'e1000000-0000-4000-8000-000000000001';
  t2 uuid := 'e2000000-0000-4000-8000-000000000002';
  t3 uuid := 'e3000000-0000-4000-8000-000000000003';
  datas_p date[] := array['2026-08-16','2026-08-30','2026-09-13','2026-09-27','2026-10-11','2026-10-25','2026-11-08','2026-11-22'];
  titulos_p text[] := array['Operação Cerrado Vivo','Resgate no Vale','Operação Lua Nova','Domínio Total','Operação Trincheira','Noite Fria — CQB','Operação Ferro e Fogo','Batalha do Triângulo'];
  modal_p text[] := array['SAR','Pré-SAR','SAR','Pré-SAR','SAR','CQB','SAR','Pré-SAR'];
  r record; n int;
begin
  -- 1) Campos -----------------------------------------------------------
  begin
    update public.campos set nome='Base Cerrado Airsoft', descricao='Campo de 12 hectares no cerrado mineiro, com vilarejo cenográfico, trincheiras, mata fechada e área de CQB coberta. Jogos SAR e Pré-SAR todo domingo, com arbitragem e cronometragem pelo sistema.', endereco='Rodovia BR-365, km 612, zona rural', cidade='Uberlândia', uf='MG', cep='38400-000', aprovado=true, ativo=true,
      estrutura='Estacionamento para 80 carros, vestiários masculino e feminino, lanchonete, área de cronógrafo, safe zone coberta, banheiros, enfermaria de primeiros socorros.', modalidades='SAR, Pré-SAR, CQB, Milsim', como_chegar='Saindo de Uberlândia pela BR-365 sentido Monte Alegre, 18 km após o trevo. Placa "Base Cerrado" à direita.', contato='contato@basecerrado.demo', whatsapp='34999990001', aceita_iniciante=true, aluga_equipamento=true, latitude=-18.95, longitude=-48.15
      where id=c1;
    insert into public.campos (id,nome,descricao,endereco,cidade,uf,cep,aprovado,ativo,created_by,estrutura,modalidades,como_chegar,contato,whatsapp,aceita_iniciante,aluga_equipamento,latitude,longitude) values
      (c2,'Arena Tática Mata Atlântica','Campo de mata nativa com rio, ponte e base inimiga em dois andares. Referência em Milsim de 24 horas no interior paulista.','Estrada Municipal do Pinhal, 4.200','Campinas','SP','13100-000',true,true,v_cmd,'Camping, vestiários, refeitório, gerador, área de briefing com telão, aluguel de rádios.','Milsim, SAR, Pré-SAR','Rodovia Dom Pedro I, saída 136, siga 9 km pela estrada do Pinhal.','contato@arenamata.demo','19999990002',true,true,-22.85,-47.0),
      (c3,'CQB Bunker 51','Arena indoor de CQB com 2.400 m² de corredores, salas e iluminação tática. Jogos rápidos à noite, com ar-condicionado e chuva de luz estroboscópica.','Av. do Contorno, 9.051, galpão 3','Belo Horizonte','MG','30110-000',true,true,v_cmd,'Galpão climatizado, lanchonete, loja de BBs, cronógrafo, armários.','CQB','Galpão 3, entrada pela rua lateral. Estacionamento conveniado em frente.','contato@bunker51.demo','31999990003',true,true,-19.92,-43.94)
      on conflict (id) do nothing;
    insert into seed_log values ('campos', true, null);
  exception when others then insert into seed_log values ('campos', false, sqlerrm); end;

  -- 2) Operadores ---------------------------------------------------------
  begin
    for i in 1..24 loop
      select id into v from auth.users where email = lower(nicks[i])||'@demo.test';
      if v is null then
        v := gen_random_uuid();
        insert into auth.users (instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
        values ('00000000-0000-0000-0000-000000000000', v, 'authenticated','authenticated', lower(nicks[i])||'@demo.test', crypt(gen_random_uuid()::text, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('nome', nomes[i]), now() - (i||' days')::interval * 7, now());
      end if;
      u := u || v;
      update public.profiles set nome=nomes[i], nickname=nicks[i], cidade=cidades[1+(i%8)], uf=ufs[1+(i%8)], classe_preferida=classes[1+(i%10)], perfil_publico=true, mostrar_foto=true, mostrar_equipe=true, mostrar_cidade=true, mostrar_estatisticas=true, aceite_termos_em=now(), data_nascimento=date '1985-01-01' + (i*311),
        bio = (array['Operador desde 2015. Sniper nas horas vagas, café sempre no colete.','Médico do squad. Ninguém fica pra trás.','Viciado em CQB e em ranking. Bora subir de patente!','Comunicações e logística. O rádio nunca para.','Assalto puro: primeiro a entrar, último a sair.','Fair play acima de tudo. Jogo limpo, jogo bom.'])[1+(i%6)]
        where id=v;
    end loop;
    insert into seed_log values ('operadores', true, array_length(u,1)::text);
  exception when others then insert into seed_log values ('operadores', false, sqlerrm); end;

  -- 3) Equipes --------------------------------------------------------------
  begin
    insert into public.equipes (id,nome,sigla,tipo,descricao,cidade,uf,publica,recrutando,limite_membros,ativa,criado_por) values
      (t1,'Força Tarefa Cerrado','FTC','equipe','Equipe tática de Uberlândia focada em SAR e Milsim. Treino mensal, disciplina e muita resenha.','Uberlândia','MG',true,true,40,true,u[1]),
      (t2,'Lobos do Triângulo','LDT','equipe','Matilha de operadores do Triângulo Mineiro. Especialistas em reconhecimento e ataques coordenados.','Uberaba','MG',true,true,30,true,u[2]),
      (t3,'Esquadrão Fênix','EFX','equipe','Equipe mista de Campinas. CQB rápido e Milsim de 24 horas.','Campinas','SP',true,false,25,true,u[16])
      on conflict (id) do nothing;
    insert into public.squads (equipe_id,nome) values (t1,'Alfa'),(t1,'Bravo'),(t2,'Matilha 1'),(t3,'Brasa') on conflict do nothing;
    for i in 1..24 loop
      insert into public.equipe_membros (equipe_id,user_id,cargo) values
        ((array[t1,t2,t3])[1+(i%3)], u[i], case when i in (1,2,16) then 'comandante' when i in (4,5,6) then 'subcomandante' else 'membro' end)
        on conflict do nothing;
    end loop;
    insert into seed_log values ('equipes', true, null);
  exception when others then insert into seed_log values ('equipes', false, sqlerrm); end;

  -- 4) Jogos passados com presença, resultados e XP ------------------------
  begin
    for j in 1..8 loop
      e := ('d'||j||'000000-0000-4000-8000-00000000000'||j)::uuid;
      insert into public.eventos (id,campo_id,titulo,modalidade,descricao,regras,briefing,data_inicio,data_fim,preco_centavos,vagas,status,created_by,limite_por_pessoa,aceita_iniciante,apuracao,cobertura,prazo_contestacao_dias)
      values (e, case when j in (6) then c3 when j in (2,5) then c2 else c1 end, titulos_p[j], modal_p[j],
        'Jogo de '||modal_p[j]||' com duas facções, objetivos por fase e apuração oficial pelo sistema.',
        'FPS máximo 400 (AEG) e 500 (DMR, 30 m de distância mínima). Óculos fechados obrigatórios. Respeito ao hit.',
        'Facção Alfa defende a vila; Bravo precisa capturar 3 bandeiras e extrair o pacote até as 15h.',
        datas_p[j] + time '08:00', datas_p[j] + time '16:00', 12000, 60, 'publicado', v_cmd, 4, true, 'classificado','coletiva',7)
      on conflict (id) do nothing;
      past := past || e;
      for i in 1..24 loop
        if (i*7 + j*3) % 10 < 8 - (i % 4) then
          insert into public.ingressos (evento_id,cliente_id,comprador_id,forma_pagamento,valor_centavos,status,pago_em,checkin_em,checkout_em,termo_aceito_em,classe)
          values (e,u[i],u[i],(case when i%3=0 then 'dinheiro' else 'pix' end)::forma_pagamento,12000,'utilizado',datas_p[j]-3, datas_p[j]+time '07:40', datas_p[j]+time '16:10', datas_p[j]-3, classes[1+(i%10)]);
        end if;
      end loop;
    end loop;
    insert into seed_log values ('jogos_passados', true, null);
  exception when others then insert into seed_log values ('jogos_passados', false, sqlerrm); end;

  begin
    perform set_config('app.resultado','1',true);
    for j in 1..8 loop
      e := past[j];
      for r in select i.id ing, i.cliente_id uid, p.nickname, row_number() over (order by i.id) rn from public.ingressos i join public.profiles p on p.id=i.cliente_id where i.evento_id=e loop
        insert into public.resultados_publicados (evento_id,versao,vigente,sumula_nome,sumula_ordem,escopo,ingresso_id,user_id,participante_nome,faccao,equipe_nome,classe,resultado,eliminacoes,sofridas,objetivos,reanimacoes,acoes_especialista,penalidades,fair_play,publicado_em,publicado_por)
        values (e,1,true,'Súmula geral',1,'individual',r.ing,r.uid,r.nickname, case when r.rn%2=0 then 'Alfa' else 'Bravo' end, null, null,
          case when (r.rn + j)%2=0 then 'vitoria' else 'derrota' end, (r.rn*j*7)%23, (r.rn*5+j)%11, (r.rn+j)%4, (r.rn*3)%5, (r.rn+j*2)%3, case when (r.rn*j)%17=0 then 1 else 0 end, (r.rn+j)%5<>0, datas_p[j]+2, v_cmd);
      end loop;
      update public.eventos set status='encerrado', resultado_status='publicado', resultado_versao=1, resultado_publicado_em=datas_p[j]+2, resultado_enviado_por=v_cmd, resultado_hash=md5(e::text) where id=e;
    end loop;
    insert into seed_log values ('resultados', true, null);
  exception when others then insert into seed_log values ('resultados', false, sqlerrm); end;

  begin
    for j in 1..8 loop perform public.recalcular_xp_evento(past[j]); end loop;
    insert into seed_log values ('xp', true, null);
  exception when others then insert into seed_log values ('xp', false, sqlerrm); end;

  -- 5) Próximos jogos com lotes e vendas -----------------------------------
  begin
    update public.eventos set titulo='Operação Tempestade Vermelha', modalidade='SAR', campo_id=c1, data_inicio='2026-12-19 08:00-03', data_fim='2026-12-19 16:00-03', preco_centavos=13000, vagas=80,
      descricao='O maior SAR do ano na Base Cerrado: 80 operadores, 3 fases, extração de VIP e apuração em tempo real.', regras='FPS máximo 400 (AEG) e 500 (DMR). Óculos fechados obrigatórios. Respeito ao hit.', briefing='Alfa protege o comboio; Bravo precisa interceptar e capturar o VIP antes das 14h.', aceita_iniciante=true, limite_por_pessoa=4
      where id='65ec4798-a8e1-474a-9090-c9d238f77603';
    fut := array['65ec4798-a8e1-474a-9090-c9d238f77603'::uuid];
    insert into public.eventos (id,campo_id,titulo,modalidade,descricao,regras,briefing,data_inicio,data_fim,preco_centavos,vagas,status,created_by,limite_por_pessoa,aceita_iniciante,apuracao,cobertura,prazo_contestacao_dias) values
      ('f1000000-0000-4000-8000-000000000001',c2,'Milsim 24h — Operação Mata Escura','Milsim','24 horas de operação contínua com missões noturnas, rádio e logística real.','FPS 400/500. Uso de rádio obrigatório. Camping no local.','Infiltração noturna, recuperação de inteligência e defesa da base até o amanhecer.','2027-01-16 08:00-03','2027-01-17 08:00-03',25000,120,'publicado',v_cmd,4,false,'classificado','coletiva',7),
      ('f2000000-0000-4000-8000-000000000002',c3,'Noite CQB — Sala por Sala','CQB','Rodadas rápidas de 10 minutos em corredores escuros. Ideal para iniciantes.','Apenas pistolas e AEG até 350 FPS. Máscara facial completa.','Times de 6, ataque e defesa alternados.','2027-01-09 19:00-03','2027-01-09 23:00-03',9000,40,'publicado',v_cmd,4,true,'casual','coletiva',3),
      ('f3000000-0000-4000-8000-000000000003',c1,'Operação Cerrado Vivo II','SAR','Volta a operação mais pedida da temporada, agora com 4 objetivos móveis.','FPS 400/500. Óculos fechados obrigatórios.','Domínio de pontos e escolta de suprimentos.','2027-01-24 08:00-03','2027-01-24 16:00-03',12000,70,'publicado',v_cmd,4,true,'classificado','coletiva',7),
      ('f4000000-0000-4000-8000-000000000004',c2,'Pré-SAR Iniciante — Primeira Missão','Pré-SAR','Jogo pensado para quem está começando: briefing estendido, aluguel de equipamento e instrutor por equipe.','FPS 350. Equipamento disponível para aluguel.','Captura de bandeiras em 3 rodadas.','2027-02-07 09:00-03','2027-02-07 14:00-03',8000,50,'publicado',v_cmd,4,true,'casual','coletiva',3),
      ('f5000000-0000-4000-8000-000000000005',c1,'Domínio Total — Final da Temporada','SAR','A grande final da temporada 2026/27 com premiação para as melhores equipes.','FPS 400/500. Inscrição por equipe.','Quatro facções, mapa inteiro aberto e pontuação acumulada.','2027-02-21 08:00-03','2027-02-21 17:00-03',15000,100,'publicado',v_cmd,6,false,'classificado','coletiva',7)
      on conflict (id) do nothing;
    fut := fut || array['f1000000-0000-4000-8000-000000000001','f2000000-0000-4000-8000-000000000002','f3000000-0000-4000-8000-000000000003','f4000000-0000-4000-8000-000000000004','f5000000-0000-4000-8000-000000000005']::uuid[];
    for j in 1..array_length(fut,1) loop
      if not exists (select 1 from public.lotes where evento_id=fut[j]) then
        insert into public.lotes (evento_id,nome,preco_centavos,quantidade,inicio_venda,fim_venda,ordem,ativo)
        select fut[j],'1º lote',(preco_centavos*0.85)::int,(vagas*0.4)::int,now()-interval '20 days',now()+interval '3 days',1,true from public.eventos where id=fut[j];
        insert into public.lotes (evento_id,nome,preco_centavos,quantidade,inicio_venda,fim_venda,ordem,ativo)
        select fut[j],'2º lote',preco_centavos,(vagas*0.6)::int,now()+interval '3 days',data_inicio,2,true from public.eventos where id=fut[j];
      end if;
      select id into lt from public.lotes where evento_id=fut[j] order by ordem limit 1;
      for i in 1..24 loop
        if (i + j*5) % 3 <> 0 and not exists (select 1 from public.ingressos where evento_id=fut[j] and cliente_id=u[i]) then
          insert into public.ingressos (evento_id,lote_id,cliente_id,comprador_id,forma_pagamento,valor_centavos,status,pago_em,termo_aceito_em,classe)
          select fut[j],lt,u[i],u[i],'pix',l.preco_centavos, (case when i%7=0 then 'aguardando_pagamento' else 'pago' end)::ingresso_status, case when i%7=0 then null else now()-(i||' hours')::interval end, now(), classes[1+(i%10)] from public.lotes l where l.id=lt;
        end if;
      end loop;
    end loop;
    insert into seed_log values ('jogos_futuros', true, array_length(fut,1)::text);
  exception when others then insert into seed_log values ('jogos_futuros', false, sqlerrm); end;

  -- 6) Partidas preparadas no próximo jogo (tela de jogo ao vivo) -----------
  begin
    if not exists (select 1 from public.partidas where evento_id='65ec4798-a8e1-474a-9090-c9d238f77603') then
      insert into public.partidas (evento_id,nome,ordem,modalidade,duracao_min,faccoes,acoes,status,criada_por)
      select '65ec4798-a8e1-474a-9090-c9d238f77603', x.nome, x.o, 'SAR', x.d, array['Alfa','Bravo'], m.acoes, 'preparada', v_cmd
      from (values ('Fase 1 — Infiltração',1,60),('Fase 2 — Captura do VIP',2,90),('Fase 3 — Extração',3,60)) x(nome,o,d)
      cross join (select acoes from public.modalidade_regras where modalidade='SAR') m;
    end if;
    insert into seed_log values ('partidas', true, null);
  exception when others then insert into seed_log values ('partidas', false, sqlerrm); end;

  -- 7) Equipe do campo (portaria, árbitro, suporte) -------------------------
  begin
    insert into public.colaborador_funcoes (user_id,campo_id,funcao,definido_por) values
      ('183955e7-a086-4a72-b4d8-7663b2a6e7e2',c1,'portaria',v_cmd),('ba8dffe4-b83b-4908-8e63-93325eb219bf',c1,'arbitro',v_cmd),('9bf05b23-b502-4f15-95af-1d72894eaffb',c1,'suporte',v_cmd)
      on conflict do nothing;
    insert into seed_log values ('colaboradores', true, null);
  exception when others then insert into seed_log values ('colaboradores', false, sqlerrm); end;

  -- 8) Financeiro do campo --------------------------------------------------
  begin
    if not exists (select 1 from public.lancamentos where campo_id=c1) then
      insert into public.lancamentos (campo_id,tipo,categoria,descricao,valor_centavos,vencimento,pago,pago_em,competencia,origem,criado_por)
      select c1, x.t, x.c, x.d, x.v, (date '2026-12-01' - (m||' months')::interval + (x.dia||' days')::interval)::date, m>0 or x.dia<9, case when m>0 or x.dia<9 then (date '2026-12-01' - (m||' months')::interval + (x.dia||' days')::interval)::date end, (date '2026-12-01' - (m||' months')::interval)::date, case when x.rec then 'recorrente' else 'manual' end, v_cmd
      from generate_series(0,4) m cross join (values
        ('despesa','Aluguel','Arrendamento da área',350000,4,true),('despesa','Pessoal','Arbitragem e staff',180000,10,true),('despesa','Energia','Conta de energia',42000,12,true),
        ('despesa','Manutenção','Reparos no vilarejo cenográfico',65000,15,false),('despesa','Marketing','Impulsionamento redes sociais',30000,20,true),
        ('receita','Lanchonete','Vendas da lanchonete',158000,28,false),('receita','Aluguel de equipamento','Aluguel de réplicas e coletes',96000,28,false)) x(t,c,d,v,dia,rec);
    end if;
    insert into public.fechamentos (campo_id,evento_id,fechado_em,fechado_por,resumo,dinheiro_contado_centavos,observacao)
    select c1, e2.id, e2.data_fim + interval '1 hour', v_cmd, jsonb_build_object('ingressos', count(i.id), 'receita_centavos', sum(i.valor_centavos)), sum(i.valor_centavos) filter (where i.forma_pagamento='dinheiro'), 'Caixa conferido, sem divergências.'
    from public.eventos e2 join public.ingressos i on i.evento_id=e2.id where e2.campo_id=c1 and e2.status='encerrado' and not exists (select 1 from public.fechamentos f where f.evento_id=e2.id) group by e2.id, e2.data_fim;
    insert into seed_log values ('financeiro', true, null);
  exception when others then insert into seed_log values ('financeiro', false, sqlerrm); end;

  -- 9) Avaliações, favoritos e ocorrências ---------------------------------
  begin
    for i in 1..18 loop
      insert into public.avaliacoes (campo_id,user_id,nota,comentario) values ((array[c1,c1,c2,c3])[1+(i%4)], u[i], 4+(i%2),
        (array['Campo impecável, arbitragem justa e o sistema de check-in é muito rápido.','Melhor SAR da região. Briefing claro e resultado saiu no mesmo dia!','Estrutura top, vestiário limpo e lanchonete boa.','CQB muito bem montado. Voltarei com a equipe.','Organização nota 10, comprei o ingresso pelo celular em 1 minuto.','Mapa grande e variado, dá pra jogar o dia inteiro.'])[1+(i%6)]) on conflict do nothing;
      insert into public.favoritos (user_id,campo_id) values (u[i], (array[c1,c2,c3])[1+(i%3)]) on conflict do nothing;
    end loop;
    insert into public.ocorrencias (campo_id,evento_id,tipo,gravidade,descricao,registrado_por,resolvida,resolucao,resolvida_em,resolvida_por)
    select c1, past[8], 'equipamento','leve','Réplica acima do limite no cronógrafo (412 FPS). Operador trocou a mola antes do jogo.', 'ba8dffe4-b83b-4908-8e63-93325eb219bf', true, 'Mola trocada, nova medição 388 FPS.', now()-interval '17 days', v_cmd
    where not exists (select 1 from public.ocorrencias where evento_id=past[8]);
    insert into seed_log values ('avaliacoes', true, null);
  exception when others then insert into seed_log values ('avaliacoes', false, sqlerrm); end;

  -- 10) Temporada, fidelidade, prêmios e pontos ------------------------------
  begin
    insert into public.temporadas (nome,inicio,fim,regulamento,status,criada_por)
    select 'Temporada 2026/27','2026-08-01','2027-03-31','Pontuação por presença, vitória e fair play. Top 3 operadores e top 3 equipes premiados na final.','ativa',v_admin
    where not exists (select 1 from public.temporadas where nome='Temporada 2026/27');
    insert into public.campanhas (campo_id,nome,regras,beneficio,meta_jogos,inicio,fim,status,criado_por)
    select c1,'Cartão Fidelidade Cerrado','A cada jogo com check-in na Base Cerrado você ganha um carimbo.','6º jogo grátis',5,'2026-08-01','2027-03-31','ativa',v_cmd
    where not exists (select 1 from public.campanhas where campo_id=c1);
    insert into public.pontos_extrato (user_id,pontos,motivo,evento_id,descricao,criado_por)
    select i.cliente_id, 100, 'jogo', i.evento_id, 'Presença em jogo', v_admin from public.ingressos i where i.evento_id = any(past) and not exists (select 1 from public.pontos_extrato x where x.user_id=i.cliente_id and x.evento_id=i.evento_id);
    insert into seed_log values ('fidelidade', true, null);
  exception when others then insert into seed_log values ('fidelidade', false, sqlerrm); end;

  begin
    insert into public.premios (nome,descricao,categoria,parceiro_id,pontos,estoque,destaque,ativo)
    select x.n,x.d,x.c,(select id from public.parceiros where tipo='loja' order by created_at limit 1),x.p,x.e,x.dest,true
    from (values ('Ingresso grátis','Um ingresso para qualquer jogo da Base Cerrado','ingresso',600,20,true),('Caixa de BBs 0.25 g','5.000 BBs biodegradáveis','consumivel',250,50,false),('Patch oficial ABB','Patch bordado com velcro','acessorio',150,100,false),('Upgrade de mola','Troca de mola com cronografagem','servico',400,10,false)) x(n,d,c,p,e,dest)
    where not exists (select 1 from public.premios where nome=x.n);
    insert into seed_log values ('premios', true, null);
  exception when others then insert into seed_log values ('premios', false, sqlerrm); end;

  -- 11) Lojas: vendas rastreadas, cliques e faturas -------------------------
  begin
    for r in select id, row_number() over (order by created_at) k from public.parceiros where tipo='loja' loop
      update public.parceiros set descricao=coalesce(nullif(descricao,''),'Loja especializada em réplicas, equipamentos táticos e consumíveis de airsoft, com envio para todo o Brasil.'), cidade=coalesce(cidade,'Uberlândia'), uf=coalesce(uf,'MG'), cupom=coalesce(cupom,'BASE10') where id=r.id;
      if not exists (select 1 from public.vitrine_cliques where parceiro_id=r.id) then
        insert into public.vitrine_cliques (id,produto_id,parceiro_id,user_id,criado_em)
        select gen_random_uuid(), p.id, r.id, u[1+(g%24)], now() - ((g*37)%(60*24*28)||' minutes')::interval
        from generate_series(1, 140 + 60*r.k::int) g cross join lateral (select id from public.produtos where parceiro_id=r.id order by md5(id::text||g) limit 1) p;
        insert into public.vendas_rastreadas (parceiro_id,plataforma,pedido_externo,pedido_numero,atribuicao,valor_centavos,status,pago_em,created_at)
        select r.id, coalesce((select plataforma from public.lojas_integracoes where parceiro_id=r.id limit 1),'nuvemshop'), 'demo-'||r.k||'-'||g, (1000+g)::text, (array['clique','cupom','utm'])[1+(g%3)], 8900 + (g*4321)%62000, case when g%13=0 then 'cancelado' else 'pago' end, now()-(g||' days')::interval/1.5, now()-(g||' days')::interval/1.5
        from generate_series(1, 18 + 6*r.k::int) g;
      end if;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub',v_admin,'role','authenticated')::text, true);
    insert into seed_log values ('lojas', true, null);
  exception when others then insert into seed_log values ('lojas', false, sqlerrm); end;

  begin
    insert into public.anuncios (parceiro_id,posicao,titulo,inicio,fim,peso,ativo,criado_por)
    select id,'home_meio','Ofertas de fim de ano', now()-interval '3 days', now()+interval '60 days', 1, true, v_admin from public.parceiros where tipo='loja' and not exists (select 1 from public.anuncios a where a.parceiro_id=parceiros.id) order by created_at limit 1;
    insert into seed_log values ('anuncios', true, null);
  exception when others then insert into seed_log values ('anuncios', false, sqlerrm); end;
end $$;

select * from seed_log;
