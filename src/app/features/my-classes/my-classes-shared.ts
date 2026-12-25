import { SubjectPlan } from '../../core/models/subject-plan';
import { StatusBadgeTone } from '../../shared/components/status-badge/status-badge';

import { MyPlanStatus } from './my-class';


// =========================
// Shared helpers of the "My classes" section
// (the cards page and the assessments page)
// =========================


// The plan state of a subject. 'none' = the administration has not made the plan yet.
export function myPlanStatus(plan: SubjectPlan | null): MyPlanStatus {

  if (!plan) {
    return 'none';
  }

  return plan.isComplete ? 'ready' : 'incomplete';
}


// The words, the icon and the colour of each state.
export interface MyPlanBadge {
  tone: StatusBadgeTone;
  icon: string | null;
  labelKey: string;
}

export const MY_PLAN_BADGE: Record<MyPlanStatus, MyPlanBadge> = {
  ready: {
    tone: 'ok',
    icon: 'check_circle',
    labelKey: 'MY_CLASSES.PLAN_STATUS.READY',
  },
  incomplete: {
    tone: 'warn',
    icon: 'warning_amber',
    labelKey: 'MY_CLASSES.PLAN_STATUS.INCOMPLETE',
  },
  none: {
    tone: 'neutral',
    icon: null,
    labelKey: 'MY_CLASSES.PLAN_STATUS.NONE',
  },
};
