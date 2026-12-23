// Fallbacks used when the author leaves a field empty or enters an invalid value
const DEFAULT_ENDPOINT = '/api/articles';
const DEFAULT_PAGE_SIZE = 10;
const DEFAULT_COLUMNS = ['title', 'newsSite', 'publishedAt'];
const DEFAULT_SORT = 'publishedAt:desc';

// Sort choices a visitor can pick. The keys are the multiselect values from authoring
// ("field:order"); the labels are shown in the Sort dropdown.
const SORT_LABELS = {
  'publishedAt:desc': 'Newest first',
  'publishedAt:asc': 'Oldest first',
  'updatedAt:desc': 'Recently updated',
  'updatedAt:asc': 'Least recently updated',
};

// Maps each column key (the multiselect values) to its table header text.
// Also acts as the allow-list of valid columns.
const COLUMN_LABELS = {
  image: 'Image',
  title: 'Title',
  summary: 'Summary',
  newsSite: 'News site',
  publishedAt: 'Published',
  url: 'Link',
};

/**
 * Reads the authored settings from the block markup. EDS renders one row (div) per
 * field, in the order defined in _articles.json: endpoint, page size, columns, sort
 * options. Missing or invalid values fall back to the defaults above.
 * @param {Element} block The block element
 * @returns {{endpoint: string, pageSize: number, columns: string[], sortOptions: string[]}}
 *   The settings. sortOptions are keys of SORT_LABELS; the first is the default.
 */
function readConfig(block) {
  const [endpoint, pageSize, columns, sortOptions] = [...block.querySelectorAll(':scope > div')]
    .map((row) => row.textContent.trim());
  const size = Number.parseInt(pageSize, 10);
  const cols = (columns || '').split(',').map((c) => c.trim()).filter((c) => COLUMN_LABELS[c]);
  const sorts = (sortOptions || '').split(',').map((s) => s.trim()).filter((s) => SORT_LABELS[s]);
  return {
    endpoint: endpoint || DEFAULT_ENDPOINT,
    pageSize: size > 0 ? size : DEFAULT_PAGE_SIZE,
    columns: cols.length ? cols : DEFAULT_COLUMNS,
    sortOptions: sorts.length ? sorts : [DEFAULT_SORT],
  };
}

/**
 * Creates a link that opens in a new tab.
 * @param {string} href The link target
 * @param {string} text The link text
 * @returns {HTMLAnchorElement} The link element
 */
function externalLink(href, text) {
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

/**
 * Builds one table cell for a column of an article. The data-label attribute is
 * used by the CSS to show the column name in the stacked mobile layout.
 * @param {string} column The column key (e.g. title, image, publishedAt)
 * @param {object} item The article returned by the API
 * @returns {HTMLTableCellElement} The cell element (empty if the article has no value)
 */
function renderCell(column, item) {
  const td = document.createElement('td');
  td.dataset.label = COLUMN_LABELS[column];
  const value = item[column];
  if (!value) return td;

  if (column === 'image') {
    const img = document.createElement('img');
    img.src = value;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    td.append(img);
  } else if (column === 'url') {
    td.append(externalLink(value, 'Read'));
  } else if (column === 'publishedAt') {
    td.textContent = new Date(value).toLocaleDateString(undefined, { dateStyle: 'medium' });
  } else if (column === 'title' && item.url) {
    td.append(externalLink(item.url, value));
  } else {
    td.textContent = value;
  }
  return td;
}

/**
 * Builds the results table: a header row for the chosen columns and one row per article.
 * @param {string[]} columns The column keys to show, in order
 * @param {object[]} items The articles of the current page
 * @returns {HTMLTableElement} The table element
 */
function renderTable(columns, items) {
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  columns.forEach((column) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = COLUMN_LABELS[column];
    head.append(th);
  });
  const body = table.createTBody();
  items.forEach((item) => {
    const row = body.insertRow();
    columns.forEach((column) => row.append(renderCell(column, item)));
  });
  return table;
}

/**
 * Chooses which page numbers get a button: the first, the last, and the current
 * page with one neighbour on each side. The pager adds "…" where numbers are skipped.
 * @param {number} page The current page (1-based)
 * @param {number} totalPages The total number of pages
 * @returns {number[]} Sorted page numbers without duplicates
 */
function pageWindow(page, totalPages) {
  const pages = new Set([1, totalPages]);
  for (let p = page - 1; p <= page + 1; p += 1) {
    if (p > 1 && p < totalPages) pages.add(p);
  }
  return [...pages].sort((a, b) => a - b);
}

