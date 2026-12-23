// Fallbacks used when the author leaves a field empty or enters an invalid value
const DEFAULT_ENDPOINT = '/api/articles';
const DEFAULT_PAGE_SIZE = 10;
const DEFAULT_COLUMNS = ['title', 'newsSite', 'publishedAt'];
const SORT_FIELDS = ['publishedAt', 'updatedAt'];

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
 * field, sort order. Missing or invalid values fall back to the defaults above.
 * @param {Element} block The block element
 * @returns {{endpoint: string, pageSize: number, columns: string[], sort: string,
 *   order: string}} The settings
 */
function readConfig(block) {
  const [endpoint, pageSize, columns, sort, order] = [...block.querySelectorAll(':scope > div')]
    .map((row) => row.textContent.trim());
  const size = Number.parseInt(pageSize, 10);
  const cols = (columns || '').split(',').map((c) => c.trim()).filter((c) => COLUMN_LABELS[c]);
  return {
    endpoint: endpoint || DEFAULT_ENDPOINT,
    pageSize: size > 0 ? size : DEFAULT_PAGE_SIZE,
    columns: cols.length ? cols : DEFAULT_COLUMNS,
    sort: SORT_FIELDS.includes(sort) ? sort : SORT_FIELDS[0],
    order: order === 'asc' ? 'asc' : 'desc',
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
 * Decorates the articles block: reads the authored settings, then fetches a page of
 * articles from the configured endpoint and renders them as a table with pagination.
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
  block.append(results, status);

  /**
   * Fetches one page from the endpoint and shows it. Called once for page 1 and again
   * every time a pager button is clicked. Shows an error message if the request fails.
   * @param {number} page The page to load (1-based)
   */
  async function load(page) {
    status.textContent = 'Loading articles…';
    block.classList.add('loading');
    try {
      const url = new URL(config.endpoint, window.location.href);
      url.searchParams.set('page', page);
      url.searchParams.set('pageSize', config.pageSize);
      url.searchParams.set('sort', config.sort);
      url.searchParams.set('order', config.order);
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      results.replaceChildren(
        renderTable(config.columns, data.items),
        renderPager(data.page, data.totalPages, load),
      );
      status.textContent = `Page ${data.page} of ${data.totalPages} (${data.total} articles)`;
    } catch (e) {
      status.textContent = 'Articles could not be loaded. Please try again later.';
    } finally {
      block.classList.remove('loading');
    }
  }

  await load(1);
}
