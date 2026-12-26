import { StudentStatus } from '../../../core/models/student';


// The shapes the dashboard components build for themselves (view models).
// The answers of the API are in core/models/dashboard.ts.


// ===== The notices of the Teacher and Parent dashboards =====

// A piece of the second line of a notice: a translation key with its
// params, or a text already in the UI language. The pieces are joined by " · ".
export interface NoticePart {
  key?: string;
  params?: Record<string, string | number>;
  text?: string;
}

// The text link of a notice, and the page it opens.
export interface NoticeLink {
  labelKey: string;
  route: string;
  queryParams?: Record<string, string | number>;
}

// One line of a "يحتاج انتباهك" list built by a dashboard
// (the Teacher and Parent dashboards; the Admin one has app-attention-card).
//   warn  yellow triangle   something to do or finish
//   info  blue circle       something to know, nothing to do here
//   bad   red circle        absent today
export interface DashboardNotice {
  id: string;            // for @for track
  tone: 'warn' | 'info' | 'bad';
  titleKey: string;
  titleParams?: Record<string, string | number>;
  parts: NoticePart[];
  link?: NoticeLink;     // a text link at the end
}


// ===== Student ("معلوماتي") =====
// The Student and Parent dashboards read GET /api/dashboard/.../me
// (core/models/dashboard.ts); this is only the shape of the info card.

export interface StudentInfo {
  studentNumber: string;
  classNameAr: string;
  classNameEn: string;
  sectionNameAr: string;
  sectionNameEn: string;
  studentStatus: StudentStatus;
}
