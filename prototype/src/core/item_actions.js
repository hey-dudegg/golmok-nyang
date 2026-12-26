// core/item_actions.js: 시즌 아이템 반응 item_on(언짢게 앉기)·shake_off(몸 털며 벗기) (M26-32 W3, 설계 시즌아이템_설계.md 3장)
// 반응표가 만들어진 뒤에 더한다: REACTION_KEYS(교감·AI 후보)는 behavior.js 가 먼저 만든 배열이라 섞이지 않는다.
// 상자·캣타워 위에서는 agent.react 가 극성(pol -1)에 맞는 그 자리 반응(slotReactSteps)을 대신 쓴다. 말풍선·모자는 장면(sim/wear_scene.js)이 맡는다.
import { ACTIONS, REACTIONS, STEP } from './behavior.js';
import { REACT_META } from './touch_rules.js';

const GRUMPY = { eL: 0.65, eR: 0.65, eye: 0.5, tw: 0.25, twf: 2.4 }; // 귀를 눕히고 꼬리를 탁탁

REACTIONS.item_on = { label: '언짢은 표정', steps: () => [STEP.pose('sit', 6.5, GRUMPY, (a) => { a.lookAtYou = 1; })] };
// 자율 행동 '몸 털기'의 일어서기·털기 두 단계를 그대로 쓰고 앉아서 마무리한다
REACTIONS.shake_off = { label: '싫다옹!', steps: (a) => [...ACTIONS.shake.steps(a, a.r).slice(0, 2), STEP.pose('sit', 1.6, { eL: 0.6, eR: 0.6, eye: 0.6 }, (c) => { c.lookAtYou = 1; })] };
REACT_META.item_on = { pol: -1, emo: 'grumpy' };
REACT_META.shake_off = { pol: -1, emo: 'grumpy' };
