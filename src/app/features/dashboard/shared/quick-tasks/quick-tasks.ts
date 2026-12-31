import { Component, computed, inject, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { MatIconModule } from '@angular/material/icon';

import { TranslatePipe } from '@ngx-translate/core';

import { UserRole } from '../../../../core/models/user-role';
import { AttendanceAccessService } from '../../../../core/services/attendance-access';
import { User } from '../../../../core/services/user';


interface QuickTask {
  id: 'ATTENDANCE' | 'GRADES' | 'TIMETABLE' | 'ADD_STUDENT' | 'STUDENTS' | 'MY_CLASSES' | 'HISTORY';
  icon: string;

  // null: a button, the page does it (addStudent).
  route: string | null;
}

const ATTENDANCE: QuickTask = { id: 'ATTENDANCE', icon: 'fact_check', route: '/attendance' };
const GRADES: QuickTask = { id: 'GRADES', icon: 'edit_note', route: '/grades' };
const TIMETABLE: QuickTask = { id: 'TIMETABLE', icon: 'calendar_view_week', route: '/timetable' };
const STUDENTS: QuickTask = { id: 'STUDENTS', icon: 'school', route: '/students' };
const HISTORY: QuickTask = { id: 'HISTORY', icon: 'history_edu', route: '/academic-history' };
const MY_CLASSES: QuickTask = { id: 'MY_CLASSES', icon: 'co_present', route: '/my-classes' };
const ADD_STUDENT: QuickTask = { id: 'ADD_STUDENT', icon: 'person_add', route: null };


// The first thing on every home page: what this user does most, one click
// away. The first task is the main one (navy).
@Component({
  selector: 'app-quick-tasks',
  imports: [NgTemplateOutlet, RouterLink, MatIconModule, TranslatePipe],
  templateUrl: './quick-tasks.html',
  styleUrl: './quick-tasks.css',
})
export class QuickTasks {

  private readonly user = inject(User);
  private readonly attendanceAccess = inject(AttendanceAccessService);

  // Today's attendance, written on its task (null: not known, or no school today).
  readonly progress = input<{ done: number; total: number } | null>(null);

  readonly addStudent = output<void>();

  readonly tasks = computed<QuickTask[]>(() => {

    switch (this.user.getRole()) {
      case UserRole.Admin:
        return [ATTENDANCE, GRADES, TIMETABLE, ADD_STUDENT];

      case UserRole.AssistantPrincipal:
        return [ATTENDANCE, TIMETABLE, STUDENTS, GRADES];

      case UserRole.Teacher:
        return this.attendanceAccess.canRecord()
          ? [ATTENDANCE, GRADES, TIMETABLE, MY_CLASSES]
          : [GRADES, TIMETABLE, MY_CLASSES, STUDENTS];

      default:
        return [GRADES, ATTENDANCE, TIMETABLE, HISTORY];
    }
  });

  // The staff record and manage; the student and the parent only read.
  readonly texts = computed(() => {

    const role = this.user.getRole();

    return role === UserRole.Student || role === UserRole.Parent
      ? 'DASHBOARD.TASKS.READ'
      : 'DASHBOARD.TASKS.STAFF';
  });
}
