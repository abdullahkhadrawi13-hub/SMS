import { Component, computed, inject, OnInit } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';


import { TeacherGradesRow } from '../../../../core/models/dashboard';
import { AttendanceAccessService } from '../../../../core/services/attendance-access';
import { DashboardService } from '../../../../core/services/dashboard';
import { Language } from '../../../../core/services/language';
import { NumbersStrip, NumbersStripItem } from '../../../../shared/components/numbers-strip/numbers-strip';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { StateCard } from '../../../../shared/components/state-card/state-card';
import { pluralKey } from '../../../../shared/utils/plural';

import { QuickTasks } from '../../shared/quick-tasks/quick-tasks';
import { attendanceProgress, todayText } from '../../shared/today';
import { TodayAttendanceCard } from '../../shared/today-attendance-card/today-attendance-card';
import { NoticesCard } from '../../shared/notices-card/notices-card';
import { CurrentTermCard } from '../../shared/current-term-card/current-term-card';
import { TeacherGradesCard } from '../teacher-grades-card/teacher-grades-card';
import { DashboardNotice, NoticePart } from '../../shared/dashboard.models';
import { dashboardLoader } from '../../shared/dashboard-loader';
import {
  groupSectionsByClass,
  MAX_NAMED_SECTIONS,
  joinNames,
  sectionName,
  uniqueSections,
} from '../../shared/dashboard-names';
import { sectionsInState } from '../../shared/today-sections';


// The "missing marks" notice names this many sheets, then "+9": before the
// final exam every sheet is missing marks, and the card beside it lists all.
const MAX_MISSING_LINES = 3;


// The Teacher dashboard (spec: "SMS — مواصفات تصميم الكحلي والذهبي" → لوحة التحكم):
// main column  = my grades this term, then the numbers strip;
// side column  = needs your attention, then the current term.
//
// The attendance officer (AttendanceAccessService.canRecord, already loaded
// by the layout from GET /api/attendance/my-access) also gets:
//   - the shared "حضور اليوم" card at the top of the main column,
//   - "تسجيل الحضور" as the primary button ("إدخال العلامات" becomes secondary),
//   - the attendance lines first in "يحتاج انتباهك".
//
// Everything comes from one request: GET /api/dashboard/teacher/me
// (its "today" is filled for the attendance officer only).
@Component({
  selector: 'app-teacher-dashboard',
  imports: [
    TranslatePipe,
    PageHeader,
    StateCard,
    TodayAttendanceCard,
    NumbersStrip,
    NoticesCard,
    QuickTasks,
    CurrentTermCard,
    TeacherGradesCard,
  ],
  templateUrl: './teacher-dashboard.html',
  // The page layout shared by the Teacher, Student and Parent dashboards.
  styleUrl: '../../shared/dashboard-page.css',
})
export class TeacherDashboard implements OnInit {

  private readonly dashboardService = inject(DashboardService);
  private readonly language = inject(Language);
  private readonly attendanceAccess = inject(AttendanceAccessService);

  readonly loader = dashboardLoader(() => this.dashboardService.getTeacherMe());

  private readonly rows = computed(() => this.loader.data()?.rows ?? []);

  // The teacher is the attendance officer.
  // (The API sends "today" to the officer only, so it also says so when
  // my-access is not here yet.)
  readonly isOfficer = computed(() =>
    this.attendanceAccess.canRecord() || !!this.loader.data()?.today
  );

  private readonly isArabic = computed(
    () => this.language.currentDirection() === 'rtl'
  );


  // "الخميس، 31/12/2026"
  readonly todayText = computed(() => todayText(this.isArabic()));

  readonly progress = computed(() => attendanceProgress(this.loader.data()?.today ?? null));


  // ===== The numbers strip =====

  readonly numbers = computed<NumbersStripItem[]>(() => {
    const isArabic = this.isArabic();
    const rows = this.rows();
    const classCount = this.loader.data()?.classCount ?? 0;

    // A section with two subjects is two rows: its students count once.
    const sections = uniqueSections(rows);

    const subjects = [...new Set(rows.map(row => isArabic ? row.subjectNameAr : row.subjectNameEn))];
    const students = sections.reduce((total, row) => total + row.studentCount, 0);
    const assessments = rows.reduce((total, row) => total + row.assessmentCount, 0);

    return [
      {
        labelKey: 'DASHBOARD.TEACHER.NUMBERS.SECTIONS',
        value: sections.length,
        captionKey: pluralKey('DASHBOARD.TEACHER.NUMBERS.IN_CLASSES', classCount),
        captionParams: { count: classCount },
      },
      {
        labelKey: 'DASHBOARD.TEACHER.NUMBERS.SUBJECTS',
        value: subjects.length,
        captionText: joinNames(subjects, isArabic),
      },
      {
        labelKey: 'DASHBOARD.TEACHER.NUMBERS.STUDENTS',
        value: students,
        captionKey: 'DASHBOARD.TEACHER.NUMBERS.STUDENTS_CAPTION',
      },
      {
        labelKey: 'DASHBOARD.TEACHER.NUMBERS.ASSESSMENTS',
        value: assessments,
        captionKey: 'DASHBOARD.TEACHER.NUMBERS.ASSESSMENTS_CAPTION',
      },
    ];
  });


