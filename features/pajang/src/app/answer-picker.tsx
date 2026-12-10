import {useState} from "react";
import {I} from "./icons";

// 질문 고르기 — 한 장에 한 질문만 보여 주므로, 지난 답변으로 가는 길은 이 시트
// 하나뿐이다. 날짜와 창(오전·오후)마다 실제 질문 문장을 적어, 어느 질문의
// 답변으로 넘어가는지 누르기 전에 읽을 수 있게 한다.
export type AnswerKind = "balance" | "question" | "mixed";
export type AnswerOption = {
  key: string;
  day: string;
  slot: "am" | "pm";
  title: string;
  kind: AnswerKind;
  count?: number | null;
  own?: boolean;
};
export type AnswerGroup = {day: string; label: string; options: AnswerOption[]};

export const answerKindName = (kind: AnswerKind) =>
  kind === "balance" ? "모두의 선택" : kind === "mixed" ? "선택·질문" : "질문 답변";

type Props = {
  groups: AnswerGroup[];
  day: string;
  slot: "am" | "pm";
  onChoose: (day: string, slot: "am" | "pm", option: AnswerOption) => void;
  onMore: () => void;
  hasMore: boolean;
  busy: boolean;
  loading: boolean;
  firstDay: string;
  lastDay: string;
  onDate: (day: string) => void;
};

export function AnswerPicker({groups, day, slot, onChoose, onMore, hasMore, busy, loading, firstDay, lastDay, onDate}: Props) {
  const [date, setDate] = useState("");
  return <>
    <h2>질문 고르기</h2>
    <p className="sub">보고 싶은 질문을 고르면 그 답변으로 바로 넘어가요.</p>
    <div className="answer-picker">
      {groups.map(group => <div className="answer-picker-group" key={group.day}>
        <p className="answer-picker-day">{group.label}</p>
        {group.options.map(option => {
          const now = option.day === day && option.slot === slot;
          return <button key={option.key} type="button" className={"answer-option" + (now ? " now" : "")}
            data-day={option.day} data-slot={option.slot}
            aria-current={now ? "true" : undefined} onClick={() => onChoose(option.day, option.slot, option)}>
            <span className="answer-option-slot">{option.slot === "am" ? "오전" : "오후"}</span>
            <span className="answer-option-text">
              <strong>{option.title || (option.kind === "balance" ? "선택 질문 보기" : "질문 답변 보기")}</strong>
              <small>{answerKindName(option.kind)}
                {option.count != null ? " · " + option.count + "명 참여" : ""}
                {option.own ? " · 내 답변" : ""}</small>
            </span>
            {now ? <b className="answer-option-now">보는 중</b> : <I n="chevron" s={14}/>}
          </button>;
        })}
      </div>)}
    </div>
    {hasMore ? <button type="button" className="secondary wide answer-more" disabled={busy} onClick={onMore}>
      지난 질문 더 보기<I n="chevron" s={16}/></button> : null}
    <label className="answer-date">
      <span>날짜로 찾기</span>
      <input type="date" aria-label="질문 날짜 선택" min={firstDay} max={lastDay} value={date}
        onChange={event => {setDate(event.target.value); onDate(event.target.value);}}/>
    </label>
    {loading ? <p className="answer-picker-loading" role="status">그날의 질문을 불러오는 중</p> : null}
  </>;
}
