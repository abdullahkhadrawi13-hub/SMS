import { ApplicationRef, DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, firstValueFrom } from 'rxjs';

import { ViewTransitions } from './view-transitions';

type AppLanguage = 'ar' | 'en';

// اللغة لمن يفتح النظام أول مرة على هذا المتصفح.
// (نفس القيمة في lang و dir داخل index.html حتى لا تنقلب الصفحة عند الفتح)
const DEFAULT_LANGUAGE: AppLanguage = 'ar';

const STORAGE_KEY = 'language';

@Injectable({
  providedIn: 'root'
})
export class Language {

  private translate = inject(TranslateService);
  private viewTransitions = inject(ViewTransitions);
  private appRef = inject(ApplicationRef);
  private document = inject(DOCUMENT);

  currentDirection = signal<'ltr' | 'rtl'>('rtl');

  constructor() {

    // آخر لغة اختارها المستخدم على هذا المتصفح (تبقى بعد إغلاقه)
    const savedLanguage = this.readSaved();

    if (savedLanguage === 'ar' || savedLanguage === 'en') {
      this.setLanguage(savedLanguage);
    } else {
      this.setLanguage(DEFAULT_LANGUAGE);
    }
  }

  // زر اللغة (app-language-switcher): نفس setLanguage لكن بحركة:
  // الشريط الجانبي (أو اللوحة الكحلية في صفحة الدخول) يتلاشى في مكانه
  // ويظهر في الجهة الأخرى، والباقي يتلاشى (core/services/view-transitions.ts).
  async switchLanguage(language: AppLanguage): Promise<void> {

    // الزر الذي ضُغط (لوحة المفاتيح): يبقى التركيز عليه بعد التبديل
    const focused = this.document.activeElement as HTMLElement | null;

    await this.viewTransitions.run('lang', async () => {

      // الشاشة الجديدة تُلتقط بعد تحميل ملف الترجمة ورسم الصفحة باللغة الجديدة
      await firstValueFrom(this.setLanguage(language));
      this.appRef.tick();

      // جولة رسم ثانية: mat-sidenav ينقل هامش المحتوى إلى الجهة الأخرى بعد
      // الجولة الأولى. بدونها كانت الصفحة تُلتقط في مكانها القديم ثم "تقفز"
      // إليه في نهاية الحركة (مثل refresh)
      await new Promise(resolve => setTimeout(resolve));
      this.appRef.tick();

    });

    if (focused?.isConnected && this.document.activeElement !== focused) {
      focused.focus({ focusVisible: true } as FocusOptions);
    }
  }

  setLanguage(language: AppLanguage): Observable<unknown> {

    // تغيير اللغة (يحمّل ملف الترجمة إذا لم يكن محمّلًا)
    const loaded = this.translate.use(language);

    // حفظ اللغة المختارة على هذا المتصفح
    this.save(language);

    // تحديد الاتجاه
    const direction = language === 'ar' ? 'rtl' : 'ltr';

    this.currentDirection.set(direction);

    // تغيير اتجاه الصفحة
    document.documentElement.dir = direction;

    // تحديد اللغة على مستوى HTML
    document.documentElement.lang = language;

    return loaded;
  }

  // localStorage قد لا يكون متاحًا (وضع خاص في بعض المتصفحات):
  // عندها تبدأ كل مرة باللغة الافتراضية
  private readSaved(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private save(language: AppLanguage): void {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // لا تُحفظ اللغة
    }
  }

  getCurrentLanguage() {
    return this.translate.getCurrentLang();
  }

  getDirection() {
    return this.currentDirection();
  }
}