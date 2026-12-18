-- 파장 문장 점검(2026-12-10): 보조용언 띄어쓰기 수정분을 운영 데이터에 반영한다.
-- 저장소 원본: features/pajang/content/balance-365.json · personality-emotion.json
-- 띄어쓰기만 바뀌었고 문항 ID·선택지 수·채점 기준은 그대로다.
-- 이미 반영된 환경에서는 아무 행도 바뀌지 않으며, 예상과 다른 값이면 예외로 멈춘다.
set local lock_timeout='5s';

do $copy$
declare changed integer;
begin
  -- 1) 밸런스 365 문항·선택지
  update pajang_private.balance_catalog
     set prompt = '상대가 나를 집까지 데려다 주겠다고 한다. 나는?', revision = revision + 1
   where question_index = 246 and prompt = '상대가 나를 집까지 데려다주겠다고 한다. 나는?';
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.balance_catalog
        where question_index = 246 and prompt = '상대가 나를 집까지 데려다 주겠다고 한다. 나는?') then
    raise exception '밸런스 246 질문 문구가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.balance_catalog
     set choices = array['한 번만 봐 주고 말한다','관계를 정리한다','약속에 우선순위를 묻는다']::text[], revision = revision + 1
   where question_index = 255 and choices = array['한 번만 봐주고 말한다','관계를 정리한다','약속에 우선순위를 묻는다']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.balance_catalog
        where question_index = 255 and choices = array['한 번만 봐 주고 말한다','관계를 정리한다','약속에 우선순위를 묻는다']::text[]) then
    raise exception '밸런스 255 선택지가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.balance_catalog
     set choices = array['경험','시간','해 보지 못한 도전']::text[], revision = revision + 1
   where question_index = 345 and choices = array['경험','시간','해보지 못한 도전']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.balance_catalog
        where question_index = 345 and choices = array['경험','시간','해 보지 못한 도전']::text[]) then
    raise exception '밸런스 345 선택지가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.balance_catalog
     set choices = array['구체적으로 말한다','괜찮다고만 한다','그때그때 알려 주겠다고 한다']::text[], revision = revision + 1
   where question_index = 364 and choices = array['구체적으로 말한다','괜찮다고만 한다','그때그때 알려주겠다고 한다']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.balance_catalog
        where question_index = 364 and choices = array['구체적으로 말한다','괜찮다고만 한다','그때그때 알려 주겠다고 한다']::text[]) then
    raise exception '밸런스 364 선택지가 예상과 달라 멈춥니다';
  end if;

  -- 2) 오늘의 질문(성격·감정 936문항) 중 바뀐 15문항
  update pajang_private.personality_question_catalog
     set samples = array['혼자 만족했다면 크게 신경 안 써요.','조금 서운해서 내가 한 일을 말해요.','다음에는 결과를 잘 보여 주고 싶어요.']::text[]
   where id = 20507 and samples = array['혼자 만족했다면 크게 신경 안 써요.','조금 서운해서 내가 한 일을 말해요.','다음에는 결과를 잘 보여주고 싶어요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20507 and samples = array['혼자 만족했다면 크게 신경 안 써요.','조금 서운해서 내가 한 일을 말해요.','다음에는 결과를 잘 보여 주고 싶어요.']::text[]) then
    raise exception '질문 20507 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set prompt = '실망한 마음을 가까운 사람에게 어느 정도 보여 주는 편인가요?'
   where id = 20542 and prompt = '실망한 마음을 가까운 사람에게 어느 정도 보여주는 편인가요?';
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20542 and prompt = '실망한 마음을 가까운 사람에게 어느 정도 보여 주는 편인가요?') then
    raise exception '질문 20542 문구가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['어떤 점이 재미있는지 물어봐요.','친구가 보여 주는 사진을 함께 봐요.','그 취미를 시작한 계기가 궁금해요.']::text[]
   where id = 20554 and samples = array['어떤 점이 재미있는지 물어봐요.','친구가 보여주는 사진을 함께 봐요.','그 취미를 시작한 계기가 궁금해요.']::text[];
  get diagnostics changed = row_count;
  -- Some installations no longer have 20554. A copy migration cannot bring back a removed question.
  if changed = 0 and exists (select from pajang_private.personality_question_catalog where id = 20554)
     and not exists (select from pajang_private.personality_question_catalog
        where id = 20554 and samples = array['어떤 점이 재미있는지 물어봐요.','친구가 보여 주는 사진을 함께 봐요.','그 취미를 시작한 계기가 궁금해요.']::text[]) then
    raise exception '질문 20554 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['도움을 받을 사람이 많아서 다행이에요.','제 말이 도움이 안 됐나 궁금해져요.','다른 사람의 생각도 들어 보고 싶어져요.']::text[]
   where id = 20567 and samples = array['도움을 받을 사람이 많아서 다행이에요.','제 말이 도움이 안 됐나 궁금해져요.','다른 사람의 생각도 들어보고 싶어져요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20567 and samples = array['도움을 받을 사람이 많아서 다행이에요.','제 말이 도움이 안 됐나 궁금해져요.','다른 사람의 생각도 들어 보고 싶어져요.']::text[]) then
    raise exception '질문 20567 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set prompt = '친구가 해결책 없이 들어 주기만 해 달라고 하면 어떻게 반응하나요?'
   where id = 20569 and prompt = '친구가 해결책 없이 들어주기만 해 달라고 하면 어떻게 반응하나요?';
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20569 and prompt = '친구가 해결책 없이 들어 주기만 해 달라고 하면 어떻게 반응하나요?') then
    raise exception '질문 20569 문구가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['내가 못 본 해결 방법을 알려 주면 좋아요.','결정할 때까지 기다려 주면 좋아요.','작은 일 하나를 대신 맡아 주면 좋아요.']::text[]
   where id = 20589 and samples = array['내가 못 본 해결 방법을 알려주면 좋아요.','결정할 때까지 기다려주면 좋아요.','작은 일 하나를 대신 맡아주면 좋아요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20589 and samples = array['내가 못 본 해결 방법을 알려 주면 좋아요.','결정할 때까지 기다려 주면 좋아요.','작은 일 하나를 대신 맡아 주면 좋아요.']::text[]) then
    raise exception '질문 20589 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['확신을 나눠 주는 것 같아 힘이 나요.','내 상황을 조금 더 들어 주면 좋겠어요.','말보다 함께 있어 준다는 점이 고마워요.']::text[]
   where id = 20594 and samples = array['확신을 나눠 주는 것 같아 힘이 나요.','내 상황을 조금 더 들어주면 좋겠어요.','말보다 함께 있어 준다는 점이 고마워요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20594 and samples = array['확신을 나눠 주는 것 같아 힘이 나요.','내 상황을 조금 더 들어 주면 좋겠어요.','말보다 함께 있어 준다는 점이 고마워요.']::text[]) then
    raise exception '질문 20594 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['옆에서 조용히 기다려 주는 역할이에요.','필요할 때 함께 질문해 주는 역할이에요.','끝난 뒤 이야기를 들어 주는 역할이에요.']::text[]
   where id = 20600 and samples = array['옆에서 조용히 기다려주는 역할이에요.','필요할 때 함께 질문해 주는 역할이에요.','끝난 뒤 이야기를 들어주는 역할이에요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20600 and samples = array['옆에서 조용히 기다려 주는 역할이에요.','필요할 때 함께 질문해 주는 역할이에요.','끝난 뒤 이야기를 들어 주는 역할이에요.']::text[]) then
    raise exception '질문 20600 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set prompt = '진행 중인 모임에 새 사람이 들어오면 어떤 정보를 먼저 알려 주나요?'
   where id = 20628 and prompt = '진행 중인 모임에 새 사람이 들어오면 어떤 정보를 먼저 알려주나요?';
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20628 and prompt = '진행 중인 모임에 새 사람이 들어오면 어떤 정보를 먼저 알려 주나요?') then
    raise exception '질문 20628 문구가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['구체적인 예시를 들어 주면 좋아요.','중요한 것부터 몇 가지만 말해 주면 좋아요.','생각해 볼 질문으로 알려 주면 좋아요.']::text[]
   where id = 20629 and samples = array['구체적인 예시를 들어주면 좋아요.','중요한 것부터 몇 가지만 말해주면 좋아요.','생각해 볼 질문으로 알려주면 좋아요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20629 and samples = array['구체적인 예시를 들어 주면 좋아요.','중요한 것부터 몇 가지만 말해 주면 좋아요.','생각해 볼 질문으로 알려 주면 좋아요.']::text[]) then
    raise exception '질문 20629 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set prompt = '처음 하는 사람에게 공동 작업을 설명할 때 무엇을 먼저 보여 주나요?'
   where id = 20648 and prompt = '처음 하는 사람에게 공동 작업을 설명할 때 무엇을 먼저 보여주나요?';
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20648 and prompt = '처음 하는 사람에게 공동 작업을 설명할 때 무엇을 먼저 보여 주나요?') then
    raise exception '질문 20648 문구가 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['직접 하는 모습을 보여 주고 설명해요.','동료가 해 보면서 질문하도록 해요.','쉽게 참고할 수 있는 메모를 만들어요.']::text[]
   where id = 20668 and samples = array['직접 하는 모습을 보여주고 설명해요.','동료가 해 보면서 질문하도록 해요.','쉽게 참고할 수 있는 메모를 만들어요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20668 and samples = array['직접 하는 모습을 보여 주고 설명해요.','동료가 해 보면서 질문하도록 해요.','쉽게 참고할 수 있는 메모를 만들어요.']::text[]) then
    raise exception '질문 20668 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['내가 놓친 사실을 구체적으로 짚는 말이에요.','내 행동이 끼친 영향을 알려 주는 말이에요.','바로 바꿔 볼 수 있는 방법이 담긴 말이에요.']::text[]
   where id = 20705 and samples = array['내가 놓친 사실을 구체적으로 짚는 말이에요.','내 행동이 끼친 영향을 알려주는 말이에요.','바로 바꿔 볼 수 있는 방법이 담긴 말이에요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20705 and samples = array['내가 놓친 사실을 구체적으로 짚는 말이에요.','내 행동이 끼친 영향을 알려 주는 말이에요.','바로 바꿔 볼 수 있는 방법이 담긴 말이에요.']::text[]) then
    raise exception '질문 20705 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['내가 쓴 시간과 노력을 알아주면 좋아요.','다음에 서로 편하게 도움을 주고받고 싶어요.','도움이 어떻게 쓰였는지 알려 주면 좋아요.']::text[]
   where id = 20712 and samples = array['내가 쓴 시간과 노력을 알아주면 좋아요.','다음에 서로 편하게 도움을 주고받고 싶어요.','도움이 어떻게 쓰였는지 알려주면 좋아요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20712 and samples = array['내가 쓴 시간과 노력을 알아주면 좋아요.','다음에 서로 편하게 도움을 주고받고 싶어요.','도움이 어떻게 쓰였는지 알려 주면 좋아요.']::text[]) then
    raise exception '질문 20712 예시 답변이 예상과 달라 멈춥니다';
  end if;
  update pajang_private.personality_question_catalog
     set samples = array['처음과 지금의 차이를 보여 주는 기록이에요.','빠지지 않고 참여한 날들이에요.','과정에서 느낀 변화와 배운 점이에요.']::text[]
   where id = 20714 and samples = array['처음과 지금의 차이를 보여주는 기록이에요.','빠지지 않고 참여한 날들이에요.','과정에서 느낀 변화와 배운 점이에요.']::text[];
  get diagnostics changed = row_count;
  if changed = 0 and not exists (select from pajang_private.personality_question_catalog
        where id = 20714 and samples = array['처음과 지금의 차이를 보여 주는 기록이에요.','빠지지 않고 참여한 날들이에요.','과정에서 느낀 변화와 배운 점이에요.']::text[]) then
    raise exception '질문 20714 예시 답변이 예상과 달라 멈춥니다';
  end if;
end
$copy$;

-- 확인: 바뀐 행이 새 문구로 남아 있는지 본다.
select '밸런스 255' as 확인, choices from pajang_private.balance_catalog where question_index=255
union all
select '질문 20600', samples from pajang_private.personality_question_catalog where id=20600;
