const crypto = require('crypto');

const teachers = require('../data/teachers');


// =====================================================
// The timetable check and generator of the mock
// (SMS API Reference - section 16)
// =====================================================
//
// getReadiness() checks the inputs with the problem codes of the API.
// createJob() makes real drafts with no conflict: a simple search, far from
// the real generator, but enough for the screens.
//
// Kept in memory only: the jobs are lost when the mock server is restarted.
//
// ASSUMPTION: only the messages written in the API Reference are the real
// text. The others are close to it.


// How long a job "waits" and then "runs" before its drafts show.
const WAITING_MS = 2000;
const RUNNING_MS = 5000;

// null = really generate. A result code shows that ending instead:
// 2 fewer drafts, 3 no timetable, 4 no time, 5 error, 7 interrupted.
// (6, the inputs changed: save an input while a job is running.)
const FORCE_RESULT = null;


const DAY_NAMES = [
  ['الأحد', 'Sunday'], ['الاثنين', 'Monday'], ['الثلاثاء', 'Tuesday'],
  ['الأربعاء', 'Wednesday'], ['الخميس', 'Thursday'], ['الجمعة', 'Friday'],
  ['السبت', 'Saturday']
];

const jobs = [];
const versions = [];

let nextJobId = 1;
let nextVersionId = 1;
let nextRowVersion = 8143;


// =====================================================
// Readiness
// =====================================================

function getFingerprint(inputs) {
  return crypto.createHash('sha256').update(JSON.stringify(inputs)).digest('hex');
}

const sum = values => values.reduce((total, value) => total + value, 0);

// The days of a class that count (not the weekly days off).
const schoolDays = (inputs, schoolClass) =>
  schoolClass.days.filter(d => !inputs.weeklyDaysOff.includes(d.dayOfWeek));


// Periods next to each other with no break between them: [1, 2, 3], [4, 5].
// A double lesson must fit inside one group.
function getRuns(periods, lastPeriod) {

  const runs = [];

  periods.slice(0, lastPeriod).forEach((period, index) => {
    if (index > 0 && periods[index - 1].endTime === period.startTime) {
      runs.at(-1).push(period.periodNumber);
    } else {
      runs.push([period.periodNumber]);
    }
  });

  return runs;
}


