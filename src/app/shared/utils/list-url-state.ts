import { WritableSignal, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';

import { StudentStatus } from '../../core/models/student';

// The state of a paged list in the URL: the search, the page, the number of
// rows and the page's own filters. Used by the students, teachers and
// parents lists.
//
//   /students?search=..&classId=..&sectionId=..&isActive=..&page=..&pageSize=..
//
// Empty values are left out, so the plain list stays /students.
// Other query params (e.g. ?form / ?edit, see form-in-url.ts) are kept as
// they are ('merge').
//
// So the list survives a refresh, a link and "Back" from another page,
// and "Back" / "Forward" move between the pages and filters of the list.
//
// Usage in a page (a field, so it is created in the page's injection context):
//
//   readonly list = listUrlState({ classId: 'id', isActive: 'boolean' });
//
//   constructor() {
//     this.list.readFromUrl();
//     this.loadStudents();
//
//     this.route.queryParamMap.subscribe(params => {
//       if (this.list.syncWithUrl(params)) {
//         this.loadStudents();          // "Back" / "Forward" to another list
//       }
//     });
//   }
//
//   loadStudents(addStep = false) {
//     this.list.writeToUrl(addStep);    // first, then the request
//     ...
//   }


// The kinds of filter values that can be in the URL:
//   'id'      a positive whole number (classId=3)
//   'boolean' true or false (isActive=false)
//   'studentStatus' 0 to 3 (studentStatus=2, see StudentStatus)
export type ListFilterKind = 'id' | 'boolean' | 'studentStatus';

type ListFilterValue<K extends ListFilterKind> =
  K extends 'id' ? number
  : K extends 'studentStatus' ? StudentStatus
  : boolean;

// One signal per filter. undefined = the filter is off ("All").
export type ListFilterSignals<T extends Record<string, ListFilterKind>> = {
  readonly [P in keyof T]: WritableSignal<ListFilterValue<T[P]> | undefined>;
};


// The number of rows when the URL has no pageSize (the paginator's first option).
const DEFAULT_PAGE_SIZE = 10;


// "12" → 12. Anything else (empty, 0, -3, 2.5, "abc") → undefined.
export function toPositiveNumber(value: string | null): number | undefined {

  const number = Number(value);

  return Number.isInteger(number) && number > 0 ? number : undefined;
}


// A filter's value read from the URL (undefined when missing or wrong).
function readFilter(kind: ListFilterKind, value: string | null): number | boolean | undefined {

  if (kind === 'id') {
    return toPositiveNumber(value);
  }

  if (kind === 'studentStatus') {
    return ['0', '1', '2', '3'].includes(value ?? '') ? Number(value) : undefined;
  }

  return value === 'true' ? true : value === 'false' ? false : undefined;
}


export class ListUrlState<T extends Record<string, ListFilterKind>> {

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  // The search text (as typed: it is trimmed when it goes in the URL).
  readonly search = signal('');

  // The page (1-based, like the API) and the number of rows.
  readonly pageNumber = signal(1);
  readonly pageSize = signal(DEFAULT_PAGE_SIZE);

  // The page's own filters, by their name in the URL.
  readonly filters: ListFilterSignals<T>;

  // How many filters are on (the number on the phone's "Filter" button).
  readonly activeFilterCount = computed(() =>
    this.filterNames.filter(name => this.filters[name]() !== undefined).length
  );

  private readonly filterNames: (keyof T & string)[];

  // The list part of the URL of the list shown (see listKey()).
  private listInUrl = '';


  constructor(private readonly filterKinds: T) {

    this.filterNames = Object.keys(filterKinds) as (keyof T & string)[];

    this.filters = Object.fromEntries(
      this.filterNames.map(name => [name, signal(undefined)])
    ) as unknown as ListFilterSignals<T>;
  }


  // Is a search or a filter on?
  // (Chooses the empty message: "no match" or "nothing yet".)
  hasSearchOrFilter(): boolean {

    return !!this.search().trim() || this.activeFilterCount() > 0;
  }


  // Sets the search, filters and page from the URL
  // (by default the URL the page was opened with).
  readFromUrl(params: ParamMap = this.route.snapshot.queryParamMap): void {

    this.search.set(params.get('search') ?? '');

    for (const name of this.filterNames) {
      const filter = this.filters[name] as WritableSignal<number | boolean | undefined>;

      filter.set(readFilter(this.filterKinds[name], params.get(name)));
    }

    this.pageNumber.set(toPositiveNumber(params.get('page')) ?? 1);
    this.pageSize.set(toPositiveNumber(params.get('pageSize')) ?? DEFAULT_PAGE_SIZE);
  }


  // Runs on every change of the query params.
  // "Back" / "Forward" to another page or filter of the list: reads it from
  // the URL and returns true, so the page loads it. false when the URL is
  // the list already shown (after our own writeToUrl(), or when only
  // ?form / ?edit changed).
  syncWithUrl(params: ParamMap): boolean {

    if (this.listKey(params) === this.listInUrl) {
      return false;
    }

    this.readFromUrl(params);

    return true;
  }


  // Puts the current search, filters and page in the URL.
  // addStep: a new step of the browser's Back button (another page,
  // another filter). Otherwise the current step is replaced (the search
  // while typing, the first load, a reload after saving).
  writeToUrl(addStep: boolean): void {

    const filterParams: Record<string, number | boolean | null> = {};

    for (const name of this.filterNames) {
      filterParams[name] = this.filters[name]() ?? null;
    }

    const urlTree = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: {
        search: this.search().trim() || null,
        ...filterParams,
        page: this.pageNumber() > 1 ? this.pageNumber() : null,
        pageSize: this.pageSize() !== DEFAULT_PAGE_SIZE ? this.pageSize() : null
      },
      queryParamsHandling: 'merge'
    });

    this.listInUrl = this.listKey(urlTree.queryParamMap);

    // Nothing changed (e.g. the first load): no navigation.
    if (this.router.serializeUrl(urlTree) === this.router.url) {
      return;
    }

    this.router.navigateByUrl(urlTree, { replaceUrl: !addStep });
  }


  // The list part of the URL, the same way readFromUrl() reads it
  // (so ?page=1 and no page are the same list).
  private listKey(params: ParamMap): string {

    return JSON.stringify([
      (params.get('search') ?? '').trim(),
      ...this.filterNames.map(name =>
        readFilter(this.filterKinds[name], params.get(name)) ?? null
      ),
      toPositiveNumber(params.get('page')) ?? 1,
      toPositiveNumber(params.get('pageSize')) ?? DEFAULT_PAGE_SIZE
    ]);
  }
}


// Creates the list state of a page. Call it in a field of the page
// (its injection context): it uses the page's Router and ActivatedRoute.
export function listUrlState<T extends Record<string, ListFilterKind>>(
  filters: T
): ListUrlState<T> {

  return new ListUrlState(filters);
}
