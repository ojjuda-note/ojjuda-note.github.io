-- 관리자가 학습에 쓰이는 사진을 직접 넣고 지울 수 있게 한다.
-- 추가: 관리자 승인 상태로 바로 넣어 focus_reference.learned_recipes()/focus_style_recipes()에 즉시 반영한다.
-- 삭제: 승인·대기 행을 지워 학습 레시피에서 즉시 뺀다(focus_detail은 집계 트리거가 합계도 되돌린다).
-- 공식 362장은 앱에 구워져 있으므로 제외 목록에 기록만 하고, 다음 재학습·빌드 때 반영한다.
begin;

alter table focus_reference.submissions
    add column source text not null default 'app' check (source in ('app','admin')),
    add column note text,
    add column created_by uuid;

-- 사진을 직접 넣는 관리자 RPC. 앱과 같은 구도·색감 설명(look)을 그대로 받는다.
create function focus_reference.admin_add(
    p_scene text,p_look jsonb,p_photo text,p_note text default null,p_luma integer default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    jpg bytea;
    note text := nullif(btrim(coalesce(p_note,'')),'');
    new_id uuid := gen_random_uuid();
    admin uuid := auth.uid();
    decided timestamptz := now();
begin
    perform focus_reference.assert_admin();
    if p_scene is null or p_scene not in ('color','portrait','full','horizon','layout') then
        raise sqlstate '22023' using message='invalid scene';
    end if;
    if not focus_reference.valid_look(p_look,p_scene) then
        raise sqlstate '22023' using message='invalid reference look';
    end if;
    if note is not null and char_length(note) > 120 then
        raise sqlstate '22023' using message='note too long';
    end if;
    if p_luma is not null and p_luma not between 0 and 255 then
        raise sqlstate '22023' using message='invalid luma';
    end if;
    if p_photo is null or p_photo !~ '^[A-Za-z0-9+/]+={0,2}$' or octet_length(p_photo) not between 172 and 524288 then
        raise sqlstate '22023' using message='invalid review photo';
    end if;
    jpg := decode(p_photo,'base64');
    -- 앱에서 올라오는 사진과 같은 JPEG 검사(크기·해상도·메타데이터)를 통과해야 한다.
    if focus_detail.preview_size(jpg) is null then
        raise sqlstate '22023' using message='invalid JPEG';
    end if;
    insert into focus_reference.submissions(
        id,owner_hash,scene,look,luma,photo,status,decided_at,source,note,created_by
    ) values (
        new_id,sha256(convert_to('admin:'||coalesce(admin::text,''),'UTF8')),
        p_scene,p_look,p_luma,jpg,'approved',decided,'admin',note,admin
    );
    return jsonb_build_object('id',new_id,'status','approved','scene',p_scene,
        'source','admin','decided_at',decided);
end;
$$;

-- 승인 사진을 지우면 focus_reference.learned_recipes()와 focus_style_recipes()에서 즉시 빠진다.
create function focus_reference.admin_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare removed focus_reference.submissions%rowtype;
begin
    perform focus_reference.assert_admin();
    if p_id is null then raise sqlstate '22023' using message='invalid photo'; end if;
    delete from focus_reference.submissions where id = p_id returning * into removed;
    if not found then raise sqlstate 'PT404' using message='photo unavailable'; end if;
    return jsonb_build_object('id',removed.id,'status',removed.status,'deleted',true);
end;
$$;

-- 수동 보정 사진을 지우면 detail_aggregate 트리거가 승인 합계도 함께 되돌린다.
create function focus_detail.admin_delete(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare removed focus_detail.submissions%rowtype;
begin
    perform focus_detail.assert_admin();
    if p_id is null then raise sqlstate '22023' using message='invalid photo'; end if;
    delete from focus_detail.submissions where id = p_id returning * into removed;
    if not found then raise sqlstate 'PT404' using message='photo unavailable'; end if;
    return jsonb_build_object('id',removed.id,'status',removed.status,'deleted',true);
end;
$$;

-- 승인 목록에 어디서 들어온 사진인지(앱·관리자)와 메모를 함께 보여 준다.
create or replace function focus_reference.approved() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
    perform focus_reference.assert_admin();
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', id, 'scene', scene, 'look', look, 'luma', luma,
            'created_at', created_at, 'decided_at', decided_at, 'has_photo', photo is not null,
            'source', source, 'note', note
        ) order by decided_at desc, id)
        from focus_reference.submissions where status='approved'
    ), '[]'::jsonb);