function getReadiness(inputs) {

  const problems = [];

  const add = (code, isWarning, [messageAr, messageEn], ids = {}) => problems.push({
    code,
    isWarning,
    messageAr,
    messageEn,
    classId: null,
    sectionId: null,
    subjectId: null,
    teacherId: null,
    dayOfWeek: null,
    difference: null,
    ...ids
  });

  const periodCount = inputs.periods.length;

  if (periodCount === 0) {
    add('NoPeriods', false, ['لم تُدخل أوقات الحصص.', 'No periods have been entered.']);
  }

  if (!inputs.classes.some(c => c.days.length > 0 && c.sections.length > 0)) {
    add('NoClasses', false, [
      'لا يوجد أي صف له أيام دوام وشعبة نشطة.',
      'No class has school days and an active section.'
    ]);
  }

  const teachers = new Map();

  for (const c of inputs.classes) {

    const { classId, classNameAr, classNameEn } = c;

    if (c.sections.length === 0) {
      continue;
    }

    if (c.days.length === 0) {
      add('ClassNotInTimetable', true, [
        `${classNameAr}: لا توجد أيام دوام، فلن يدخل الصف في الجدول.`,
        `${classNameEn}: no school days, so the class is not in the timetable.`
      ], { classId });
      continue;
    }

    for (const { dayOfWeek, lastPeriod } of c.days) {

      const [dayAr, dayEn] = DAY_NAMES[dayOfWeek];

      if (inputs.weeklyDaysOff.includes(dayOfWeek)) {
        add('ClassDayOnDayOff', false, [
          `${classNameAr}: له حصص يوم ${dayAr}، وهو يوم عطلة أسبوعية.`,
          `${classNameEn}: it has lessons on ${dayEn}, a weekly day off.`
        ], { classId, dayOfWeek });
      }

      if (periodCount > 0 && lastPeriod > periodCount) {
        add('LastPeriodTooHigh', false, [
          `${classNameAr}: آخر حصة يوم ${dayAr} هي ${lastPeriod}، وعدد الحصص ${periodCount}.`,
          `${classNameEn}: the last period on ${dayEn} is ${lastPeriod}, and there are ${periodCount} periods.`
        ], { classId, dayOfWeek, difference: lastPeriod - periodCount });
      }
    }

    const days = schoolDays(inputs, c);
    const week = sum(days.map(d => d.lastPeriod));

    const doubleRoom = sum(days.flatMap(d =>
      getRuns(inputs.periods, d.lastPeriod).map(run => Math.floor(run.length / 2))
    ));

    for (const section of c.sections) {

      const { sectionId } = section;
      const nameAr = `${classNameAr} - ${section.sectionAr}`;
      const nameEn = `${classNameEn} - ${section.sectionEn}`;

      const cells = c.subjects.map(subject => ({
        subject,
        cell: subject.sections.find(s => s.sectionId === sectionId)
      }));

      const total = sum(cells.map(({ cell }) => cell.weeklyPeriods));
      const difference = Math.abs(total - week);

      if (total < week) {
        add('SectionBelowPeriods', false, [
          `${nameAr}: مجموع الحصص الأسبوعية للمواد ${total}، والمتاح ${week}: ينقص ${difference}.`,
          `${nameEn}: the subjects have ${total} periods a week and the section has ${week}: ${difference} missing.`
        ], { classId, sectionId, difference });
      }

      if (total > week) {
        add('SectionAbovePeriods', false, [
          `${nameAr}: مجموع الحصص الأسبوعية للمواد ${total}، والمتاح ${week}: يزيد ${difference}.`,
          `${nameEn}: the subjects have ${total} periods a week and the section has ${week}: ${difference} too many.`
        ], { classId, sectionId, difference });
      }

      const doubles = sum(cells.map(({ cell }) => cell.doubleLessons));

      if (doubles > doubleRoom) {
        add('DoubleLessonsDoNotFit', false, [
          `${nameAr}: الحصص المزدوجة ${doubles}، والأسبوع يتسع لـ ${doubleRoom}.`,
          `${nameEn}: ${doubles} double lessons, and the week can hold ${doubleRoom}.`
        ], { classId, sectionId, difference: doubles - doubleRoom });
      }

      for (const { subject, cell } of cells) {

        const ids = { classId, sectionId, subjectId: subject.subjectId };

        if (cell.weeklyPeriods > 0 && cell.teacherAssignmentId === null) {
          add('MissingAssignment', false, [
            `${nameAr}: مادة ${subject.subjectAr} لها حصص أسبوعية وليس لها معلم.`,
            `${nameEn}: ${subject.subjectEn} has weekly periods but no teacher.`
          ], ids);
        }

        if (cell.weeklyPeriods === 0 && cell.teacherAssignmentId !== null) {
          add('SubjectWithoutPeriods', true, [
            `${nameAr}: مادة ${subject.subjectAr} لها معلم ولم تُدخل حصصها الأسبوعية.`,
            `${nameEn}: ${subject.subjectEn} has a teacher but no weekly periods.`
          ], ids);
        }

        if (cell.weeklyPeriods > 0 && cell.teacherId !== null) {
          const teacher = teachers.get(cell.teacherId) || { cell, periods: 0 };

          teacher.periods += cell.weeklyPeriods;
          teachers.set(cell.teacherId, teacher);
        }
      }
    }
  }

  const teacherWeek = (7 - inputs.weeklyDaysOff.length) * periodCount;

  for (const [teacherId, { cell, periods }] of teachers) {

    if (!cell.isTeacherActive) {
      add('TeacherInactive', false, [
        `المعلم ${cell.teacherNameAr} له حصص وحسابه غير نشط.`,
        `${cell.teacherNameEn} has lessons, but the account is inactive.`
      ], { teacherId });
    }

    if (periods > teacherWeek) {
      add('TeacherAbovePeriods', false, [
        `المعلم ${cell.teacherNameAr}: حصصه ${periods}، والأسبوع فيه ${teacherWeek}.`,
        `${cell.teacherNameEn} has ${periods} periods, and the week has ${teacherWeek}.`
      ], { teacherId, difference: periods - teacherWeek });
    }
  }

  const errorCount = problems.filter(p => !p.isWarning).length;

  return {
    isReady: errorCount === 0,
    inputsFingerprint: getFingerprint(inputs),
    errorCount,
    warningCount: problems.length - errorCount,
    problems
  };
}


// =====================================================
// Generator
// =====================================================

const pickRandom = list => list[Math.floor(Math.random() * list.length)];


// Every lesson to place: a double lesson is one unit of 2 periods.
function getUnits(inputs) {

  const units = [];

  for (const c of inputs.classes) {

    const days = schoolDays(inputs, c).map(d => ({
      dayOfWeek: d.dayOfWeek,
      runs: getRuns(inputs.periods, d.lastPeriod)
    }));

    if (days.length === 0) {
      continue;
    }

    // Where a unit of 1 or 2 periods can start.
    const starts = length => days.flatMap(({ dayOfWeek, runs }) =>
      runs.flatMap(run => run
        .slice(0, run.length - length + 1)
        .map(period => ({ dayOfWeek, period }))
      )
    );

    const singleStarts = starts(1);
    const doubleStarts = starts(2);

    for (const subject of c.subjects) {
      for (const cell of subject.sections) {

        const base = {
          sectionId: cell.sectionId,
          teacherId: cell.teacherId,
          teacherAssignmentId: cell.teacherAssignmentId,
          subject,
          cell
        };

        for (let i = 0; i < cell.doubleLessons; i++) {
          units.push({ ...base, length: 2, starts: doubleStarts });
        }

        for (let i = 0; i < cell.weeklyPeriods - 2 * cell.doubleLessons; i++) {
          units.push({ ...base, length: 1, starts: singleStarts });
        }
      }
    }
  }

  return units;
}


