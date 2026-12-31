import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { provideTranslateService } from '@ngx-translate/core';

import { UserRole } from '../../../../core/models/user-role';
import { User } from '../../../../core/services/user';
import { QuickTasks } from './quick-tasks';


// The home page may only offer what the role can open (app.routes.ts).
describe('QuickTasks', () => {

  async function render(role: UserRole) {

    TestBed.configureTestingModule({
      imports: [QuickTasks],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTranslateService(),
      ],
    });

    vi.spyOn(TestBed.inject(User), 'getRole').mockReturnValue(role);

    const fixture = TestBed.createComponent(QuickTasks);
    await fixture.whenStable();

    return fixture;
  }

  const links = (page: HTMLElement) =>
    [...page.querySelectorAll('a')].map(a => a.getAttribute('href'));

  it('lets the Admin add a student from here', async () => {

    const fixture = await render(UserRole.Admin);
    const page: HTMLElement = fixture.nativeElement;
    let asked = 0;

    fixture.componentInstance.addStudent.subscribe(() => asked++);
    page.querySelector('button')!.click();

    expect(asked).toBe(1);
    expect(links(page)).toEqual(['/attendance', '/grades', '/timetable']);
  });

  it('does not offer attendance to a teacher who cannot record it', async () => {
    const fixture = await render(UserRole.Teacher);
    expect(links(fixture.nativeElement)).toEqual(['/grades', '/timetable', '/my-classes', '/students']);
  });

  it('offers a parent only the pages of their children', async () => {
    const fixture = await render(UserRole.Parent);
    expect(links(fixture.nativeElement)).toEqual(['/grades', '/attendance', '/timetable', '/academic-history']);
  });
});