end;
$$;

create function public.focus_reference_admin_add(
    p_scene text,p_look jsonb,p_photo text,p_note text default null,p_luma integer default null
) returns jsonb language sql set search_path = '' as $$
    select focus_reference.admin_add(p_scene,p_look,p_photo,p_note,p_luma)
$$;

create function public.focus_reference_admin_delete(p_id uuid) returns jsonb
language sql set search_path = '' as $$ select focus_reference.admin_delete(p_id) $$;

create function public.focus_detail_admin_delete(p_id uuid) returns jsonb
language sql set search_path = '' as $$ select focus_detail.admin_delete(p_id) $$;

revoke all on function
    focus_reference.admin_add(text,jsonb,text,text,integer), focus_reference.admin_delete(uuid),
    focus_detail.admin_delete(uuid), focus_reference.approved(),
    public.focus_reference_admin_add(text,jsonb,text,text,integer),
    public.focus_reference_admin_delete(uuid), public.focus_detail_admin_delete(uuid)
from public, anon, authenticated, service_role;
grant execute on function focus_reference.approved() to authenticated;

grant execute on function
    public.focus_reference_admin_add(text,jsonb,text,text,integer),
    public.focus_reference_admin_delete(uuid), public.focus_detail_admin_delete(uuid)
to authenticated;
-- 공개 랩퍼는 security invoker라 안쪽 함수 실행 권한이 필요하다. 안쪽 함수는 is_admin()을 직접 검사한다.
grant execute on function
    focus_reference.admin_add(text,jsonb,text,text,integer), focus_reference.admin_delete(uuid),
    focus_detail.admin_delete(uuid)
to authenticated;

-- 공식 362장은 앱 기초 모델에 들어 있어 지금은 지울 수 없다.
-- 관리자가 숨긴 항목을 기록해 두고, 관리자 화면에서 바로 감추며 다음 재학습·빌드에 반영한다.
create table public.focus_study_exclusions (
    type text not null check (type in ('photo','venue','campaign')),
    name text not null check (char_length(name) between 1 and 200),
    author text,
    note text check (note is null or char_length(note) <= 120),
    created_by uuid,
    created_at timestamptz not null default now(),
    primary key (type,name)
);
alter table public.focus_study_exclusions enable row level security;
revoke all on public.focus_study_exclusions from public, anon, authenticated, service_role;

create function public.focus_study_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
    return coalesce((
        select jsonb_agg(jsonb_build_object(
            'type',type,'name',name,'author',author,'note',note,'created_at',created_at
        ) order by created_at, type, name)
        from public.focus_study_exclusions
    ),'[]'::jsonb);
end;
$$;