// Puts each unit where it removes the fewest others, and puts those back in
// the queue, until every unit has a place. null: the time ran out.
// locked: lessons that stay in their place ({ sectionId, lesson }).
function findTimetable(inputs, deadline, locked = []) {

  const units = getUnits(inputs);

  for (const { lesson } of locked) {

    const isSecondHalf = lesson.doubleGroup !== null && locked.some(({ lesson: l }) =>
      l.doubleGroup === lesson.doubleGroup && l.periodNumber < lesson.periodNumber
    );

    const unit = isSecondHalf ? null : units.find(u =>
      !u.isLocked
      && u.teacherAssignmentId === lesson.teacherAssignmentId
      && u.length === (lesson.doubleGroup === null ? 1 : 2)
    );

    if (unit) {
      unit.isLocked = true;
      unit.starts = [{ dayOfWeek: lesson.dayOfWeek, period: lesson.periodNumber }];
    }
  }

  const queue = units.sort((a, b) =>
    Boolean(b.isLocked) - Boolean(a.isLocked) || b.length - a.length || Math.random() - 0.5
  );

  // "s1-0-3" (section 1, Sunday, period 3) or "t5-0-3" (teacher 5) → unit
  const taken = new Map();
  const places = new Map();

  const keysOf = (unit, { dayOfWeek, period }) => {
    const keys = [];

    for (let i = 0; i < unit.length; i++) {
      keys.push(`s${unit.sectionId}-${dayOfWeek}-${period + i}`);
      keys.push(`t${unit.teacherId}-${dayOfWeek}-${period + i}`);
    }

    return keys;
  };

  while (queue.length > 0) {

    if (Date.now() > deadline) {
      return null;
    }

    const unit = queue.shift();

    // The same subject twice in a day costs a little.
    const usedDays = new Set(
      [...places]
        .filter(([u]) => u.teacherAssignmentId === unit.teacherAssignmentId)
        .map(([, place]) => place.dayOfWeek)
    );

    const scored = unit.starts.map(place => {
      const blockers = new Set(keysOf(unit, place).map(key => taken.get(key)).filter(Boolean));

      return {
        place,
        blockers,
        cost: sum([...blockers].map(b => b.length * 2))
          + (usedDays.has(place.dayOfWeek) ? 1 : 0)
          + Math.random() * 1.5
      };
    }).filter(({ blockers }) => ![...blockers].some(b => b.isLocked));

    if (scored.length === 0) {
      return null;
    }

    // Now and then a random place, so the search does not go in circles.
    const best = Math.random() < 0.03
      ? pickRandom(scored)
      : scored.reduce((a, b) => b.cost < a.cost ? b : a);

    for (const blocker of best.blockers) {
      keysOf(blocker, places.get(blocker)).forEach(key => taken.delete(key));
      places.delete(blocker);
      queue.push(blocker);
    }

    keysOf(unit, best.place).forEach(key => taken.set(key, unit));
    places.set(unit, best.place);
  }

  return places;
}


// The lessons of a timetable: one per period (a double lesson is two).
function toLessons(places) {

  let nextGroup = 1;

  return [...places].flatMap(([unit, { dayOfWeek, period }]) => {

    const doubleGroup = unit.length === 2 ? nextGroup++ : null;

    return Array.from({ length: unit.length }, (_, i) => ({
      sectionId: unit.sectionId,
      lesson: {
        dayOfWeek,
        periodNumber: period + i,
        teacherAssignmentId: unit.teacherAssignmentId,
        subjectId: unit.subject.subjectId,
        subjectAr: unit.subject.subjectAr,
        subjectEn: unit.subject.subjectEn,
        teacherId: unit.teacherId,
        teacherNameAr: unit.cell.teacherNameAr,
        teacherNameEn: unit.cell.teacherNameEn,
        doubleGroup,
        isLocked: Boolean(unit.isLocked)
      }
    }));
  });
}


// Lists of period numbers, one for each key (a teacher's day...).
function groupPeriods(lessons, getKey) {

  const groups = new Map();

  for (const item of lessons) {
    const key = getKey(item);
    groups.set(key, [...(groups.get(key) || []), item.lesson.periodNumber]);
  }

  return [...groups.values()].map(periods => periods.sort((a, b) => a - b));
}

function countTeacherGaps(lessons) {
  return sum(
    groupPeriods(lessons, ({ lesson }) => `${lesson.teacherId}-${lesson.dayOfWeek}`)
      .map(periods => periods.at(-1) - periods[0] + 1 - periods.length)
  );
}

// A double lesson is one time, not a repeat.
function countRepeatedSubjects(lessons) {

  const firstHalves = lessons.filter(({ lesson }, index) =>
    lesson.doubleGroup === null
    || lessons.findIndex(l => l.lesson.doubleGroup === lesson.doubleGroup) === index
  );

  return sum(
    groupPeriods(firstHalves, ({ sectionId, lesson }) =>
      `${sectionId}-${lesson.subjectId}-${lesson.dayOfWeek}`
    ).map(periods => periods.length - 1)
  );
}

function countDifferentCells(lessons, otherLessons) {

  const toCell = ({ sectionId, lesson }) =>
    `${sectionId}-${lesson.dayOfWeek}-${lesson.periodNumber}-${lesson.subjectId}`;

  const others = new Set(otherLessons.map(toCell));

  return lessons.filter(item => !others.has(toCell(item))).length;
}


