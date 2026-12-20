create schema agit_v2;
revoke all on schema agit_v2 from public, anon, authenticated;
create table agit_v2.rooms(
 id uuid primary key default gen_random_uuid(),
 invite uuid not null unique default gen_random_uuid(),
 title text not null,
 created timestamptz default now(),
 creator bytea not null,
 version bigint not null default 1,
 doc jsonb not null default '{"chat":[],"plans":[],"saved":[],"confirmed":null,"board":null}'::jsonb
);
create table agit_v2.seats(
 room uuid references agit_v2.rooms on delete cascade,
 proof bytea not null,
 seat uuid not null default gen_random_uuid(),
 nick text not null,
 seen timestamptz not null default now(),
 wrote timestamptz,
 primary key(room,proof),unique(room,nick)
);
create index on agit_v2.rooms(created);
alter table agit_v2.rooms enable row level security;
alter table agit_v2.seats enable row level security;
revoke all on all tables in schema agit_v2 from public,anon,authenticated;

create function public.agit_v2_call(op text, ticket uuid, rid uuid default null, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r agit_v2.rooms%rowtype;
 m agit_v2.seats%rowtype;
 code uuid;
 ip bytea;
 secret bytea:=sha256(convert_to(ticket::text,'utf8'));
 label text;
 msg text;
 chosen jsonb;
 item jsonb;
 game jsonb;
 cells jsonb;
 voters jsonb;
 pos int;
 i int;
 j int;
 step int;
 a int;
 b int;
 points jsonb;
 stamp timestamptz:=clock_timestamp();
begin
 if ticket is null or op is null or args is null or jsonb_typeof(args)<>'object' or octet_length(args::text)>3500 then raise exception '입력을 확인해 주세요';end if;
 if op in ('create','join') then
  label:=btrim(public.mask_banned(left(btrim(args->>'nick'),12)));
  if coalesce(length(label),0)<1 then raise exception '별명을 입력해 주세요';end if;
 end if;
 if op='create' then
  msg:=public.mask_banned(left(btrim(args->>'title'),34));
  if coalesce(length(msg),0)<1 then raise exception '모임 이름을 입력해 주세요';end if;
  ip:=sha256(convert_to(split_part(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-forwarded-for','local'),',',1)||current_date::text,'utf8'));
  perform pg_advisory_xact_lock(hashtext(encode(ip,'hex')));
  if (select count(*) from agit_v2.rooms where created>now()-interval '1 hour' and creator=ip)>=15 then raise exception '잠시 후 다시 만들어 주세요';end if;
  insert into agit_v2.rooms(title,creator) values(msg,ip) returning * into r;
 elsif op='join' then
  code:=(args->>'invite')::uuid;
  select * into r from agit_v2.rooms where invite=code for update;
 else
  select * into r from agit_v2.rooms where id=rid for update;
 end if;
 if r.id is null then raise exception '모임이나 초대 링크를 확인해 주세요';end if;
 select * into m from agit_v2.seats where room=r.id and proof=secret;
 if m.seat is null then
  if op not in ('join','create') then raise exception '다시 초대받아 주세요';end if;
  if (select count(*) from agit_v2.seats where room=r.id)>=24 then raise exception '모임이 가득 찼어요';end if;
  if exists(select from agit_v2.seats where room=r.id and nick=label) then raise exception '이미 있는 별명이에요';end if;
  insert into agit_v2.seats(room,nick,proof) values(r.id,label,secret) returning * into m;
  if op='create' then r.doc:=r.doc||jsonb_build_object('host',m.seat);end if;
 end if;
 if op in ('close','rotate','confirm','next') and m.seat::text<>r.doc->>'host' then raise exception '모임장만 할 수 있어요';end if;
 if op='close' then
  delete from agit_v2.rooms where id=r.id;
  return '{"closed":true}';
 elsif op='rotate' then r.invite:=gen_random_uuid();
 elsif op='leave' then
  if m.seat::text=r.doc->>'host' then raise exception '모임장은 모임을 닫을 수 있어요';end if;
  delete from agit_v2.seats where room=r.id and proof=secret;
  update agit_v2.rooms set version=version+1,doc=jsonb_set(jsonb_set(doc,'{plans}',coalesce((select jsonb_agg(jsonb_set(p,'{votes}',(p->'votes')-m.seat::text)) from jsonb_array_elements(doc->'plans') p),'[]')),'{board}',case when doc->'board'->'players' ? m.seat::text then 'null'::jsonb else doc->'board' end) where id=r.id;
  return '{"closed":true}';
 elsif op in ('chat','save') then
  msg:=public.mask_banned(left(btrim(args->>'text'),300));
  if coalesce(length(msg),0)=0 then raise exception '내용을 입력해 주세요';end if;
  label:=case when op='chat' then 'chat' else 'saved' end;
  item:=jsonb_build_object('id',gen_random_uuid(),'nick',m.nick,'by',m.seat,'text',msg,'at',stamp);
  r.doc:=jsonb_set(r.doc,array[label],(select jsonb_agg(q order by ord) from jsonb_array_elements(jsonb_build_array(item)||(r.doc->label)) with ordinality t(q,ord) where ord<=100));
 elsif op='remove' then
  foreach label in array array['chat','saved'] loop
   r.doc:=jsonb_set(r.doc,array[label],coalesce((select jsonb_agg(q order by ord) from jsonb_array_elements(r.doc->label) with ordinality t(q,ord) where not (q->>'id'=coalesce(args->>'id','') and (q->>'by'=m.seat::text or r.doc->>'host'=m.seat::text))),'[]'));
  end loop;
 elsif op='propose' then
  msg:=public.mask_banned(left(btrim(args->>'place'),70));
  if coalesce(length(msg),0)=0 or args->>'when' is null or not ((args->>'when')::timestamptz between now()-interval '5 min' and now()+interval '2 years') then raise exception '다가오는 약속 시간을 골라 주세요';end if;
  if jsonb_array_length(r.doc->'plans')>=16 or r.doc->>'confirmed' is not null then raise exception '투표를 마치고 다음 약속을 열어 주세요';end if;
  item:=jsonb_build_object('id',gen_random_uuid(),'place',msg,'address',public.mask_banned(left(coalesce(args->>'address',''),120)),'when',(args->>'when')::timestamptz,'votes',jsonb_build_array(m.seat),'by',m.seat);
  r.doc:=jsonb_set(r.doc,'{plans}',(r.doc->'plans')||jsonb_build_array(item));
 elsif op in ('vote','confirm','drop') then
  select q,ord-1 into chosen,pos from jsonb_array_elements(r.doc->'plans') with ordinality t(q,ord) where q->>'id'=args->>'id';
  if chosen is null or r.doc->>'confirmed' is not null then raise exception '투표 상태가 달라졌어요';end if;
  if op='confirm' then
   r.doc:=jsonb_set(r.doc,'{confirmed}',chosen->'id');
  elsif op='drop' then
   if m.seat::text not in (chosen->>'by',r.doc->>'host') then raise exception '후보를 지울 권한이 없어요';end if;
   r.doc:=jsonb_set(r.doc,'{plans}',(r.doc->'plans')-pos);
  else
   voters:=chosen->'votes';
   voters:=case when voters ? m.seat::text then voters-m.seat::text else voters||jsonb_build_array(m.seat) end;
   r.doc:=jsonb_set(r.doc,array['plans',pos::text,'votes'],voters);
  end if;
 elsif op='next' then
  select q into chosen from jsonb_array_elements(r.doc->'plans') q where q->>'id'=r.doc->>'confirmed';
  if chosen is null then raise exception '확정된 약속이 없어요';end if;
  item:=jsonb_build_object('id',gen_random_uuid(),'by',m.seat,'nick',m.nick,'text',chosen->>'place','at',chosen->>'when');
  r.doc:=r.doc||jsonb_build_object('plans','[]'::jsonb,'confirmed',null,'saved',jsonb_build_array(item)||((r.doc->'saved')-99));
 elsif op in ('sit','play','quit') then
  game:=r.doc->'board';
  if op='sit' then
   if game->>'id' is null or game->>'result' is not null then
    game:=jsonb_build_object('id',gen_random_uuid(),'players',jsonb_build_array(m.seat),'cells','[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]'::jsonb,'turn',1,'last',stamp);
   elsif jsonb_array_length(game->'players')=1 and not ((game->'players') ? m.seat::text) then
    game:=game||jsonb_build_object('players',(game->'players')||jsonb_build_array(m.seat),'last',stamp);
   else raise exception '이미 참가 중인 판이에요';end if;
  else
   if game->>'id' is distinct from args->>'game' or game->>'id' is null or game->>'result' is not null or not (game->'players' ? m.seat::text or (op='quit' and stamp-(game->>'last')::timestamptz>interval '5 min')) then raise exception '지금은 관전 중이에요';end if;
   if op='quit' then game:='null';
   else
    i:=(game->>'turn')::int; pos:=(args->>'pos')::int; cells:=game->'cells';
    if jsonb_array_length(game->'players')<>2 or game->'players'->>(i-1)<>m.seat::text or pos is null or pos not between 0 and 15 or cells->>pos<>'0' then raise exception '차례와 빈자리를 확인해 주세요';end if;
    cells:=jsonb_set(cells,array[pos::text],to_jsonb(i));
    game:=game||jsonb_build_object('turn',3-i,'cells',cells,'last',stamp);
    foreach step in array array[1,3,4,5] loop
     for j in 0..2 loop
      a:=pos-step*j;b:=a+step*2;
      if a>=0 and b<16 and abs(b%4-a%4)= (case when step=4 then 0 else 2 end) and cells->>a=i::text and cells->>(a+step)=i::text and cells->>b=i::text then
       points:=jsonb_build_array(a,a+step,b);
      end if;
     end loop;
    end loop;
    if points is not null then game:=game||jsonb_build_object('result',i,'line',points);
    elsif not (cells @> '[0]'::jsonb) then game:=game||'{"result":0}'::jsonb;end if;
   end if;
  end if;
  r.doc:=jsonb_set(r.doc,'{board}',game);
 elsif op not in ('read','join','create') then raise exception '알 수 없는 요청이에요';end if;
 if op not in ('read','join','create') and m.wrote>stamp-interval '250 milliseconds' then raise exception '조금만 천천히 눌러 주세요';end if;
 if op<>'read' or stamp-m.seen>interval '15 seconds' then
  update agit_v2.seats set seen=stamp,wrote=case when op='read' then wrote else stamp end where room=r.id and proof=secret;
 end if;
 if op<>'read' then
  update agit_v2.rooms set version=version+1,doc=r.doc,invite=r.invite where id=r.id returning version into r.version;
 end if;
 return jsonb_build_object('id',r.id,'title',r.title,'me',m.seat,'version',r.version,'invite',case when r.doc->>'host'=m.seat::text then r.invite end,'people',(select jsonb_agg(jsonb_build_object('id',seat,'nick',nick,'here',seen>stamp-interval '45 seconds') order by nick) from agit_v2.seats where room=r.id)) || case when op='read' and args->>'version'=r.version::text then '{}'::jsonb else r.doc end;
end $$;
revoke all on function public.agit_v2_call(text,uuid,uuid,jsonb) from public;
grant execute on function public.agit_v2_call(text,uuid,uuid,jsonb) to anon,authenticated;

