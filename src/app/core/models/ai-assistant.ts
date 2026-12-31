import { AttendanceEntry } from './attendance';
import { TimetableClassDay, TimetableRequirement } from './timetable';

// One message of the conversation with the AI assistant.
export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;

  // What the assistant prepared with this answer (nothing is saved yet).
  drafts?: AiAttendanceDraft[];
}

// The attendance of one section, prepared by the assistant from the names the
// user gave. The user checks it in the chat and saves it: POST /api/attendance.
export interface AiAttendanceDraft {
  date: string;
  class_ar: string;
  class_en: string;
  section_ar: string;
  section_en: string;
  absent: { ar: string; en: string }[];
  present_count: number;
  entries: AttendanceEntry[];

  // Set by the chat. No state: not saved.
  state?: 'saving' | 'saved';
  error?: string;
}

// The answer of POST /ask (the parts the chat uses).
export interface AiAnswer {
  answer: string;
  actions: AiAttendanceDraft[];
}


// POST /timetable/suggest: what is missing before a timetable can be generated.
// The assistant saves nothing: the admin approves it on the Timetable page.
export interface TimetableSuggestion {

  // Every class, also the ones without a suggestion: the save replaces all.
  days: TimetableClassDay[];

  classes: { classId: number; requirements: TimetableRequirement[] }[];

  reasonAr: string;
  reasonEn: string;

  // The teacher closest to their limit (periods a week).
  busiestTeacher: { nameAr: string; nameEn: string; periods: number; available: number };

  // Subjects whose periods differ between the sections of a class: only when a
  // teacher would have too many otherwise.
  unequalSubjects: number;

  // Teachers who still have too many periods.
  overloadedTeachers: number;

  // Classes the admin already completed, and classes that have no teachers yet.
  keptClasses: number;
  skippedClasses: number;
}

// There is nothing to suggest, and why.
export interface TimetableSuggestionError {
  error: string;
  message: string;
  message_ar: string;
}