// Several timetables, then the ones with the fewest gaps and repeats.
function generateDrafts(inputs, count, locked) {

  const found = [];
  const deadline = Date.now() + 1500;

  while (found.length < count * 8 && Date.now() < deadline) {

    const places = findTimetable(inputs, deadline, locked);

    if (places) {
      const lessons = toLessons(places);

      found.push({
        lessons,
        teacherGaps: countTeacherGaps(lessons),
        repeatedSubjects: countRepeatedSubjects(lessons)
      });
    }
  }

  const drafts = found
    .sort((a, b) =>
      a.teacherGaps + a.repeatedSubjects - b.teacherGaps - b.repeatedSubjects
    )
    .slice(0, count);

  return drafts.map((draft, index) => ({
    ...draft,
    differentCells: index === 0
      ? null
      : Math.min(...drafts.slice(0, index).map(d => countDifferentCells(draft.lessons, d.lessons)))
  }));
}


// =====================================================
// Jobs
// =====================================================

const MESSAGES = {
  waiting: ['التوليد في قائمة الانتظار.', 'The generation is waiting in the queue.'],
  running: ['يجري توليد الجدول.', 'The timetable is being generated.'],
  1: ['اكتمل التوليد. عدد المسودات: {n}.', 'The generation is complete. Drafts: {n}.'],
  2: [
    'اكتمل التوليد بعدد أقل من المسودات: {n}. لا يوجد جدول آخر مختلف، أو انتهى الوقت.',
    'The generation is complete with fewer drafts: {n}. There is no other different timetable, or the time ran out.'
  ],
  3: ['لا يوجد جدول يحقق كل الشروط.', 'No timetable can meet every rule.'],
  4: ['انتهى الوقت قبل إيجاد أول مسودة، وقد يوجد جدول.', 'The time ran out before the first draft. A timetable may still exist.'],
  5: ['حدث خطأ أثناء التوليد.', 'An error happened in the generator.'],
  6: ['تغيّرت المدخلات أثناء التوليد.', 'The inputs changed during the generation.'],
  7: ['توقف التوليد قبل أن يكتمل.', 'The generation was interrupted.']
};


// The drafts are ready at once, but they show only after the job "ran".
// fromVersionId: the draft whose locked lessons stay (optional).
function createJob(termId, options, getInputs, fromVersionId = null) {

  const running = jobs.find(job => job.termId === termId && !hasEnded(job));

  if (running) {
    return { alreadyRunning: true, job: toJobDto(running, getInputs) };
  }

  const inputs = getInputs(termId);
  const locked = getAllLessons(findVersion(fromVersionId)).filter(l => l.lesson.isLocked);

  const drafts = FORCE_RESULT > 2
    ? []
    : generateDrafts(inputs, FORCE_RESULT === 2 ? 1 : options, locked);

  const job = {
    id: nextJobId++,
    termId,
    options,
    createdAt: Date.now(),
    fingerprint: getFingerprint(inputs),
    publishedId: getPublishedId(termId),
    drafts,
    result: null
  };

  jobs.push(job);

  return { alreadyRunning: false, job: toJobDto(job, getInputs) };
}

const hasEnded = job => Date.now() >= job.createdAt + WAITING_MS + RUNNING_MS;


// The first look at a job after it ended decides its result.
function endJob(job, getInputs) {

  if (job.result !== null || !hasEnded(job)) {
    return;
  }

  const inputs = getInputs(job.termId);

  if (FORCE_RESULT) {
    job.result = FORCE_RESULT;
  } else if (getFingerprint(inputs) !== job.fingerprint) {
    job.result = 6;
  } else if (job.drafts.length === 0) {
    job.result = 4;
  } else {
    job.result = job.drafts.length < job.options ? 2 : 1;
  }

  if (job.result > 2) {
    return;
  }

  for (const draft of job.drafts) {

    const sections = inputs.classes.flatMap(c => c.sections.map(s => ({
      sectionId: s.sectionId,
      classId: c.classId,
      classNameAr: c.classNameAr,
      classNameEn: c.classNameEn,
      sectionAr: s.sectionAr,
      sectionEn: s.sectionEn,
      lessons: draft.lessons
        .filter(l => l.sectionId === s.sectionId)
        .map(l => l.lesson)
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.periodNumber - b.periodNumber)
    }))).filter(s => s.lessons.length > 0);

    versions.push({
      jobId: job.id,
      fingerprint: job.fingerprint,

      // Publishing another one after this job started makes its drafts stale.
      publishedIdBefore: job.publishedId,

      isUnderReview: false,
      publishedAt: null,
      rowVersion: getNextRowVersion(),

      dto: {
        timetableVersionId: nextVersionId++,
        academicTermId: job.termId,
        timetableJobId: job.id,
        sourceVersionId: null,
        status: 1,
        isStale: false,
        createdAt: toTime(job.createdAt + WAITING_MS + RUNNING_MS),
        teacherGaps: draft.teacherGaps,
        repeatedSubjects: draft.repeatedSubjects,
        differentCells: draft.differentCells,
        periods: inputs.periods,
        sections
      }
    });
  }
}

const toTime = ms => new Date(ms).toISOString();