  // ===== Needs your attention =====

  readonly notices = computed<DashboardNotice[]>(() => {
    const isArabic = this.isArabic();
    const notices: DashboardNotice[] = [];

    // The attendance officer: sections not started / recorded partly today.
    const today = this.loader.data()?.today;

    if (today && !today.isDayOff) {
      const notStartedSections = sectionsInState(today, 'notStarted');
      const partialSections = sectionsInState(today, 'partial');

      if (notStartedSections.length > 0) {
        notices.push({
          id: 'attendance-not-started',
          tone: 'warn',
          titleKey: pluralKey('DASHBOARD.ATTENTION.NOT_STARTED', notStartedSections.length),
          titleParams: { count: notStartedSections.length },
          parts: notStartedSections.length > MAX_NAMED_SECTIONS
            ? []
            : [{ text: groupSectionsByClass(notStartedSections, isArabic) }],
          link: { labelKey: 'DASHBOARD.ATTENTION.RECORD_NOW', route: '/attendance' },
        });
      }

      if (partialSections.length > 0) {
        notices.push({
          id: 'attendance-partial',
          tone: 'warn',
          titleKey: pluralKey('DASHBOARD.ATTENTION.PARTIAL', partialSections.length),
          titleParams: { count: partialSections.length },
          parts: partialSections.map(section => ({
            key: 'DASHBOARD.ATTENTION.PARTIAL_LINE',
            params: { name: sectionName(section, isArabic), recorded: section.recordedCount, total: section.studentCount },
          })),
          link: { labelKey: 'DASHBOARD.ATTENTION.COMPLETE', route: '/attendance' },
        });
      }
    }

    // Sections with missing marks (their plan is complete).
    const missing = this.rows().filter(row => row.isPlanComplete && row.completeCount < row.studentCount);

    if (missing.length > 0) {
      const sectionCount = uniqueSections(missing).length;

      notices.push({
        id: 'missing-marks',
        tone: 'warn',
        titleKey: pluralKey('DASHBOARD.TEACHER.NOTICES.MISSING', sectionCount),
        titleParams: { count: sectionCount },
        parts: [
          ...missing.slice(0, MAX_MISSING_LINES).map(row => this.missingPart(row, isArabic)),
          ...(missing.length > MAX_MISSING_LINES
            ? [{ key: 'DASHBOARD.TEACHER.NOTICES.MORE', params: { count: missing.length - MAX_MISSING_LINES } }]
            : []),
        ],
        link: {
          labelKey: 'DASHBOARD.ATTENTION.COMPLETE',
          route: '/grades',
          // One sheet: open it. More: the teacher chooses on the page.
          ...(missing.length === 1
            ? { queryParams: { assignmentId: missing[0].teacherAssignmentId } }
            : {}),
        },
      });
    }

    // Plans under 100%: only the administration can complete them.
    const waiting = this.rows().filter(row => !row.isPlanComplete);

    if (waiting.length > 0) {
      const names = waiting.map(row => isArabic
        ? `${row.classNameAr} ${row.sectionNameAr} · ${row.subjectNameAr}`
        : `${row.classNameEn} ${row.sectionNameEn} · ${row.subjectNameEn}`);

      notices.push(waiting.length === 1
        ? {
          id: 'plans',
          tone: 'info',
          titleKey: 'DASHBOARD.TEACHER.NOTICES.PLAN_ONE',
          titleParams: { name: names[0] },
          parts: [{ key: 'DASHBOARD.TEACHER.NOTICES.PLAN_LINE' }],
        }
        : {
          id: 'plans',
          tone: 'info',
          titleKey: pluralKey('DASHBOARD.TEACHER.NOTICES.PLANS', waiting.length),
          titleParams: { count: waiting.length },
          parts: [{ text: joinNames(names, isArabic) }, { key: 'DASHBOARD.TEACHER.NOTICES.PLAN_LINE' }],
        });
    }

    return notices;
  });

  // "الثامن ب: 5 طلاب". With more than one subject, the subject too:
  // "الثامن ب (العلوم): 5 طلاب".
  private missingPart(row: TeacherGradesRow, isArabic: boolean): NoticePart {
    const count = row.studentCount - row.completeCount;
    const hasManySubjects = new Set(this.rows().map(item => item.subjectNameAr)).size > 1;

    const subject = isArabic ? row.subjectNameAr : row.subjectNameEn;
    const name = sectionName(row, isArabic);

    return {
      key: pluralKey('DASHBOARD.TEACHER.NOTICES.MISSING_LINE', count),
      params: { name: hasManySubjects ? `${name} (${subject})` : name, count },
    };
  }


  ngOnInit(): void {
    this.loader.load();
  }
}
