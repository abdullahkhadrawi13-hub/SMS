import { Routes } from '@angular/router';


// The layouts and the auth pages are loaded on demand (loadComponent),
// like the sections: the first download of the site holds only what every
// page needs. (Imported here, they and Material went into main.js.)

import { authGuard } from './core/guards/auth-guard';
import { roleGuard } from './core/guards/role-guard';
import { roleMatchGuard } from './core/guards/role-match-guard';
import { mustChangePasswordGuard } from './core/guards/must-change-password-guard';
import { firstLoginGuard } from './core/guards/first-login-guard';

import { DASHBOARD_ROUTES } from './features/dashboard/dashboard.routes';

import { UserRole } from './core/models/user-role';

export const routes: Routes = [

  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full'
  },

  {
    path: '',
    loadComponent: () =>
      import('./layouts/auth-layout/auth-layout')
        .then(m => m.AuthLayout),

    // read by core/services/view-transitions.ts: login → dashboard = signin
    data: { layout: 'auth' },

    children: [

      {
        path: 'login',
        loadComponent: () =>
          import('./features/auth/login/login')
            .then(m => m.Login)
      },

      // صفحة أول تسجيل دخول فقط (كلمة مرور مؤقتة)
      // التغيير العادي يكون من الـ Dialog في الـ navbar
      {
        path: 'change-password',
        loadComponent: () =>
          import('./features/auth/change-password/change-password')
            .then(m => m.ChangePassword),
        canActivate: [authGuard, firstLoginGuard]
      }

    ]
  },

  // كل الصفحات المحمية داخل الـ Layout (navbar + sidebar)
  // authGuard هنا يحمي كل الأبناء، فلا نكرره داخلهم
  // mustChangePasswordGuard: لا دخول لأي صفحة قبل تغيير كلمة المرور المؤقتة
  // roleGuard + data.roles: يوضعان هنا لكل قسم (وليس داخل ملف routes الخاص بالقسم)
  {
    path: '',
    loadComponent: () =>
      import('./layouts/dashboard-layout/dashboard-layout')
        .then(m => m.DashboardLayout),
    canActivate: [authGuard, mustChangePasswordGuard],

    // read by core/services/view-transitions.ts: dashboard → login = signout
    data: { layout: 'dashboard' },

    children: [

      {
        path: 'dashboard',
        children: DASHBOARD_ROUTES
      },

      {
        path: 'students',
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal, UserRole.Teacher]
        },
        loadChildren: () =>
          import('./features/students/students.routes')
            .then(m => m.STUDENTS_ROUTES)
      },

      // Classes and their sections in one section:
      // /classes-sections (the classes) and /classes-sections/:classId (one class).
      {
        path: 'classes-sections',
        loadChildren: () =>
          import('./features/classes-sections/classes-sections.routes')
            .then(m => m.CLASSES_SECTIONS_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },



      {
        path: 'teachers',
        loadChildren: () =>
          import('./features/teachers/teachers.routes')
            .then(m => m.TEACHER_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },


      // أولياء الأمور: Admin يدير، AssistantPrincipal قراءة فقط
      // (API Reference, section 14)
      {
        path: 'parents',
        loadChildren: () =>
          import('./features/parents/parents.routes')
            .then(m => m.PARENTS_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },


      {
        path: 'subjects',
        loadChildren: () =>
          import('./features/subjects/subjects.routes')
            .then(m => m.SUBJECTS_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },




      // صفوفي: صفوف المعلم وشعبه والمواد التي يدرّسها (Teacher فقط)
      // GET /api/teacherassignments/mine
      {
        path: 'my-classes',
        loadChildren: () =>
          import('./features/my-classes/my-classes.routes')
            .then(m => m.MY_CLASSES_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Teacher]
        }
      },


      // الحضور والغياب: الصفحة المعروضة تُحدَّد حسب الدور داخل attendance.routes.ts
      // (Admin / AssistantPrincipal / Teacher: صفحة الحضور - Student / Parent: Coming Soon)
      {
        path: 'attendance',
        loadChildren: () =>
          import('./features/attendance/attendance.routes')
            .then(m => m.ATTENDANCE_ROUTES)
      },


      // العلامات: الصفحة المعروضة تُحدَّد حسب الدور داخل grades.routes.ts
      // (Admin / Teacher: كشف العلامات - AssistantPrincipal: عرض فقط - Student: علاماتي - Parent: علامات أبنائي)
      {
        path: 'grades',
        loadChildren: () =>
          import('./features/grades/grades.routes')
            .then(m => m.GRADES_ROUTES)
      },


      // الجدول الدراسي (API Reference, section 16): Admin يدخل ويولّد وينشر،
      // AssistantPrincipal قراءة فقط، والمعلم والطالب وولي الأمر يرون الجدول المنشور.
      // الصفحة المناسبة لكل دور داخل timetable.routes.ts
      {
        path: 'timetable',
        loadChildren: () =>
          import('./features/timetable/timetable.routes')
            .then(m => m.TIMETABLE_ROUTES)
      },


      // النتائج: مجاميع شعبة في فصل (API Reference, section 10).
      // الطالب وولي الأمر: معدل الفصل فوق العلامات في /grades.
      {
        path: 'results',
        loadChildren: () =>
          import('./features/results/results.routes')
            .then(m => m.RESULTS_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal, UserRole.Teacher]
        }
      },


      // السجل الأكاديمي: كل سنة وفصولها. Student: سجله، Parent: سجل أبنائه.
      // Admin / AssistantPrincipal: تبويب في صفحة الطالب.
      {
        path: 'academic-history',
        loadChildren: () =>
          import('./features/academic-history/academic-history.routes')
            .then(m => m.ACADEMIC_HISTORY_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Student, UserRole.Parent]
        }
      },


      // التقارير (Admin / AssistantPrincipal): تقرير الحضور هو التقرير الوحيد الآن.
      {
        path: 'reports',
        loadChildren: () =>
          import('./features/reports/reports.routes')
            .then(m => m.REPORTS_ROUTES),
        canActivate: [roleGuard],
        data: {
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },


      {
        path: 'settings',
        loadChildren: () =>
          import('./features/settings/settings.routes')
            .then(m => m.SETTINGS_ROUTES),
        canActivate: [roleGuard],
        data: {
          // AssistantPrincipal: read-only academic years and school
          // information only (attendance-officer and rollover stay Admin
          // only, see settings.routes.ts).
          roles: [UserRole.Admin, UserRole.AssistantPrincipal]
        }
      },









      {
        path: '**',
        loadComponent: () =>
          import('./shared/components/coming-soon/coming-soon')
            .then(m => m.ComingSoon)
      }


    ]
  },

  // إذا كتب المستخدم رابطًا خطأً في المتصفح يتم إعادة توجيهه إلى صفحة تسجيل الدخول
  {
    path: '**',
    redirectTo: 'login'
  }

];