function toJobDto(job, getInputs) {

  endJob(job, getInputs);

  const isWaiting = Date.now() < job.createdAt + WAITING_MS;

  const jobVersions = versions
    .filter(v => v.jobId === job.id)
    .map(({ dto }) => ({
      timetableVersionId: dto.timetableVersionId,
      createdAt: dto.createdAt,
      teacherGaps: dto.teacherGaps,
      repeatedSubjects: dto.repeatedSubjects,
      differentCells: dto.differentCells
    }));

  const [messageAr, messageEn] = MESSAGES[job.result ?? (isWaiting ? 'waiting' : 'running')]
    .map(text => text.replace('{n}', jobVersions.length));

  let status = isWaiting ? 1 : 2;

  if (job.result !== null) {
    status = job.result <= 2 ? 3 : 4;
  }

  return {
    timetableJobId: job.id,
    academicTermId: job.termId,
    status,
    resultCode: job.result,
    messageAr,
    messageEn,
    optionsRequested: job.options,
    createdAt: toTime(job.createdAt),
    startedAt: isWaiting ? null : toTime(job.createdAt + WAITING_MS),
    finishedAt: job.result === null ? null : toTime(job.createdAt + WAITING_MS + RUNNING_MS),
    versions: jobVersions
  };
}


// One draft, ready and published at once (see PUBLISH_AT_START in
// timetable.routes.js). Nothing happens when the inputs give no timetable.
// daysAgo: published then, and not today.
function publishAtStart(term, getInputs, daysAgo = 0) {

  createJob(term.academicTermId, 1, getInputs);

  const job = jobs.at(-1);

  // As if it ran a minute before that.
  job.createdAt -= daysAgo * 24 * 60 * 60 * 1000 + 60 * 1000;
  endJob(job, getInputs);

  const version = versions.find(v => v.jobId === job.id);

  if (version) {
    publishVersion(version.dto.timetableVersionId, version.rowVersion, term, getInputs);
    version.publishedAt = toTime(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  }
}


function getJob(id, getInputs) {
  const job = jobs.find(j => j.id === id);

  return job ? toJobDto(job, getInputs) : null;
}

function getLatestJob(termId, getInputs) {
  const job = jobs.findLast(j => j.termId === termId);

  return job ? toJobDto(job, getInputs) : null;
}

function getVersion(id, getInputs) {
  const version = versions.find(v => v.dto.timetableVersionId === id);

  return version
    ? { ...version.dto, isStale: isStale(version, getInputs) }
    : null;
}


// =====================================================
// Publishing (PR #55)
// =====================================================

const DRAFT = 1;
const PUBLISHED = 2;
const ARCHIVED = 3;

// A new one after every change, like the SQL Server column.
function getNextRowVersion() {
  const bytes = Buffer.alloc(8);

  bytes.writeUInt32BE(nextRowVersion++, 4);

  return bytes.toString('base64');
}

function findPublished(termId) {

  const version = versions.find(v => v.dto.academicTermId === termId && v.dto.status === PUBLISHED);

  // A teacher with lessons in it was deactivated. Activating the teacher
  // again does not undo it. (The backend does this in the same request that
  // deactivates; here it is noticed the next time the timetable is read.)
  if (version && !version.isUnderReview) {

    const inactiveIds = new Set(teachers.filter(t => !t.isActive).map(t => t.teacherId));

    version.isUnderReview = version.dto.sections.some(s =>
      s.lessons.some(l => inactiveIds.has(l.teacherId))
    );
  }

  return version || null;
}

function getPublishedId(termId) {
  return findPublished(termId)?.dto.timetableVersionId ?? null;
}

function isStale(version, getInputs) {

  const { status, academicTermId } = version.dto;

  return status === DRAFT && (
    getFingerprint(getInputs(academicTermId)) !== version.fingerprint
    || getPublishedId(academicTermId) !== version.publishedIdBefore
  );
}

function toItemDto(version, getInputs) {

  const { periods, sections, ...dto } = version.dto;

  return {
    ...dto,
    isStale: isStale(version, getInputs),
    isUnderReview: version.isUnderReview,
    publishedAt: version.publishedAt,
    rowVersion: version.rowVersion
  };
}

function getVersions(termId, getInputs) {

  findPublished(termId);

  return versions
    .filter(v => v.dto.academicTermId === termId)
    .map(v => toItemDto(v, getInputs))
    .reverse();
}


// { status, error: [ar, en] } or { data }
function publishVersion(id, rowVersion, term, getInputs) {

  const version = findVersion(id);

  if (!term.isActive) {
    return fail(400,
      'الفصل الأكاديمي غير نشط، ولا يمكن نشر جدول دراسي له.',
      'This academic term is inactive, so a timetable cannot be published for it.');
  }

  if (!term.isCurrent) {
    return fail(400,
      'يمكن نشر الجدول الدراسي للفصل الأكاديمي الحالي فقط.',
      'A timetable can only be published for the current academic term.');
  }

  if (version.dto.status !== DRAFT) {
    return fail(400, 'يمكن نشر المسودة فقط.', 'Only a draft can be published.');
  }

  if (rowVersion !== version.rowVersion) {
    return fail(409,
      'تغيّرت هذه المسودة بعد أن فتحتها. حدّث الصفحة وراجعها قبل النشر.',
      'This draft changed after you opened it. Refresh and check it before publishing.');
  }

  if (isStale(version, getInputs)) {
    return fail(400,
      'هذه المسودة قديمة: تغيّرت المدخلات أو الجدول المنشور بعد توليدها. ولّد مسودة جديدة.',
      'This draft is out of date: the inputs or the published timetable changed after it was made. Generate a new one.');
  }

  const inactive = getAllLessons(version)
    .map(({ lesson }) => lesson)
    .find(l => teachers.some(t => t.teacherId === l.teacherId && !t.isActive));

  if (inactive) {
    return fail(400,
      `لا يمكن النشر: حساب المعلم ${inactive.teacherNameAr} غير نشط. فعّله أو غيّر المعلم.`,
      `Cannot publish: this teacher's account is inactive: ${inactive.teacherNameEn}. Activate it or change the teacher.`);
  }

  const previous = findPublished(term.academicTermId);

  if (previous) {
    previous.dto.status = ARCHIVED;
    previous.isUnderReview = false;
    previous.rowVersion = getNextRowVersion();
  }

  version.dto.status = PUBLISHED;
  version.publishedAt = toTime(Date.now());
  version.rowVersion = getNextRowVersion();

  return { data: toItemDto(version, getInputs) };
}


// =====================================================
// Editing a draft (PR #61)
// =====================================================

const fail = (status, ar, en) => ({ status, error: [ar, en] });

const findVersion = id => versions.find(v => v.dto.timetableVersionId === id) || null;

// Every lesson of a version, with its section: { sectionId, lesson }.
const getAllLessons = version =>
  (version?.dto.sections ?? []).flatMap(({ sectionId, lessons }) =>
    lessons.map(lesson => ({ sectionId, lesson }))
  );

// "الحصة 3 يوم الأحد" / "period 3 on Sunday"
const getPlaceText = ({ dayOfWeek, periodNumber }) => {
  const [dayAr, dayEn] = DAY_NAMES[dayOfWeek];

  return [`الحصة ${periodNumber} يوم ${dayAr}`, `period ${periodNumber} on ${dayEn}`];
};


// The checks that swap and locks share: { status, error } or null.
function findEditError(version, rowVersion, term, getInputs) {

  if (!term.isActive) {
    return fail(400,
      'الفصل الأكاديمي غير نشط، ولا يمكن تعديل جداوله الدراسية.',
      'This academic term is inactive, so its timetables cannot be changed.');
  }

  if (version.dto.status !== DRAFT) {
    return fail(400, 'يمكن تعديل المسودات فقط.', 'Only a draft can be changed.');
  }

  if (rowVersion !== version.rowVersion) {
    return fail(409,
      'تغيّرت هذه المسودة بعد أن فتحتها. حدّث الصفحة ثم حاول مرة أخرى.',
      'This draft changed after you opened it. Refresh and try again.');
  }

  if (isStale(version, getInputs)) {
    return fail(400,
      'هذه المسودة قديمة: تغيّرت مدخلات الجدول أو الجدول المنشور بعد إنشائها. ولّد جدولًا جديدًا.',
      'This draft is out of date: the inputs or the published timetable changed after it was made. Generate a new one.');
  }

  return null;
}


// What stops the copy from being published. The mock checks the school days
// and the teachers' accounts only.
function getCopyProblems(version, inputs) {

  const problems = [];
  const teacherIds = new Set();

  const add = (code, messageAr, messageEn, ids) => problems.push({
    code,
    messageAr,
    messageEn,
    sectionId: null,
    teacherId: null,
    dayOfWeek: null,
    periodNumber: null,
    ...ids
  });

  for (const section of version.dto.sections) {

    const days = inputs.classes.find(c => c.classId === section.classId)?.days ?? [];

    for (const lesson of section.lessons) {

      const { dayOfWeek, periodNumber, teacherId } = lesson;
      const lastPeriod = days.find(d => d.dayOfWeek === dayOfWeek)?.lastPeriod ?? 0;

      if (periodNumber > lastPeriod) {
        const [placeAr, placeEn] = getPlaceText(lesson);

        add('OutsideSchoolDay',
          `${section.classNameAr} - ${section.sectionAr}: ${placeAr} خارج دوام الصف.`,
          `${section.classNameEn} - ${section.sectionEn}: ${placeEn} is outside the class's school day.`,
          { sectionId: section.sectionId, dayOfWeek, periodNumber });
      }

      const isInactive = teachers.some(t => t.teacherId === teacherId && !t.isActive);

      if (isInactive && !teacherIds.has(teacherId)) {
        teacherIds.add(teacherId);

        add('TeacherInactive',
          `حساب المعلم ${lesson.teacherNameAr} غير نشط.`,
          `The account of ${lesson.teacherNameEn} is inactive.`,
          { teacherId });
      }
    }
  }

  return problems;
}


function cloneVersion(id, term, getInputs) {

  const source = findVersion(id);

  if (!term.isActive) {
    return fail(400,
      'الفصل الأكاديمي غير نشط، ولا يمكن تعديل جداوله الدراسية.',
      'This academic term is inactive, so its timetables cannot be changed.');
  }

  if (source.dto.status === DRAFT) {
    return fail(400,
      'يمكن نسخ جدول منشور أو مؤرشف فقط.',
      'Only a published or archived timetable can be copied.');
  }

  const inputs = getInputs(term.academicTermId);

  const version = {
    jobId: null,
    fingerprint: getFingerprint(inputs),
    publishedIdBefore: getPublishedId(term.academicTermId),
    isUnderReview: false,
    publishedAt: null,
    rowVersion: getNextRowVersion(),

    dto: {
      ...source.dto,
      timetableVersionId: nextVersionId++,
      timetableJobId: null,
      sourceVersionId: id,
      status: DRAFT,
      createdAt: toTime(Date.now()),
      differentCells: null,
      periods: inputs.periods,
      sections: source.dto.sections.map(section => ({
        ...section,
        lessons: section.lessons.map(lesson => ({ ...lesson, isLocked: false }))
      }))
    }
  };

  versions.push(version);

  return {
    data: {
      version: toItemDto(version, getInputs),
      problems: getCopyProblems(version, inputs)
    }
  };
}


// first and second change places. A double lesson moves whole, and changes
// place with a double or with two single lessons in a row.
function swapLessons(id, { rowVersion, sectionId, first, second }, term, getInputs) {

  const version = findVersion(id);
  const editError = findEditError(version, rowVersion, term, getInputs);

  if (editError) {
    return editError;
  }

  const { lessons = [] } = version.dto.sections.find(s => s.sectionId === sectionId) ?? {};

  const at = (dayOfWeek, periodNumber) =>
    lessons.find(l => l.dayOfWeek === dayOfWeek && l.periodNumber === periodNumber);

  // One lesson, or the two halves of a double.
  const getBox = lesson => lesson.doubleGroup === null
    ? [lesson]
    : lessons
        .filter(l => l.doubleGroup === lesson.doubleGroup)
        .sort((a, b) => a.periodNumber - b.periodNumber);

  const places = [first, second].map(p => ({ place: p, lesson: at(p.dayOfWeek, p.periodNumber) }));
  const missing = places.find(p => !p.lesson);

  if (missing) {
    const [ar, en] = getPlaceText(missing.place);
    return fail(400, `لا يوجد درس لهذه الشعبة في ${ar}.`, `This section has no lesson in ${en}.`);
  }

  const boxes = places.map(p => getBox(p.lesson));

  if (boxes[0][0] === boxes[1][0]) {
    return fail(400, 'اختر حصتين مختلفتين.', 'Choose two different periods.');
  }

  if (boxes[0].length !== boxes[1].length) {

    const single = boxes.find(box => box.length === 1);
    const next = at(single[0].dayOfWeek, single[0].periodNumber + 1);

    const hasBreak = !getRuns(version.dto.periods, version.dto.periods.length)
      .some(run => run.includes(single[0].periodNumber) && run.includes(single[0].periodNumber + 1));

    if (!next || next.doubleGroup !== null || hasBreak) {
      const [ar, en] = getPlaceText(single[0]);

      return fail(400,
        `الحصة المزدوجة تُبدَّل مع حصة مزدوجة أو مع حصتين مفردتين متتاليتين، ولا توجد حصتان مفردتان تبدآن من ${ar}.`,
        `A double lesson can only be swapped with a double lesson or with two single lessons in a row, and there are no two single lessons starting at ${en}.`);
    }

    single.push(next);
  }

  const moving = boxes.flat();
  const locked = moving.find(l => l.isLocked);

  if (locked) {
    const [ar, en] = getPlaceText(locked);
    return fail(400, `الدرس في ${ar} مثبّت. ألغِ تثبيته قبل التبديل.`, `The lesson in ${en} is locked. Unlock it before swapping.`);
  }

  // Where each one goes: the place of the one opposite to it.
  const moves = boxes[0].flatMap((lesson, i) => [
    [lesson, boxes[1][i].dayOfWeek, boxes[1][i].periodNumber],
    [boxes[1][i], lesson.dayOfWeek, lesson.periodNumber]
  ]);

  for (const [lesson, dayOfWeek, periodNumber] of moves) {

    const isBusy = getAllLessons(version).some(({ lesson: l }) =>
      !moving.includes(l)
      && l.teacherId === lesson.teacherId
      && l.dayOfWeek === dayOfWeek
      && l.periodNumber === periodNumber
    );

    if (isBusy) {
      const [ar, en] = getPlaceText({ dayOfWeek, periodNumber });

      return fail(400,
        `لا يمكن التبديل لأنه يضيف مشكلة جديدة. المعلم ${lesson.teacherNameAr}: أكثر من درس في ${ar}.`,
        `This swap adds a new problem, so it was refused. Teacher ${lesson.teacherNameEn}: more than one lesson in ${en}.`);
    }
  }

  for (const [lesson, dayOfWeek, periodNumber] of moves) {
    Object.assign(lesson, { dayOfWeek, periodNumber });
  }

  lessons.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.periodNumber - b.periodNumber);

  const all = getAllLessons(version);

  version.dto.teacherGaps = countTeacherGaps(all);
  version.dto.repeatedSubjects = countRepeatedSubjects(all);
  version.rowVersion = getNextRowVersion();

  return { data: toItemDto(version, getInputs) };
}