create function public.focus_study_admin_exclude(
    p_type text,p_name text,p_author text default null,p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare row public.focus_study_exclusions%rowtype;
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
    if p_type is null or p_type not in ('photo','venue','campaign') or p_name is null
        or char_length(p_name) not between 1 and 200 then
        raise sqlstate '22023' using message='invalid study photo';
    end if;
    insert into public.focus_study_exclusions as target(type,name,author,note,created_by)
        values(p_type,p_name,nullif(btrim(coalesce(p_author,'')),''),
            nullif(btrim(coalesce(p_note,'')),''),auth.uid())
        on conflict (type,name) do update set
            author=coalesce(excluded.author,target.author),
            note=coalesce(excluded.note,target.note)
        returning * into row;
    return jsonb_build_object('type',row.type,'name',row.name,'excluded',true);
end;
$$;

create function public.focus_study_admin_include(p_type text,p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
    if p_type is null or p_name is null then raise sqlstate '22023' using message='invalid study photo'; end if;
    delete from public.focus_study_exclusions where type=p_type and name=p_name;
    return jsonb_build_object('type',p_type,'name',p_name,'excluded',false);
end;
$$;

revoke all on function public.focus_study_admin_list(), public.focus_study_admin_exclude(text,text,text,text),
    public.focus_study_admin_include(text,text) from public, anon, authenticated, service_role;
grant execute on function public.focus_study_admin_list(), public.focus_study_admin_exclude(text,text,text,text),
    public.focus_study_admin_include(text,text) to authenticated;

-- 출시·테스터 현황판: 정적 스냅샷 대신 관리자 화면(웹·앱)이 서버에서 같은 내용을 읽는다.
create table public.launch_board_state (
    id text primary key default 'default' check (id='default'),
    state jsonb not null,
    updated_at timestamptz not null default now(),
    updated_by uuid
);
alter table public.launch_board_state enable row level security;
revoke all on public.launch_board_state from public, anon, authenticated, service_role;

create table public.launch_board_checks (
    name text primary key check (char_length(name) between 1 and 40),
    done boolean not null default false,
    updated_at timestamptz not null default now(),
    updated_by uuid
);
alter table public.launch_board_checks enable row level security;
revoke all on public.launch_board_checks from public, anon, authenticated, service_role;

create function public.launch_board_assert_admin() returns void language plpgsql set search_path='' as $$
begin
    if public.is_admin() is not true then raise sqlstate '42501' using message='administrator required'; end if;
end;
$$;

create function public.launch_board_read() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
    perform public.launch_board_assert_admin();
    return jsonb_build_object(
        'state', (select state from public.launch_board_state where id='default'),
        'updated_at', (select updated_at from public.launch_board_state where id='default'),
        'checks', coalesce((select jsonb_object_agg(name,done) from public.launch_board_checks),'{}'::jsonb)
    );
end;
$$;

create function public.launch_board_write(p_state jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
    perform public.launch_board_assert_admin();
    if p_state is null or jsonb_typeof(p_state) is distinct from 'object' or pg_column_size(p_state) > 65536 then
        raise sqlstate '22023' using message='invalid launch board state';
    end if;
    if jsonb_typeof(p_state->'metrics') is distinct from 'array'
        or jsonb_typeof(p_state->'apps') is distinct from 'array'
        or jsonb_typeof(p_state->'checks') is distinct from 'array' then
        raise sqlstate '22023' using message='invalid launch board state';
    end if;
    if jsonb_array_length(p_state->'apps') > 20 or jsonb_array_length(p_state->'checks') > 40 then
        raise sqlstate '22023' using message='invalid launch board state';
    end if;
    insert into public.launch_board_state as target(id,state,updated_at,updated_by)
        values('default',p_state,now(),auth.uid())
        on conflict (id) do update set state=excluded.state, updated_at=excluded.updated_at, updated_by=excluded.updated_by;
    return jsonb_build_object('updated_at',(select updated_at from public.launch_board_state where id='default'));
end;
$$;

create function public.launch_board_check_set(p_name text,p_done boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
    perform public.launch_board_assert_admin();
    if p_name is null or char_length(p_name) not between 1 and 40 or p_done is null then
        raise sqlstate '22023' using message='invalid checklist item';
    end if;
    insert into public.launch_board_checks as target(name,done,updated_at,updated_by)
        values(p_name,p_done,now(),auth.uid())
        on conflict (name) do update set done=excluded.done, updated_at=excluded.updated_at, updated_by=excluded.updated_by;
    return jsonb_build_object('name',p_name,'done',p_done);
end;
$$;

revoke all on function public.launch_board_assert_admin(), public.launch_board_read(), public.launch_board_write(jsonb),
    public.launch_board_check_set(text,boolean) from public, anon, authenticated, service_role;
grant execute on function public.launch_board_read(), public.launch_board_write(jsonb),
    public.launch_board_check_set(text,boolean) to authenticated;

-- 2026-12-11 오후 현황 시드. 이후에는 관리자 화면에서 고친 내용이 이 값 대신 쓰인다.
insert into public.launch_board_state(id,state) values ('default', $json$
{"snapshot_at":"2026-12-11T16:40:00+09:00",
 "metrics":[
  {"label":"공통 테스터 풀","value":"35명","note":"목록 20명 + 3개 목록 15명 · /tester/ 5분 자동 감시"},
  {"label":"앱별 목표","value":"12명 · 14일","note":"프로덕션 신청 조건"},
  {"label":"업로드 키 재설정","value":"4건 접수","note":"포커스·별보기·수명시계·아지트 · 12-12 19:04~19:26 유효"}
 ],
 "apps":[
  {"name":"파장","badge":"비공개 테스트","kind":"","blocked":false,"package":"kr.ojjuda.pajang","chips":["웹 v178+","Play 4 (1.1.2)","테스터 풀 35명"],
   "desc":"웹 v178+ 반영과 옛 사진(81MB)·질문 890개 정리를 마쳤습니다. Play 4 (1.1.2)는 서명·업로드가 남았습니다.",
   "tasks":[{"text":"업로드 키스토어 확인 또는 키 재설정 필요","action":true},{"text":"옵트인 테스터 12명·14일 채우기"},{"text":"네이버 색인 미확인"}]},
  {"name":"공원","badge":"비공개 테스트","kind":"","blocked":false,"package":"kr.ojjuda.park","chips":["웹 1.19.35","글라스 v1.4.6","Play 4 (1.1.2)"],
   "desc":"웹 1.19.35(위치 분리·자동 태그·320px 겹침 수정)까지 배포했습니다. Play 빌드는 서명·업로드 대기입니다.",
   "tasks":[{"text":"업로드 키스토어 확인 또는 키 재설정 필요","action":true},{"text":"옵트인 테스터 12명·14일 채우기"},{"text":"네이버 색인 미확인"}]},
  {"name":"수명시계","badge":"게시 완료","kind":"published","blocked":false,"package":"kr.ojjuda.lifetime","chips":["Play 3 (1.0.1)","이의제기 승인 종결","새 키 12-12 19:15"],
   "desc":"3 (1.0.1) 비공개 테스트 게시와 이의제기 승인이 모두 끝났습니다. 새 업로드 키는 12-12 19:15부터 유효합니다.",
   "tasks":[{"text":"옵트인 링크로 들어온 테스터가 14일을 채워야 합니다"}]},
  {"name":"별보기","badge":"게시 완료","kind":"published","blocked":false,"package":"kr.ojjuda.star","chips":["Play 3 (1.0.1)","테스터 풀 35명","새 키 12-12 19:12"],
   "desc":"3 (1.0.1) 비공개 테스트 게시와 35명 풀 옵트인 링크가 열려 있습니다. 새 업로드 키는 12-12 19:12부터 유효합니다.",
   "tasks":[{"text":"옵트인 링크로 들어온 테스터가 14일을 채워야 합니다"}]},
  {"name":"포커스","badge":"비공개 테스트","kind":"","blocked":false,"package":"kr.framenote.camera.studio","chips":["소스 0.16.53","관리자 0.9.1","새 키 12-12 19:04"],
   "desc":"0.16.53 인물 명암 학습값 반영. 관리자 학습 사진 추가·삭제와 90일 보관 정책까지 넣었습니다.",
   "tasks":[{"text":"12-12 19:04 새 키 유효 후 .aab 업로드","action":true}]},
  {"name":"아지트","badge":"한국 반영 대기","kind":"warning","blocked":true,"package":"kr.ojjuda.agit","chips":["웹 0.80.23-beta","스토어 404 · 12-10 회신","새 키 12-12 19:26"],"warn":[1],
   "desc":"한국 복구 메일 후 콘솔 제한됨·스토어 404가 남아 어젯밤 Play팀에 회신했습니다. 옛페이지 정리·단축주소 연결은 완료됐습니다.",
   "tasks":[{"text":"Google Play팀(5-7668000041447) 회신 답장 대기","action":true},{"text":"12-12 19:26 새 키 유효 후 4 (1.1.2) 업로드","action":true}]}
 ],
 "checks":[
  {"name":"keystore","title":"새 업로드 키 유효 전환 후 .aab 업로드","detail":"포커스·별보기·수명시계·아지트 · 12-12 19:04~19:26 이후 (파장·공원 키 확인 필요)"},
  {"name":"agit-appeal","title":"아지트 한국 제한 해제 Google Play팀 답장 확인","detail":"12-10 22:19 회신 발송 완료 · 스토어 404 해제 대기"},
  {"name":"focus-sql","title":"포커스 학습 사진 90일 보관 DB SQL 실행","detail":"12-11 적용 완료 · 승인 사진은 90일 뒤 사진만 지우고 학습값은 유지"},
  {"name":"naver-index","title":"네이버 서치어드바이저 색인 확인","detail":"네이버 로그인 복구 후 /park/ · /pajang/"}
 ]
}
$json$::jsonb)
on conflict (id) do nothing;

insert into public.launch_board_checks(name,done) values ('keystore',false),('agit-appeal',false)
on conflict (name) do nothing;
insert into public.launch_board_checks(name,done) values ('focus-sql',true),('naver-index',false)
on conflict (name) do nothing;

notify pgrst, 'reload schema';
commit;
