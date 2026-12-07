import readingCopy from "../../assessments/reading-copy.ko.json";
import type {AssessmentDefinition,AssessmentQuestion,AssessmentScale} from "./assessments";

type TextCopy={source:string;text:string};
type ScaleCopy={source:string[];labels:string[]};
type QuestionCopy={source:string;text?:string;help?:string;scale?:ScaleCopy};
type TestCopy={instructions?:TextCopy;description?:TextCopy;scale?:ScaleCopy;questions?:Record<string,QuestionCopy>};
const copies=readingCopy as {revision:string;tests:Record<string,TestCopy>};

const usefulText=(value:unknown):value is string=>typeof value==="string"&&value.trim().length>0;
const sameLabels=(a:unknown,b:string[]):a is string[]=>Array.isArray(a)&&a.length===b.length&&a.every((label,index)=>label===b[index]);
const testCopy=(test:AssessmentDefinition)=>copies.tests[`${test.id}@${test.version}`];

function questionCopy(test:AssessmentDefinition,question:AssessmentQuestion){
  const copy=testCopy(test)?.questions?.[question.id];
  return copy?.source===question.text?copy:undefined;
}

function textCopy(copy:TextCopy|undefined,source:string|undefined){
  return typeof source==="string"&&copy?.source===source&&usefulText(copy.text)?copy.text:source;
}

function scaleCopy(copy:ScaleCopy|undefined,scale:AssessmentScale){
  const count=scale.max-scale.min+1;
  return copy&&Number.isInteger(count)&&count>1&&sameLabels(copy.source,scale.labels)
    &&Array.isArray(copy.labels)&&copy.labels.length===count&&copy.labels.every(usefulText)?copy.labels:undefined;
}

// These accessors return display strings only. Source definitions, question
// identities, numeric choices and scoring metadata never receive a merge.
export function readingQuestion(test:AssessmentDefinition,question:AssessmentQuestion):{text:string;help?:string}{
  const copy=questionCopy(test,question);
  const text=!test.clinical&&usefulText(copy?.text)?copy.text:question.text;
  return usefulText(copy?.help)?{text,help:copy.help}:{text};
}

export function readingScaleLabels(test:AssessmentDefinition,question:AssessmentQuestion):string[]{
  const scale=question.scale??test.scale;
  const local=scaleCopy(questionCopy(test,question)?.scale,scale);
  const sharedCopy=testCopy(test)?.scale;
  const shared=scaleCopy(sharedCopy,test.scale)?scaleCopy(sharedCopy,scale):undefined;
  return [...(local??shared??scale.labels)];
}

export function readingInstructions(test:AssessmentDefinition):string|undefined{
  return textCopy(testCopy(test)?.instructions,test.instructions);
}

export function readingDescription(test:AssessmentDefinition):string{
  return textCopy(testCopy(test)?.description,test.description)??test.description;
}

export function hasReadingCopy(test:AssessmentDefinition):boolean{
  if(!testCopy(test))return false;
  return readingInstructions(test)!==test.instructions||readingDescription(test)!==test.description
    ||test.questions.some(question=>{
      const reading=readingQuestion(test,question);
      return reading.text!==question.text||Boolean(reading.help)
        ||!sameLabels(readingScaleLabels(test,question),(question.scale??test.scale).labels);
    });
}