function lockLessons(id, { rowVersion, isLocked, lessons: places }, term, getInputs) {

  const version = findVersion(id);
  const editError = findEditError(version, rowVersion, term, getInputs);

  if (editError) {
    return editError;
  }

  const all = getAllLessons(version);
  const found = [];

  for (const place of places) {

    const item = all.find(({ sectionId, lesson }) =>
      sectionId === place.sectionId
      && lesson.dayOfWeek === place.dayOfWeek
      && lesson.periodNumber === place.periodNumber
    );

    if (!item) {
      const [ar, en] = getPlaceText(place);

      return fail(400,
        `لا يوجد درس للشعبة رقم ${place.sectionId} في ${ar}.`,
        `Section ${place.sectionId} has no lesson in ${en}.`);
    }

    found.push(item.lesson);
  }

  for (const lesson of found) {
    all
      .map(item => item.lesson)
      .filter(l => l === lesson || (lesson.doubleGroup !== null && l.doubleGroup === lesson.doubleGroup))
      .forEach(l => { l.isLocked = isLocked; });
  }

  version.rowVersion = getNextRowVersion();

  return { data: toItemDto(version, getInputs) };
}


// GET versions/compare: 2 or 3 drafts side by side.
function compareVersions(ids) {

  if (ids.length < 2 || ids.length > 3 || new Set(ids).size !== ids.length || !ids.every(Number.isInteger)) {
    return fail(400,
      'أرسل أرقام مسودتين أو ثلاث مسودات مختلفة، بينها فاصلة، مثل 31,32.',
      'Send the numbers of 2 or 3 different drafts, separated by commas, for example 31,32.');
  }

  const found = ids.map(findVersion);
  const missing = ids.find((id, index) => !found[index]);

  if (missing) {
    return fail(400,
      `نسخة الجدول الدراسي رقم ${missing} غير موجودة.`,
      `Timetable version ${missing} was not found.`);
  }

  if (found.some(v => v.dto.status !== DRAFT)) {
    return fail(400, 'يمكن مقارنة المسودات فقط.', 'Only drafts can be compared.');
  }

  if (found.some(v => v.dto.academicTermId !== found[0].dto.academicTermId)) {
    return fail(400,
      'المسودات المختارة ليست من نفس الفصل الأكاديمي.',
      'The chosen drafts are not from the same academic term.');
  }

  if (found.some(v => v.fingerprint !== found[0].fingerprint)) {
    return fail(400,
      'المسودات المختارة ليست من نفس مدخلات الجدول، فلا يمكن مقارنتها.',
      'The chosen drafts were not made from the same timetable inputs, so they cannot be compared.');
  }

  const published = findPublished(found[0].dto.academicTermId);

  return {
    data: found.map(version => {

      const all = getAllLessons(version);
      const byTeacher = new Map(all.map(({ lesson }) => [lesson.teacherId, lesson]));

      return {
        timetableVersionId: version.dto.timetableVersionId,
        teacherGaps: version.dto.teacherGaps,
        repeatedSubjects: version.dto.repeatedSubjects,
        differentFromPublished: published ? countDifferentCells(all, getAllLessons(published)) : null,
        teachers: [...byTeacher.values()]
          .map(({ teacherId, teacherNameAr, teacherNameEn }) => ({
            teacherId,
            teacherNameAr,
            teacherNameEn,
            gaps: countTeacherGaps(all.filter(({ lesson }) => lesson.teacherId === teacherId))
          }))
          .sort((a, b) => a.teacherNameAr.localeCompare(b.teacherNameAr, 'ar'))
      };
    })
  };
}