/**
 * Builds the pagination bar: Previous, page numbers and Next. Previous and Next are
 * disabled at the ends, and the current page is marked with aria-current.
 * @param {number} page The current page (1-based)
 * @param {number} totalPages The total number of pages
 * @param {function(number): void} onChange Called with the page to load when a button is clicked
 * @returns {HTMLElement} The nav element (empty when there is only one page)
 */
function renderPager(page, totalPages, onChange) {
  const nav = document.createElement('nav');
  nav.className = 'articles-pager';
  nav.setAttribute('aria-label', 'Pagination');
  if (totalPages <= 1) return nav;

  const add = (label, target, { current = false, disabled = false } = {}) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.disabled = disabled;
    if (current) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => onChange(target));
    nav.append(button);
  };

  add('Previous', page - 1, { disabled: page === 1 });
  let last = 0;
  pageWindow(page, totalPages).forEach((p) => {
    if (p - last > 1) {
      const gap = document.createElement('span');
      gap.textContent = '…';
      nav.append(gap);
    }
    add(String(p), p, { current: p === page });
    last = p;
  });
  add('Next', page + 1, { disabled: page === totalPages });
  return nav;
}

/**
 * Builds the toolbar: a search box and, when the author allows more than one sort
 * option, a Sort dropdown after it. Nothing is loaded here; the caller handles the events.
 * @param {string[]} sortOptions Keys of SORT_LABELS allowed by the author (first = default)
 * @param {function(): void} onChange Called when the visitor searches or changes the sort
 * @returns {{form: HTMLFormElement, getQuery: function(): string, getSort: function(): string}}
 *   The form element plus getters for the current search term and selected sort option
 */
function renderToolbar(sortOptions, onChange) {
  const form = document.createElement('form');
  form.className = 'articles-toolbar';
  form.setAttribute('role', 'search');

  const search = document.createElement('input');
  search.type = 'search';
  search.name = 'search';
  search.placeholder = 'Search articles';
  search.setAttribute('aria-label', 'Search articles');
  search.maxLength = 100;

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.textContent = 'Search';

  form.append(search, submit);

  let select;
  if (sortOptions.length > 1) {
    const label = document.createElement('label');
    label.className = 'articles-sort';
    label.append('Sort by ');
    select = document.createElement('select');
    sortOptions.forEach((key) => {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = SORT_LABELS[key];
      select.append(option);
    });
    select.addEventListener('change', onChange);
    label.append(select);
    form.append(label);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    onChange();
  });

  return {
    form,
    getQuery: () => search.value.trim(),
    getSort: () => (select ? select.value : sortOptions[0]),
  };
}

/**
 * Decorates the articles block: reads the authored settings, shows the search and sort
 * toolbar, then fetches a page of articles from the configured endpoint and renders
 * them as a table with pagination.
 * @param {Element} block The block element
 */
export default async function decorate(block) {
  const config = readConfig(block);
  block.textContent = '';

  const status = document.createElement('p');
  status.className = 'articles-status';
  status.setAttribute('role', 'status');
  const results = document.createElement('div');
  results.className = 'articles-results';

  // Searching or changing the sort always restarts at page 1
  // eslint-disable-next-line no-use-before-define
  const toolbar = renderToolbar(config.sortOptions, () => load(1));
  block.append(toolbar.form, results, status);

  // Lets us ignore a slow response when a newer request has been made
  let latest = 0;

  /**
   * Fetches one page from the endpoint using the current search term and sort option,
   * and shows it. Called for page 1 on start, search and sort change, and for any page
   * when a pager button is clicked. Shows a message if nothing matches or the request fails.
   * @param {number} page The page to load (1-based)
   */
  async function load(page) {
    latest += 1;
    const request = latest;
    status.textContent = 'Loading articles…';
    block.classList.add('loading');
    try {
      const [sort, order] = toolbar.getSort().split(':');
      const query = toolbar.getQuery();
      const url = new URL(config.endpoint, window.location.href);
      url.searchParams.set('page', page);
      url.searchParams.set('pageSize', config.pageSize);
      url.searchParams.set('sort', sort);
      url.searchParams.set('order', order);
      if (query) url.searchParams.set('search', query);
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (request !== latest) return;
      if (!data.items.length) {
        results.replaceChildren();
        status.textContent = query ? `No articles found for “${query}”.` : 'No articles found.';
        return;
      }
      results.replaceChildren(
        renderTable(config.columns, data.items),
        renderPager(data.page, data.totalPages, load),
      );
      status.textContent = `Page ${data.page} of ${data.totalPages} (${data.total} articles)`;
    } catch (e) {
      if (request !== latest) return;
      results.replaceChildren();
      status.textContent = 'Articles could not be loaded. Please try again later.';
    } finally {
      if (request === latest) block.classList.remove('loading');
    }
  }

  await load(1);
}