function deleteVersion(id) {

  const version = findVersion(id);

  if (version.dto.status !== DRAFT) {
    return fail(400, 'يمكن حذف المسودات فقط.', 'Only a draft can be deleted.');
  }

  versions.splice(versions.indexOf(version), 1);

  return { data: null };
}


// The current term changed: the old term's timetable is not published any
// more, and going back to that term does not publish it again.
function unpublish(termId) {

  const version = findPublished(termId);

  if (version) {
    version.dto.status = ARCHIVED;
    version.isUnderReview = false;
    version.rowVersion = getNextRowVersion();
  }
}


// The published timetable of a term, with the lessons that match.
// Returns { data, messageAr, messageEn } (the state is in data).
function getPublished(termId, isShown) {

  const version = termId === null ? null : findPublished(termId);

  if (!version || version.isUnderReview) {
    return {
      messageAr: version ? 'الجدول الدراسي قيد المراجعة.' : 'الجدول الدراسي غير متاح بعد.',
      messageEn: version ? 'The timetable is under review.' : 'The timetable is not available yet.',
      data: {
        academicTermId: termId,
        state: version ? 3 : 2,
        publishedAt: null,
        periods: [],
        lessons: []
      }
    };
  }

  return {
    messageAr: 'تم جلب الجدول الدراسي بنجاح.',
    messageEn: 'Timetable retrieved successfully.',
    data: {
      academicTermId: termId,
      state: 1,
      publishedAt: version.publishedAt,
      periods: version.dto.periods,
      lessons: version.dto.sections.flatMap(({ lessons, ...section }) =>
        lessons.map(({ isLocked, ...lesson }) => ({ ...lesson, ...section }))
      ).filter(isShown)
    }
  };
}


module.exports = {
  getReadiness,
  createJob,
  publishAtStart,
  getJob,
  getLatestJob,
  getVersion,
  getVersions,
  publishVersion,
  cloneVersion,
  swapLessons,
  lockLessons,
  deleteVersion,
  compareVersions,
  unpublish,
  getPublished
};
